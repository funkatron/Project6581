// AudioWorklet using native libresidfp compiled to standalone WebAssembly.
// Receives the WASM bytes from the main thread; never fetches from the audio thread.
const SID_CHIP_COUNT=6;
const DRUM_CHIP_START=3;
// Optional pure sequencing modules (sequencer-worklet-modules.js), added with a
// separate addModule() so this processor still starts if they fail to load.
function sequencerSupport(){
  const sequencer=globalThis.project6581Sequencer;
  if(!sequencer)return {type:'sequencer-support',available:false,selfTest:null};
  let selfTest;
  try{selfTest=sequencer.selfTest()}catch(err){selfTest={ok:false,error:String(err)}}
  return {type:'sequencer-support',available:true,version:sequencer.version,selfTest};
}
function zeroChipPeaks(){
  return Array.from({length:SID_CHIP_COUNT},()=>0);
}
function zeroBusOutput(output){
  if(!output)return;
  for(const channel of output)channel.fill(0);
}
// The engine mixes six chips at 1/6 so a full mix cannot clip, which leaves one SID
// very quiet. Bus outputs get +18 dB; the output guard after the FX keeps peaks
// under 0 dBFS (create-residfp-audio.js).
// Must match BUS_OUTPUT_GAIN_DB in src/fx-chains.js (PRE_FX_OFFSET_DB and the EQ spectrum and Fit use it).
const BUS_OUTPUT_GAIN=10**(18/20);
// Start-up pop (Edward, 2026-12-20: audible in the app). A chip that (re)starts jumps, then
// its output slides back over about 400 ms. After the engine starts, a whole-engine model
// switch or a real per-SID model change, the output (main and both FX stems) stays silent
// while the chips settle, then fades in.
const SETTLE_MUTE_MS=350;
const SETTLE_FADE_MS=100;
// Middle C (261.63 Hz) as a PAL SID frequency register: Step Hz vibrato depth is set here.
const VIBRATO_STEP_REFERENCE=Math.round(261.6256*16777216/985248);
function copyBusStem(output,exports,ptr,frames){
  if(!output?.[0])return;
  const memory=exports?.memory?.buffer;
  const bytes=frames*8;
  if(!memory||!Number.isInteger(ptr)||ptr<0||ptr+bytes>memory.byteLength){
    zeroBusOutput(output);
    return;
  }
  const pcm=new Float32Array(memory,ptr,frames*2);
  for(let i=0;i<frames;i++){
    output[0][i]=pcm[i*2]*BUS_OUTPUT_GAIN;
    if(output[1])output[1][i]=pcm[i*2+1]*BUS_OUTPUT_GAIN;
  }
}
// Noise with effects on when nothing plays (Edward, 2026-12-28). A silent SID rests at a steady
// level, but flickers by its last digits, and an LFO on volume or resonance moves that level in
// steps: a buzz with no note. Distortion adds 50 dB and more to a signal that small, and compressors
// add to it. So once every voice of a stem has ended its release, the stem follows its resting level
// slowly instead. The level is kept, not zeroed, so nothing clicks, and it stays close to the real
// one, so the next note does not start with a jump.
const REST_AFTER_MS=200,REST_FADE_IN_MS=50,REST_LET_GO_SAMPLES=32,REST_FOLLOW_MS=1500;
// With "Silence voices after release" off, a voice that leaks on is meant to be heard: then only a
// stem that moves less than this rests.
const REST_FLICKER=0.002;
class StemRest{
  constructor(){
    // Left and right: the level followed, and the level the flicker is measured from.
    this.level=new Float64Array(2);this.anchor=new Float64Array(2);
    this.quietFrames=0;this.mix=0;
  }
  /** `output` is a stem's two channels, already filled. `released`: none of its voices sounds.
   *  `leaks`: a released voice may still be heard, so only flicker counts as rest. */
  apply(output,frames,released,leaks){
    const quiet=released&&(!leaks||this.onlyFlickers(output,frames));
    this.quietFrames=quiet?this.quietFrames+frames:0;
    const resting=this.quietFrames>=REST_AFTER_MS*sampleRate/1000;
    if(!resting&&this.mix===0)return;
    const starts=this.mix===0,from=this.mix;
    const step=resting?1/(REST_FADE_IN_MS*sampleRate/1000):-1/REST_LET_GO_SAMPLES;
    const follow=1-Math.exp(-frames/(REST_FOLLOW_MS*sampleRate/1000));
    for(let channel=0;channel<2;channel++){
      const samples=output?.[channel];
      if(!samples)continue;
      let mean=0;
      for(let i=0;i<frames;i++)mean+=samples[i];
      mean/=frames;
      if(starts)this.level[channel]=mean;
      // While a note takes over, its samples are not the resting level.
      const level=this.level[channel],change=resting?(mean-level)*follow:0;
      for(let i=0;i<frames;i++){
        const mix=Math.max(0,Math.min(1,from+step*(i+1)));
        samples[i]+=(level+change*(i+1)/frames-samples[i])*mix;
      }
      this.level[channel]=level+change;
    }
    this.mix=Math.max(0,Math.min(1,from+step*frames));
  }
  onlyFlickers(output,frames){
    for(let channel=0;channel<2;channel++){
      const samples=output?.[channel];
      if(!samples)continue;
      for(let i=0;i<frames;i++){
        if(Math.abs(samples[i]-this.anchor[channel])<=REST_FLICKER)continue;
        this.anchor[channel]=samples[frames-1];
        return false;
      }
    }
    return true;
  }
}
// Prefs: silence voices after release. A SID voice keeps leaking a faint tone
// after its release ends (switched-off DAC transistors still pass current; the
// envelope amplifier never fully closes), which effects can make audible.
// C64 music routines silenced a voice by clearing its waveform bits; this does
// the same once the release written in the SR register has run out. Works from
// the register stream and the audio clock only, so it behaves the same in every
// render mode. State is tracked while off, so enabling it also silences voices
// that are already droning.
const RELEASE_MS=[6,24,48,72,114,168,204,240,300,750,1500,2400,3000,9000,15000,24000];
// Attack rates 0 to 3 take 2 to 24 ms. From rate 4 (38 ms) an attack is longer than the 33 ms it can
// start late, and it starts from the level the voice has: see prepareSynthVoices.
const LAST_PREPARED_ATTACK=3;
const RELEASE_SILENCE_MARGIN=1.25,RELEASE_SILENCE_PAD_MS=30;
// Drum SIDs (4–6): a noise drum is always parked once its release has ended, with the setting
// on or off: noise | test, which stops the 8580's hiss through the snare band-pass and hat
// high-pass (boosted up to 24 dB) and restarts the noise for the next hit. Until 2026-12-11 the
// note-off itself parked it, mid-decay: a click at the end of every hat and snare. The longer
// pad covers the up to 33 ms the SID can take to start a release (rate counter wrap).
const DRUM_PARK_PAD_MS=70,NOISE_ONLY=0x80,PARKED=0x08;
// Noise mixed with another wave on one voice (Low Thud Kick: triangle and noise) empties the
// voice's noise generator, on any SID. It stays empty: noise played there later is nearly silent.
// Only holding the test bit refills it, so such a voice is parked as well, whatever the setting,
// until the test bit has been held for NOISE_REFILL_MS. The mixed wave itself empties the
// generator within its first few ms either way, so its own sound does not change.
const TONAL_WAVES=0x70,NOISE_REFILL_MS=10;
const mixesNoise=control=>Boolean(control&NOISE_ONLY&&control&TONAL_WAVES);
// Priming a drum SID's filter registers (primeDrumBus): mute, write after the level has
// glided to 0, unmute once the DC step has decayed (about 150 ms time constant).
const DRUM_PRIME_MUTE_MS=20,DRUM_PRIME_SETTLE_MS=650;
class ReleaseSilencer{
  constructor(write,chipCount){
    this.write=write;this.voices=chipCount*3;this.enabled=false;this.silenced=0;
    this.control=new Uint8Array(this.voices);this.sr=new Uint8Array(this.voices);
    this.gateOff=new Float64Array(this.voices);this.deadline=new Float64Array(this.voices);
    // Voices whose noise generator is empty, and the frame the test bit was set on them (−1: not set).
    this.noiseEmpty=new Uint8Array(this.voices);this.refillFrom=new Float64Array(this.voices);
    this.reset();
  }
  reset(){this.control.fill(0);this.sr.fill(0);this.gateOff.fill(-1);this.deadline.fill(Infinity);this.noiseEmpty.fill(0);this.refillFrom.fill(-1)}
  releaseFrames(srValue,voice=0){
    const pad=voice>=DRUM_CHIP_START*3||this.noiseEmpty[voice]?DRUM_PARK_PAD_MS:RELEASE_SILENCE_PAD_MS;
    return Math.ceil((RELEASE_MS[srValue&15]*RELEASE_SILENCE_MARGIN+pad)*sampleRate/1000);
  }
  /** A drum SID voice playing noise alone: parked after its release whatever the setting. */
  noiseDrum(voice){return voice>=DRUM_CHIP_START*3&&(this.control[voice]&0xf0)===NOISE_ONLY}
  observe(register,value,frame){
    const chip=register>>5,offset=register&31;
    if(chip*3>=this.voices||offset>20)return;
    const voice=chip*3+Math.floor(offset/7),reg=offset%7;
    if(reg===4){
      const previous=this.control[voice];this.control[voice]=value;
      if(this.refillFrom[voice]>=0){
        if(frame-this.refillFrom[voice]>=NOISE_REFILL_MS*sampleRate/1000)this.noiseEmpty[voice]=0;
        this.refillFrom[voice]=-1;
      }
      if(mixesNoise(value))this.noiseEmpty[voice]=1;
      if(value&1){this.gateOff[voice]=-1;this.deadline[voice]=Infinity;return}
      // Cleared by the page (a patch load): nothing sounds, so an empty voice is parked at once.
      if(!(value&0xf0)){this.gateOff[voice]=-1;this.deadline[voice]=this.noiseEmpty[voice]?frame:Infinity;return}
      // Gate off with a waveform: release starts now unless it already started.
      if(previous&1||this.gateOff[voice]<0){this.gateOff[voice]=frame;this.deadline[voice]=frame+this.releaseFrames(this.sr[voice],voice)}
    }else if(reg===6){
      this.sr[voice]=value;
      if(this.gateOff[voice]>=0)this.deadline[voice]=Math.max(this.deadline[voice],this.gateOff[voice]+this.releaseFrames(value,voice));
    }
  }
  /** True when no voice of these SIDs is gated or still in its release. */
  released(firstChip,chipCount,frame){
    for(let voice=firstChip*3;voice<(firstChip+chipCount)*3;voice++){
      if(this.control[voice]&1)return false;
      if(this.gateOff[voice]>=0&&this.deadline[voice]>frame)return false;
    }
    return true;
  }
  due(frame){
    for(let voice=0;voice<this.voices;voice++){
      if(this.deadline[voice]>frame)continue;
      const park=this.noiseDrum(voice)||this.noiseEmpty[voice]===1;
      if(!this.enabled&&!park)continue;
      const value=park?PARKED:this.control[voice]&0x0e;
      this.control[voice]=value;this.deadline[voice]=Infinity;this.gateOff[voice]=-1;
      if(this.noiseEmpty[voice])this.refillFrom[voice]=frame;
      this.write((voice/3|0)*0x20+(voice%3)*7+4,value);this.silenced++;
    }
  }
}

class ReSidFpProcessor extends AudioWorkletProcessor {
  constructor(options){
    super();
    this.exports=null;
    // Threaded render's shared memory, or null. It comes with the node: sent by message, Safari
    // gave the worklet a copy (WebKit 237144).
    this.sharedRing=options?.processorOptions?.ring??null;
    this.diagnosticChipCount=SID_CHIP_COUNT;
    this.traceFirstRender=false;
    this.queue=[];
    this.pitchEnvelopes=new Map();
    this.blocks=0;this.lastPeak=0;this.writes=0;
    this.chipPeakHold=zeroChipPeaks();this.chipPeakInterval=zeroChipPeaks();this.masterPeakHold=0;
    this.meterBlocks=0;
    this.mixedMeterGain=4;
    this.pendingNoteEvents=[];this.eventLogEnabled=false;
    this.pendingLatencyProbes=[];this.timingEnabled=false;
    this.keyLatencyEnabled=true;
    this.energyArmed=false;this.energyBlocks=0;
    this.renderMsTotal=0;this.renderMsMax=0;this.timedRenderBlocks=0;
    this.recording=false;this.recordSamples=new Int16Array(4096);this.recordLength=0;
    // Audio-rendered frames, rather than throttled page timers, cap capture.
    this.monitorRecording=false;this.recordFrames=0;this.recordMaxFrames=0;this.recordChannels=1;
    this.modulationConfig=null;
    // MIDI mod wheel: extra vibrato depth (cents) on the listed melodic chips. Live, never saved.
    this.modWheel={depth:0,chips:[]};
    // Aftertouch (velocity plan V3): target pressure from the page, smoothed per block
    // (15 ms), on the melodic SIDs the keyboard plays. Routes come with modulation-config.
    this.pressure=0;this.pressureTarget=0;this.pressureChips=[];
    this.pressureCoeff=1-Math.exp(-128/(0.015*sampleRate));
    // Base cutoff per SID, smoothed per block (applyAudioClockModulation).
    this.cutoffSmooth=new Array(SID_CHIP_COUNT).fill(null);
    this.smoothCoeff=1-Math.exp(-128/(0.015*sampleRate));
    this.lfoPhase=[];
    // Step 3a: copy of the page's sequencing state (sequencer-mirror.js).
    this.mirror=null;this.mirrorError=null;this.mirrorStatusPending=false;this.mirrorStatusFrame=-Infinity;
    // Step 3b: drum shadow clock (sequencer-shadow.js). Counts steps; plays nothing.
    this.drumShadow=null;this.shadowStatusFrame=-Infinity;
    // Step 3c-2: the worklet plays drum steps (worklet-drums.js) when the page asks.
    this.workletDrums=null;this.drumCommands=[];
    // Drum chips whose filter registers were written once ahead of the first hit (primeDrumBus).
    this.drumPrimed=[false,false,false];this.drumPrimes=[];
    // Step G2: page note-controller calls arrive as ops in the write queue
    // (worklet-note-controller.js); null until the first op.
    this.noteController=null;this.noteControllerMissing=0;
    // Step G3: Game Arp + Root Arp root clock (worklet-generators.js), when the page asks.
    this.generators=null;
    // Prefs: forced model (8580) for every chip. Requested models are kept so the
    // override can be removed and so replies report what the page asked for.
    this.forceModel=null;this.requestedModel=null;this.requestedChipModels=new Array(SID_CHIP_COUNT).fill(null);
    // The model each chip runs, when known (null after sid_init): a same-model request is a no-op.
    this.chipModels=new Array(SID_CHIP_COUNT).fill(null);
    // Output gain per chip, dB. Every chip runs at 0 dB (the drum SIDs too: the Drums trim lifts
    // them, agents/drum-boost-removal-plan.md); the native engine starts drum chips at +6 dB, so
    // these are re-applied after every sid_init. `set-chip-gain` (lab tools) changes one.
    this.chipGains=new Array(SID_CHIP_COUNT).fill(0);
    this.settleMute=0;this.settleFade=0;this.settleFadeTotal=1;
    this.releaseSilenceEnabled=false;this.releaseSilencer=null;
    this.keysRest=new StemRest();this.drumsRest=new StemRest();
    // Gate bits of SID 1–3 voices, for the Active voices lights. Hold keeps short notes visible for one meter update.
    this.voiceGates=[0,0,0];this.voiceGateHold=[0,0,0];
    this.port.onmessage=({data})=>{
      if(data?.type==='release-silence'){
        this.releaseSilenceEnabled=data.enabled===true;
        if(this.releaseSilencer)this.releaseSilencer.enabled=this.releaseSilenceEnabled;
        return;
      }
      if(data?.type==='force-model'){
        const model=data.model===8580?8580:null;
        if(model!==this.forceModel){this.forceModel=model;if(this.exports)this.reapplyModels()}
        else this.port.postMessage({type:'force-model-applied',model});
      }
      else if(data?.type==='threaded-render'){
        // Opt-in, session-only: must arrive before 'load' (create-residfp-audio.js).
        this.threadedConfig={shared:data.shared===true,ports:data.ports,ranges:data.ranges,lead:data.lead};
      }
      else if(data?.type==='load'){
        this.traceFirstRender=data.traceFirstRender===true;
        this.load(data.bytes,data.model??6581);
      }
      else if(data?.type==='diagnostic-chip-count'){
        let count=0;
        if([1,2,3,SID_CHIP_COUNT].includes(data.count))
          count=this.exports?.sid_set_diagnostic_chip_count?.(data.count)??0;
        if(count){
          this.diagnosticChipCount=count;
          this.chipPeakHold=zeroChipPeaks();this.chipPeakInterval=zeroChipPeaks();
        }
        this.port.postMessage({type:'diagnostic-chip-count-result',id:data.id,count});
      }
      else if(data?.type==='set-model'){
        this.switchModel(data.model);
      }
      else if(data?.type==='set-chip-model'){
        this.setChipModel(data.chip,data.model);
      }
      else if(data?.type==='set-pan'){
        if(Number.isInteger(data.chip)&&data.chip>=0&&data.chip<SID_CHIP_COUNT&&Number.isFinite(data.pan))
          this.exports?.sid_set_pan?.(data.chip,Math.round(data.pan));
      }
      else if(data?.type==='set-chip-gain'){
        if(Number.isInteger(data.chip)&&data.chip>=0&&data.chip<SID_CHIP_COUNT&&Number.isFinite(data.gainDb))
          {this.chipGains[data.chip]=Math.round(data.gainDb);this.exports?.sid_set_chip_gain?.(data.chip,this.chipGains[data.chip]);}
      }
      else if(data?.type==='set-chip-level'){
        // A drum hit's velocity (page-timed drums): output level after the chip, 0..1.
        if(Number.isInteger(data.chip)&&data.chip>=0&&data.chip<SID_CHIP_COUNT&&Number.isFinite(data.level)){
          this.drumLevelTaken(data.chip);
          this.exports?.sid_set_chip_level?.(data.chip,Math.round(Math.max(0,Math.min(1,data.level))*1000));
        }
      }
      else if(data?.type==='set-chip-mute'){
        if(Number.isInteger(data.chip)&&data.chip>=0&&data.chip<SID_CHIP_COUNT)
          this.exports?.sid_set_chip_mute?.(data.chip,data.muted?1:0);
      }
      else if(data?.type==='sequencer-mirror')this.applySequencerMirror(data);
      else if(data?.type==='sequencer-shadow')this.applySequencerShadow(data);
      else if(data?.type==='modulation-config'){
        this.modulationConfig=data;
        this.lfoPhase=Array.isArray(data.lfos)?data.lfos.map(()=>data.phaseOffset??0):[];
      }
      else if(data?.type==='aftertouch'){
        this.pressureTarget=Number.isFinite(data.pressure)?Math.max(0,Math.min(1,data.pressure)):0;
        this.pressureChips=Array.isArray(data.chips)?data.chips.filter(chip=>Number.isInteger(chip)&&chip>=0&&chip<DRUM_CHIP_START):[];
      }
      else if(data?.type==='mod-wheel'){
        const depth=Number.isFinite(data.depth)?Math.max(0,Math.min(100,data.depth)):0;
        const chips=Array.isArray(data.chips)?data.chips.filter(chip=>Number.isInteger(chip)&&chip>=0&&chip<DRUM_CHIP_START):[];
        this.modWheel={depth,chips};
      }
      else if(data?.type==='event-log-enable'){
        this.eventLogEnabled=data.enabled===true;this.pendingNoteEvents.length=0;
      }
      else if(data?.type==='timing-enable'){
        this.timingEnabled=data.enabled===true;
        if(!this.timingEnabled)this.pendingLatencyProbes.length=0;
      }
      else if(data?.type==='key-latency-measure'){
        this.keyLatencyEnabled=data.enabled!==false;
        if(!this.keyLatencyEnabled&&!this.timingEnabled)this.energyArmed=false;
      }
      else if(data?.type==='latency-probe'){
        if(this.timingEnabled&&Number.isInteger(data.id)&&this.pendingLatencyProbes.length<8)
          this.pendingLatencyProbes.push(data.id);
      }
      else if(data?.type==='write')this.queue.push([data.register,data.value]);
      else if(data?.type==='writes'&&Array.isArray(data.writes)){
        this.queue.push(...data.writes);
        if(this.eventLogEnabled&&Array.isArray(data.diagnostics)){
          for(const tag of data.diagnostics){
            if(this.pendingNoteEvents.length>=128)break;
            if(Number.isInteger(tag.eventId))this.pendingNoteEvents.push(tag.eventId);
          }
        }
      }
      else if(data?.type==='pitch-envelope-start')this.startPitchEnvelope(data);
      else if(data?.type==='pitch-envelope-retune')this.retunePitchEnvelope(data);
      else if(data?.type==='pitch-envelope-stop')this.stopPitchEnvelope(data);
      else if(data?.type==='sequencer-drums')this.applySequencerDrums(data);
      // Queued, so it applies in order with the page's note ops.
      else if(data?.type==='sequencer-generators')this.queue.push(data);
      else if(data?.type==='reset'){
        this.pitchEnvelopes.clear();this.exports?.sid_reset();
      }
      else if(data?.type==='record-start'||data?.type==='record-monitor-start'){
        this.recordLength=0;
        this.recording=data.type==='record-start';
        this.monitorRecording=true;this.recordFrames=0;
        this.recordMaxFrames=Math.floor(sampleRate*data.maxSeconds);
        this.recordChannels=data.channels===2?2:1;
        this.port.postMessage({type:'record-started'});
      }else if(data?.type==='record-stop'||data?.type==='record-monitor-stop'){
        this.recording=false;this.monitorRecording=false;this.flushRecording();
        this.port.postMessage({type:'record-stopped'});
      }
    };
  }
  async load(bytes,model){
    const progress=message=>this.port.postMessage({type:'init-progress',message});
    try{
      progress('SID worklet received initialization.');
      const wasi={fd_write:()=>0,fd_close:()=>0,fd_seek:()=>0,proc_exit:()=>0,environ_sizes_get:()=>0,environ_get:()=>0,args_sizes_get:()=>0,args_get:()=>0};
      progress('Instantiating SID WebAssembly…');
      const {instance}=await WebAssembly.instantiate(bytes,{wasi_snapshot_preview1:wasi,env:{}});
      progress('SID WebAssembly instantiated.');
      const e=instance.exports;
      if(!e.memory || !e.sid_init || !e.sid_write || !e.sid_render || !e.sid_pcm_ptr)throw Error('Missing required WASM exports');
      progress('Initializing SID runtime…');
      e._initialize?.();
      progress('Initializing SID chip…');
      this.requestedModel=model;
      if(!e.sid_init(this.effectiveModel(model),sampleRate)){
        let detail='';
        const ptr=e.sid_init_error?.();
        if(Number.isInteger(ptr)&&ptr>=0&&ptr<e.memory.buffer.byteLength){
          const bytes=new Uint8Array(e.memory.buffer,ptr,Math.min(255,e.memory.buffer.byteLength-ptr));
          for(const byte of bytes){if(byte===0)break;detail+=String.fromCharCode(byte)}
        }
        throw Error('SID initialization failed at stage '+(e.sid_init_stage?.()??'unknown')+' (sample rate '+sampleRate+' Hz)'+(detail?': '+detail:''));
      }
      let active=e;
      if(this.threadedConfig){
        const api=globalThis.project6581ThreadMix;
        if(!api?.createThreadedExports)throw Error('Threaded render module is unavailable');
        const {shared,...config}=this.threadedConfig;
        if(shared){
          const ringApi=globalThis.project6581SharedRing;
          if(!ringApi||!this.sharedRing)throw Error('Shared memory for threaded render is unavailable');
          config.ring=ringApi.ringForWorklet(this.sharedRing);
        }
        active=api.createThreadedExports({local:e,...config,
          onError:message=>this.port.postMessage({type:'error',message:'Render worker: '+message})});
        progress('Threaded SID render enabled.');
      }
      // Release tracking wraps the active exports (threaded stand-in included),
      // so silencing writes reach whichever engine renders.
      this.exports=this.scaleVolume(this.drumVolume(this.drumIdleGate(this.drumVoices(this.synthVoices(this.trackReleases(active))))));
      this.drumPrimed.fill(false);this.drumPrimes=[];
      for(let bus=0;bus<this.drumPrimed.length;bus++)this.primeDrumBus(bus);
      this.applyChipGains();
      this.chipModels.fill(this.effectiveModel(model));this.startSettle();
      progress('SID chip initialized.');
      this.port.postMessage({type:'ready',renderer:true});
      this.port.postMessage({type:'fx-stems',available:typeof e.sid_keys_pcm_ptr==='function'&&typeof e.sid_drums_pcm_ptr==='function'});
      this.port.postMessage(sequencerSupport());
    }catch(err){this.port.postMessage({type:'error',message:String(err)})}
  }
  // Mirror messages only update state; nothing here plays yet.
  applySequencerMirror(message){
    const api=globalThis.project6581Sequencer;
    if(!api?.applyMirrorMessage)return;
    try{
      this.mirror=api.applyMirrorMessage(this.mirror??api.emptyMirror(),message);
      this.mirrorError=null;
      if(message?.part==='drum-bus')for(let bus=0;bus<this.drumPrimed.length;bus++)this.primeDrumBus(bus);
    }catch(err){this.mirrorError=String(err?.message??err)}
    this.mirrorStatusPending=true;
    this.flushMirrorStatus();
  }
  /**
   * Once per engine start and drum SID: write the bus filter's registers before the first
   * hit, with the SID's output muted until the DC step that the first filter-mode and routing
   * write makes has died away (it was a thump under the first kick, snare and hat). A hit in
   * that time takes the level over (drumLevelTaken) and plays as before.
   */
  primeDrumBus(bus){
    const api=globalThis.project6581Sequencer,e=this.exports;
    if(!Number.isInteger(bus)||bus<0||bus>=this.drumPrimed.length||this.drumPrimed[bus])return;
    const filter=this.mirror?.drumBuses?.[bus]?.filter;
    if(!e?.sid_set_chip_level||!api?.drumBusPrimeCommands||!filter)return;
    const chip=DRUM_CHIP_START+bus;
    let writes;
    try{writes=api.drumBusPrimeCommands(filter,chip)}catch{return}
    this.drumPrimed[bus]=true;
    e.sid_set_chip_level(chip,0);
    this.drumPrimes.push({chip,writes,writeAt:currentFrame+Math.round(DRUM_PRIME_MUTE_MS*sampleRate/1000),
      restoreAt:currentFrame+Math.round(DRUM_PRIME_SETTLE_MS*sampleRate/1000)});
  }
  /** A hit set this drum SID's level: priming no longer owns it. */
  drumLevelTaken(chip){
    if(this.drumPrimes.length)this.drumPrimes=this.drumPrimes.filter(prime=>prime.chip!==chip);
  }
  runDrumPrimes(){
    if(!this.drumPrimes.length)return;
    const e=this.exports;
    for(const prime of this.drumPrimes){
      if(prime.writes&&currentFrame>=prime.writeAt){
        for(const command of prime.writes)if(command.type==='write')e.sid_write(command.register,command.value);
        prime.writes=null;
      }
      if(currentFrame>=prime.restoreAt){e.sid_set_chip_level(prime.chip,1000);prime.done=true}
    }
    this.drumPrimes=this.drumPrimes.filter(prime=>!prime.done);
  }
  applySequencerShadow(message){
    const api=globalThis.project6581Sequencer;
    if(!api?.createDrumShadow||message.source!=='drum')return;
    this.drumShadow??=api.createDrumShadow(sampleRate);
    try{
      this.drumShadow.control(message,this.mirror?.transport,currentFrame);
      if(message.play===true||this.workletDrums)this.drumCommands.push(...this.drumsApi()?.control(message,currentFrame)??[]);
    }
    catch(err){this.port.postMessage({type:'sequencer-shadow-status',sampleRate,steps:[],dropped:0,lead:null,error:String(err?.message??err)})}
  }
  drumsApi(){
    const api=globalThis.project6581Sequencer;
    if(!api?.createWorkletDrums)return null;
    this.workletDrums??=api.createWorkletDrums({sampleRate});
    return this.workletDrums;
  }
  // Grid-cell taps and stop while the worklet plays the drums: {type:'sequencer-drums', action:'audition'|'stop', lane}.
  applySequencerDrums(message){
    const drums=this.drumsApi();
    if(!drums)return;
    try{
      if(message.action==='audition')this.drumCommands.push(...drums.audition(message.lane,this.mirror,currentFrame,{velocity:message.velocity}));
      else if(message.action==='stop')this.drumCommands.push(...drums.stopAll(currentFrame));
    }catch(err){this.port.postMessage({type:'sequencer-shadow-status',sampleRate,steps:[],dropped:0,lead:null,error:String(err?.message??err)})}
  }
  noteControllerApi(){
    if(this.noteController)return this.noteController;
    const api=globalThis.project6581Sequencer;
    if(!api?.createWorkletNoteController)return null;
    this.noteController=api.createWorkletNoteController({
      write:(register,value)=>this.exports.sid_write(register,value),
      startPitchEnvelope:command=>this.startPitchEnvelope(command),
      retunePitchEnvelope:command=>this.retunePitchEnvelope(command),
      stopPitchEnvelope:command=>this.stopPitchEnvelope(command),
      // Velocity plan V2: the worklet's controller sets SID 1–3 levels directly.
      setChipLevel:(chip,level)=>this.setChipLevel(chip,level),
      prepareVoices:voices=>this.prepareSynthVoices?.(voices),
      unprepareVoices:()=>this.unprepareSynthVoices?.()
    });
    return this.noteController;
  }
  // One queued note op: the same writes the page's controller would have queued.
  applyNoteOp(op){
    const controller=this.noteControllerApi();
    if(!controller){this.noteControllerMissing++;return}
    try{this.writes+=controller.apply(op)}
    catch{/* counted in the controller's stats */}
  }
  generatorsApi(){
    if(this.generators)return this.generators;
    const api=globalThis.project6581Sequencer,notes=this.noteControllerApi();
    if(!api?.createWorkletGenerators||!notes)return null;
    this.generators=api.createWorkletGenerators({sampleRate,notes});
    return this.generators;
  }
  generatorError(err){
    this.port.postMessage({type:'sequencer-generators-status',sampleRate,steps:[],events:[],dropped:0,lead:null,
      error:String(err?.message??err),counts:null,sync:null});
  }
  applyGeneratorControl(message){
    const generators=this.generatorsApi();
    if(!generators){if(message.action==='run')this.generatorError('worklet generators unavailable');return}
    try{generators.control(message,this.mirror?.transport,currentFrame)}catch(err){this.generatorError(err)}
  }
  startPitchEnvelope(data){
    // Explicit opt-in protocol. Existing note messages are unchanged.
    const {register,baseFrequency,points,interpolation='linear',end='hold'}=data;
    if(!Number.isInteger(register)||register<0||register>=SID_CHIP_COUNT*0x20||register%0x20>0x14||register%0x20%7!==0||
      !Number.isInteger(baseFrequency)||baseFrequency<0||baseFrequency>65535||
      !Array.isArray(points)||points.length<1||points.length>16||
      !['linear','curve'].includes(interpolation)||!['hold','zero'].includes(end))return;
    let previous=-1;
    if(!points.every(p=>p&&typeof p==='object'&&!Array.isArray(p)&&Number.isFinite(p.ms)&&p.ms>=0&&p.ms<=10000&&p.ms>previous&&
      (previous=p.ms)>=0&&Number.isFinite(p.semitones)&&Math.abs(p.semitones)<=48)||points[0].ms!==0)return;
    this.pitchEnvelopes.set(register,{baseFrequency,points:points.map(p=>({ms:p.ms,semitones:p.semitones})),
      interpolation,end,startFrame:null,lastFrequency:null,vibrato:this.validVibrato(data.vibrato),vibratoPhase:0,
      glide:this.validGlide(data.glide?.semitones,data.glide?.ms),
      waveSteps:this.validWaveSteps(data.steps)});
  }
  // Wave steps (drum-wave-steps.js waveStepsCommand) on any SID: register values per step. On SID 1–3
  // the note's pitch-envelope-stop (key up) ends them, so a step never opens a released note's gate.
  validWaveSteps(w){
    if(!w||typeof w!=='object'||!Array.isArray(w.steps)||w.steps.length<1||w.steps.length>8)return null;
    const byte=v=>Number.isInteger(v)&&v>=0&&v<=255,pw=v=>Number.isInteger(v)&&v>=0&&v<=4095;
    if(!Number.isFinite(w.stepMs)||w.stepMs<5||w.stepMs>200||!['lane','hold'].includes(w.then)||!byte(w.laneControl)||!pw(w.lanePulse))return null;
    if(!w.steps.every(s=>s&&byte(s.control)&&pw(s.pulse)&&Number.isFinite(s.semitones)&&Math.abs(s.semitones)<=48))return null;
    return {stepMs:w.stepMs,then:w.then,laneControl:w.laneControl,lanePulse:w.lanePulse,
      steps:w.steps.map(s=>({control:s.control,pulse:s.pulse,semitones:s.semitones})),index:-1,done:false};
  }
  /**
   * Once per block, before the pitch is worked out: write the wave, pulse width and gate of the
   * step `ms` falls in when it changes; returns the step's pitch offset in semitones. After the
   * last step the lane's wave and pulse width come back ('lane') or the last step holds.
   */
  runWaveSteps(register,w,ms){
    if(w.done)return w.then==='hold'?w.steps[w.steps.length-1].semitones:0;
    const e=this.exports;
    const index=Math.floor(ms/w.stepMs);
    if(index>=w.steps.length){
      w.done=true;
      if(w.then==='hold')return w.steps[w.steps.length-1].semitones;
      e.sid_write(register+2,w.lanePulse&255);e.sid_write(register+3,w.lanePulse>>8);
      e.sid_write(register+4,w.laneControl);
      return 0;
    }
    const step=w.steps[index];
    if(index!==w.index){
      w.index=index;
      e.sid_write(register+2,step.pulse&255);e.sid_write(register+3,step.pulse>>8);
      e.sid_write(register+4,step.control);
    }
    return step.semitones;
  }
  // Per-note vibrato (pitch designer): depth in cents, rate in Hz or a tempo division, delay in ms.
  validVibrato(v){
    if(!v||typeof v!=='object')return null;
    const n=(value,min,max,fallback)=>Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;
    return {depth:n(v.depth,0,100,0),rate:n(v.rate,0.5,12,6),sync:v.sync===true,stepHz:v.stepHz===true,
      division:Number.isFinite(v.division)&&v.division>=0.25&&v.division<=64?v.division:16,delay:n(v.delay,0,1000,0)};
  }
  // LFO offsets for the pitch targets on one melodic chip, in target units.
  /** Aftertouch route offsets for one SID, for the targets in `ranges` ({target:[min,max]}). */
  pressureOffsets(chip,ranges){
    const offsets={};
    const routes=this.modulationConfig?.aftertouch?.routes;
    if(!(this.pressure>0)||!Array.isArray(routes)||!this.pressureChips.includes(chip))return offsets;
    for(const route of routes){
      const range=ranges[route?.target];
      const amount=Number(route?.amount);
      if(!range||!Number.isFinite(amount)||!amount)continue;
      // The LFO scale: full pressure at amount 1 = half the target range (aftertouch.js pressureOffset).
      offsets[route.target]=(offsets[route.target]??0)+this.pressure*Math.max(-1,Math.min(1,amount))*(range[1]-range[0])/2;
    }
    return offsets;
  }
  pitchLfoOffsets(chip){
    const offsets={pitchOffset:0,vibratoDepth:0,vibratoRate:0};
    if(chip>=DRUM_CHIP_START)return offsets;
    if(this.modWheel.depth>0&&this.modWheel.chips.includes(chip))offsets.vibratoDepth+=this.modWheel.depth;
    const ranges={pitchOffset:[-24,24],vibratoDepth:[0,100],vibratoRate:[0.5,12]};
    for(const [target,offset] of Object.entries(this.pressureOffsets(chip,ranges)))offsets[target]+=offset;
    const config=this.modulationConfig;
    if(!config||!Array.isArray(config.lfos))return offsets;
    for(const [index,lfo] of config.lfos.entries()){
      if(!lfo.enabled||!lfo.depth||!ranges[lfo.target])continue;
      const scope=lfo.engines??'all';
      if(scope!=='all'&&Number(scope)!==chip+1)continue;
      const [min,max]=ranges[lfo.target];
      const depth=Math.max(0,Math.min(1,Number(lfo.depth)||0));
      offsets[lfo.target]+=this.lfoWaveValue(lfo.wave,(this.lfoPhase[index]??0)+(lfo.phase??0),lfo.seed??0)*depth*(max-min)/2;
    }
    return offsets;
  }
  // Glide: an offset in semitones that falls to zero over `ms`, timed from the next block.
  validGlide(semitones,ms){
    return Number.isFinite(semitones)&&semitones!==0&&Math.abs(semitones)<=96&&Number.isFinite(ms)&&ms>0&&ms<=20000
      ?{semitones,ms,startFrame:null}:null;
  }
  glideOffset(glide,frame){
    if(!glide)return 0;
    if(glide.startFrame===null)return glide.semitones;
    const ms=(frame-glide.startFrame)*1000/sampleRate;
    return ms>=glide.ms?0:glide.semitones*(1-ms/glide.ms);
  }
  retunePitchEnvelope(data){
    const state=this.pitchEnvelopes.get(data.register);
    if(state&&Number.isInteger(data.baseFrequency)&&data.baseFrequency>=0&&data.baseFrequency<=65535){
      // A legato glide continues from wherever the pitch is now.
      if(data.glide&&state.baseFrequency>0&&data.baseFrequency>0){
        const residual=this.glideOffset(state.glide,currentFrame)+12*Math.log2(state.baseFrequency/data.baseFrequency);
        state.glide=this.validGlide(residual,data.glide.ms);
      }
      state.baseFrequency=data.baseFrequency;
      state.lastFrequency=null;
    }
  }
  stopPitchEnvelope(data){
    if(Number.isInteger(data.register))this.pitchEnvelopes.delete(data.register);
  }
  // Drum player commands: register writes go straight to the chip; pitch-envelope
  // commands use the same handlers as the page's messages.
  applyDrumCommands(commands){
    const e=this.exports;
    for(const command of commands){
      if(command.type==='write'){e.sid_write(command.register,command.value);this.writes++}
      else if(command.type==='chip-level'){this.drumLevelTaken(command.chip);e.sid_set_chip_level?.(command.chip,Math.round(command.level*1000))}
      else if(command.type==='pitch-envelope-start')this.startPitchEnvelope(command);
      else if(command.type==='pitch-envelope-retune')this.retunePitchEnvelope(command);
      else if(command.type==='pitch-envelope-stop')this.stopPitchEnvelope(command);
    }
  }
  // At most four shadow reports per second of audio. Worklet drum note events
  // (taps, releases after stop) are reported even when the shadow is idle.
  flushShadowStatus(){
    const shadow=this.drumShadow,drums=this.workletDrums;
    if(!(shadow?.hasReport()||drums?.hasEvents)||currentFrame-this.shadowStatusFrame<sampleRate/4)return;
    this.shadowStatusFrame=currentFrame;
    const report=shadow?.hasReport()?shadow.takeReport():{sampleRate,steps:[],dropped:0,lead:null,error:null};
    this.port.postMessage({type:'sequencer-shadow-status',...report,drums:drums?.takeStats()??null});
  }
  // At most four status reports per second of audio.
  flushMirrorStatus(){
    if(!this.mirrorStatusPending||currentFrame-this.mirrorStatusFrame<sampleRate/4)return;
    const api=globalThis.project6581Sequencer,mirror=this.mirror;
    this.mirrorStatusPending=false;this.mirrorStatusFrame=currentFrame;
    this.port.postMessage({type:'sequencer-mirror-status',revision:mirror?.revision??0,
      digest:mirror?api.mirrorDigest(mirror):null,summary:mirror?api.mirrorSummary(mirror):null,error:this.mirrorError});
  }
  switchModel(model){
    const e=this.exports;
    try{
      if(!e?.sid_init)throw Error('SID engine is not ready');
      this.queue.length=0;
      this.pitchEnvelopes.clear();
      e.sid_reset?.();
      this.requestedModel=model;this.requestedChipModels.fill(null);
      if(!e.sid_init(this.effectiveModel(model),sampleRate)){
        throw Error('SID model switch failed at stage '+(e.sid_init_stage?.()??'unknown'));
      }
      // Reinitialization restores six native chips; retain the session's diagnostic limit.
      if(this.diagnosticChipCount!==SID_CHIP_COUNT)e.sid_set_diagnostic_chip_count?.(this.diagnosticChipCount);
      this.applyChipGains();
      this.chipModels.fill(this.effectiveModel(model));this.startSettle();
      this.port.postMessage({type:'model-ready',model});
    }catch(err){this.port.postMessage({type:'error',message:String(err)})}
  }
  effectiveModel(model){return this.forceModel??model}
  /** Silences the output while restarted chips settle, then fades it in (SETTLE_MUTE_MS, SETTLE_FADE_MS). */
  startSettle(){
    this.settleMute=Math.round(SETTLE_MUTE_MS*sampleRate/1000);
    this.settleFadeTotal=Math.max(1,Math.round(SETTLE_FADE_MS*sampleRate/1000));
    this.settleFade=this.settleFadeTotal;
  }
  /** Applies the settle gain to this block's outputs (main and both stems). */
  applySettle(outputs,frames){
    if(this.settleMute<=0&&this.settleFade<=0)return;
    for(let i=0;i<frames;i++){
      let gain=0;
      if(this.settleMute>0)this.settleMute--;
      else if(this.settleFade>0){
        const done=1-(--this.settleFade)/this.settleFadeTotal;
        gain=0.5-0.5*Math.cos(Math.PI*done);
      }else gain=1;
      if(gain===1)continue;
      for(const output of outputs)for(const channel of output??[])if(channel)channel[i]*=gain;
    }
  }
  // Applies a changed override: reinitializes like a model switch, then restores
  // each chip's requested model through the override. Gains and mutes reset in
  // native sid_init; the page re-syncs them after 'force-model-applied'.
  reapplyModels(){
    const e=this.exports;
    try{
      if(!e?.sid_init||this.requestedModel===null)throw Error('SID engine is not ready');
      this.queue.length=0;this.pitchEnvelopes.clear();
      e.sid_reset?.();
      if(!e.sid_init(this.effectiveModel(this.requestedModel),sampleRate))throw Error('SID model override failed at stage '+(e.sid_init_stage?.()??'unknown'));
      if(this.diagnosticChipCount!==SID_CHIP_COUNT)e.sid_set_diagnostic_chip_count?.(this.diagnosticChipCount);
      this.applyChipGains();
      this.requestedChipModels.forEach((model,chip)=>{
        if(model!==null&&!e.sid_set_chip_model?.(chip,this.effectiveModel(model)))throw Error('SID chip model override failed');
        this.chipModels[chip]=this.effectiveModel(model??this.requestedModel);
      });
      this.startSettle();
      this.port.postMessage({type:'force-model-applied',model:this.forceModel});
    }catch(err){this.port.postMessage({type:'error',message:String(err)})}
  }
  setChipModel(chip,model){
    const e=this.exports;
    try{
      if(!e?.sid_set_chip_model)throw Error('Per-chip model switch is unavailable');
      if(!Number.isInteger(chip)||chip<0||chip>=SID_CHIP_COUNT)throw Error('Invalid chip index');
      const effective=this.effectiveModel(model);
      // Preset loads send every chip's model; restarting a chip on its own model only pops.
      if(this.chipModels[chip]!==effective){
        if(!e.sid_set_chip_model(chip,effective))throw Error('SID chip model switch failed');
        this.chipModels[chip]=effective;
        this.startSettle();
      }
      this.requestedChipModels[chip]=model;
      this.port.postMessage({type:'chip-model-ready',chip,model});
    }catch(err){this.port.postMessage({type:'error',message:String(err)})}
  }
  lfoWaveValue(wave,phase,seed=0){
    const p=phase-Math.floor(phase);
    if(wave==='sine')return Math.sin(2*Math.PI*p);
    if(wave==='triangle')return 1-4*Math.abs(p-0.5);
    if(wave==='sawtooth')return 2*p-1;
    if(wave==='square')return p<0.5?1:-1;
    if(wave==='sample-hold'){
      const n=Math.sin((Math.floor(phase)+seed+1)*127.1)*43758.5453;
      return 2*(n-Math.floor(n))-1;
    }
    return 0;
  }
  syncedLfoHz(bpm,division){
    const safe=Number.isFinite(bpm)&&bpm>=40&&bpm<=240?bpm:120;
    return safe/240*Number(division);
  }
  applyAudioClockModulation(){
    const config=this.modulationConfig;
    const e=this.exports;
    if(!config||!e?.sid_write||!Array.isArray(config.engines))return;
    const blockSec=(128/sampleRate);
    const targets={volume:[0,100],cutoff:[50,10000],resonance:[0,100]};
    config.lfos.forEach((lfo,index)=>{
      const rate=lfo.sync?this.syncedLfoHz(config.bpm,lfo.syncDivision):(Number(lfo.rate)||0);
      const phase=this.lfoPhase[index]??0;
      this.lfoPhase[index]=phase+rate*blockSec;
    });
    for(let chip=0;chip<SID_CHIP_COUNT;chip++){
      if(chip>=DRUM_CHIP_START)continue;
      const engine=config.engines[chip];
      if(!engine)continue;
      // Cutoff glides to its setting over ~15 ms, so knob and slider steps don't zipper
      // (Raiden 2026-12-11: knob 1 with pickup off). LFO and aftertouch offsets add after it.
      const cutoffTarget=Number(engine.filter.cutoff);
      let cutoff=this.cutoffSmooth[chip];
      if(!Number.isFinite(cutoff))cutoff=cutoffTarget;
      else{
        cutoff+=(cutoffTarget-cutoff)*this.smoothCoeff;
        // Snap within one cutoff register step (9950 Hz / 2047 ≈ 4.9 Hz).
        if(Math.abs(cutoffTarget-cutoff)<4.9)cutoff=cutoffTarget;
      }
      this.cutoffSmooth[chip]=cutoff;
      const base={
        volume:Number(engine.filter.volume),
        cutoff,
        resonance:Number(engine.filter.resonance)
      };
      const offsets={};
      for(const [lfoIndex,lfo] of config.lfos.entries()){
        if(!lfo.enabled||!lfo.depth||!targets[lfo.target])continue;
        const engineTarget=lfo.engines??'all';
        if(engineTarget!=='all'&&Number(engineTarget)!==chip+1)continue;
        const [min,max]=targets[lfo.target];
        const depth=Math.max(0,Math.min(1,Number(lfo.depth)||0));
        const offset=this.lfoWaveValue(lfo.wave,(this.lfoPhase[lfoIndex]??0)+(lfo.phase??0),lfo.seed??0)*depth*(max-min)/2;
        offsets[lfo.target]=(offsets[lfo.target]??0)+offset;
      }
      // Aftertouch routes to cutoff and resonance (never volume: velocity owns it).
      for(const [target,offset] of Object.entries(this.pressureOffsets(chip,{cutoff:targets.cutoff,resonance:targets.resonance})))
        offsets[target]=(offsets[target]??0)+offset;
      const values={...base};
      for(const [target,offset] of Object.entries(offsets)){
        const [min,max]=targets[target];
        values[target]=Math.max(min,Math.min(max,values[target]+offset));
      }
      const fc=Math.round(Math.max(0,Math.min(1,(values.cutoff-50)/9950))*2047);
      const resonance=Math.round(values.resonance*15/100);
      const volume=Math.round(values.volume*15/100);
      const modes={lowpass:0x10,bandpass:0x20,highpass:0x40};
      const modeBits=modes[engine.filter.mode]??0x10;
      const baseReg=chip*0x20;
      e.sid_write(baseReg+0x15,fc&7);
      e.sid_write(baseReg+0x16,fc>>3);
      e.sid_write(baseReg+0x17,(resonance<<4)|7);
      e.sid_write(baseReg+0x18,modeBits|(volume&15));
    }
  }
  // Transfer buffers every ~85 ms at 48 kHz, never posting one message per audio quantum.
  flushRecording(){
    if(this.recordLength===0)return;
    const samples=this.recordSamples.subarray(0,this.recordLength).slice();
    this.recordLength=0;
    this.port.postMessage({type:'record-chunk',samples},[samples.buffer]);
  }
  // Routes every register write through the release tracker; reset and
  // reinitialization clear its state. All other exports pass through unchanged.
  /**
   * Velocity plan V2: SID 1–3 volume follows the velocity level. Every write to a melodic
   * chip's $D418 is kept as the base and written with its volume nibble scaled by that
   * chip's level (same formula as velocity-level.js scaledVolumeNibble: patch volume ×
   * level, at least 1 when the patch volume is above 0). Level 1 passes writes unchanged.
   * Drum chips (SID 4–6) are never scaled: their hits carry velocity as lane level.
   */
  scaleVolume(e){
    this.chipVolumeBase=new Array(DRUM_CHIP_START).fill(null);
    // chipLevel: the target from note-ons; chipLevelOut: what is written, ramped per block
    // (rampChipLevels) so a level change is many small volume steps, not one click
    // (Raiden 2026-12-11: soft note after a hard chord clicked on the 6581).
    this.chipLevel=new Array(DRUM_CHIP_START).fill(1);
    this.chipLevelOut=new Array(DRUM_CHIP_START).fill(1);
    const scaled=(chip,value)=>{
      const base=value&15,level=this.chipLevelOut[chip];
      const nibble=base===0||level>=1?base:Math.max(1,Math.min(15,Math.round(base*level)));
      return (value&0xf0)|nibble;
    };
    const write=(register,value)=>{
      const chip=register>>5;
      // $19 is the drum SIDs' fine volume (drumVolume); the melodic SIDs have no use for it.
      if(chip<DRUM_CHIP_START&&(register&0x1f)===0x19)return;
      if(chip<DRUM_CHIP_START&&(register&0x1f)===0x18){
        this.chipVolumeBase[chip]=value;
        value=scaled(chip,value);
        written[chip]=value;
      }
      e.sid_write(register,value);
    };
    // The last value written per SID: the ramp rewrites only when the volume step changes.
    const written=new Array(DRUM_CHIP_START).fill(null);
    this.writeChipVolume=chip=>{
      const base=this.chipVolumeBase[chip];
      if(base===null)return;
      const value=scaled(chip,base);
      if(value===written[chip])return;
      written[chip]=value;
      e.sid_write(chip*0x20+0x18,value);
    };
    const forget=()=>{this.chipVolumeBase.fill(null);this.chipLevel.fill(1);this.chipLevelOut.fill(1);written.fill(null)};
    const overrides={
      sid_write:{value:write},
      sid_init:{value:(model,rate)=>{forget();return e.sid_init(model,rate)}}
    };
    if(e.sid_reset)overrides.sid_reset={value:()=>{forget();return e.sid_reset()}};
    return Object.create(e,overrides);
  }
  /** Sends every chip's gain (this.chipGains) to the engine: after each sid_init. */
  applyChipGains(){
    const e=this.exports;
    if(typeof e?.sid_set_chip_gain!=='function')return;
    this.chipGains.forEach((db,chip)=>e.sid_set_chip_gain(chip,db));
  }
  /**
   * Drum SIDs (4–6): the $D418 volume nibble is applied as output level, not written.
   * On the 8580 each volume step moves the chip's DC, and the drum boost (up to 24 dB)
   * makes that a click: at the first hit after start (volume 0 → the lane's, about −20 dBFS),
   * between lanes of different level on one SID (closed and open hat), and on every step of
   * a volume LFO. The chip always gets volume 15 (the same DC as its reset state) and the
   * nibble becomes a factor of the native output level (sid_set_chip_level, a ~1 ms glide
   * after the chip), multiplied with the hit's velocity level. The emulated volume is linear
   * in the nibble (within 4 %), so loudness is unchanged. Filter mode bits are written as given.
   * Register $19 (read-only on a real SID) carries the volume between nibble steps
   * (src/sid-filter-ui.js volumeRegisters: 128 is the nibble itself, 0 and 255 half a step
   * under and over), so the bus volume is not cut to 16 steps. It is taken here, never written.
   * Without sid_set_chip_level (an older WASM), writes pass through unchanged.
   */
  drumVolume(e){
    if(typeof e.sid_set_chip_level!=='function')return e;
    const chips=SID_CHIP_COUNT-DRUM_CHIP_START;
    const volume=new Array(chips).fill(1),hit=new Array(chips).fill(1);
    const nibble=new Array(chips).fill(15),fine=new Array(chips).fill(128);
    const apply=index=>e.sid_set_chip_level(DRUM_CHIP_START+index,Math.round(volume[index]*hit[index]*1000));
    const level=index=>Math.max(0,Math.min(15,nibble[index]+(fine[index]-128)/255))/15;
    const update=index=>{const next=level(index);if(next!==volume[index]){volume[index]=next;apply(index)}};
    const forget=()=>{volume.fill(1);hit.fill(1);nibble.fill(15);fine.fill(128)};
    const overrides={
      sid_write:{value:(register,value)=>{
        const index=(register>>5)-DRUM_CHIP_START;
        if(index>=0&&index<chips&&(register&0x1f)===0x19){fine[index]=value&255;update(index);return}
        if(index>=0&&index<chips&&(register&0x1f)===0x18){
          nibble[index]=value&15;
          update(index);
          value|=15;
        }
        e.sid_write(register,value);
      }},
      sid_set_chip_level:{value:(chip,permille)=>{
        const index=chip-DRUM_CHIP_START;
        if(!(index>=0&&index<chips)){e.sid_set_chip_level(chip,permille);return}
        hit[index]=Math.max(0,Math.min(1000,permille))/1000;
        apply(index);
      }},
      sid_init:{value:(model,rate)=>{forget();return e.sid_init(model,rate)}}
    };
    if(e.sid_reset)overrides.sid_reset={value:()=>{forget();for(let index=0;index<chips;index++)apply(index);return e.sid_reset()}};
    return Object.create(e,overrides);
  }
  /**
   * Drum SIDs (4–6): output level 0 while no hit sounds. With a band-pass or high-pass bus
   * filter routed, the emulated 8580 filter keeps a faint residue of tones with no voice
   * playing (measured 2026-12-14: 3.7, 7.7 and 15.4 kHz on the snare and hat SIDs). On its own
   * it is below one bit, but the drum boost (24 dB) made it a steady −64 dBFS whine from start.
   * Gate on (voice 1, before the voice rotation) opens the level at once; it closes once the
   * gate is off and the release in SR has run out (with the same margin as the noise parking).
   * Other level calls (volume nibble × velocity, priming) are kept and applied while open.
   * Without sid_set_chip_level (an older WASM), writes pass through unchanged.
   */
  drumIdleGate(e){
    if(typeof e.sid_set_chip_level!=='function'){this.runDrumIdleGate=null;return e}
    const chips=SID_CHIP_COUNT-DRUM_CHIP_START;
    const level=new Array(chips).fill(1000),open=new Array(chips).fill(false);
    const gated=new Array(chips).fill(false),sr=new Uint8Array(chips),closeAt=new Array(chips).fill(-1);
    const apply=index=>e.sid_set_chip_level(DRUM_CHIP_START+index,open[index]?level[index]:0);
    const forget=()=>{level.fill(1000);open.fill(false);gated.fill(false);sr.fill(0);closeAt.fill(-1)};
    const closeAll=()=>{for(let index=0;index<chips;index++)apply(index)};
    this.runDrumIdleGate=()=>{
      for(let index=0;index<chips;index++){
        if(!open[index]||gated[index]||closeAt[index]<0||currentFrame<closeAt[index])continue;
        open[index]=false;closeAt[index]=-1;apply(index);
      }
    };
    const releaseFrames=value=>Math.ceil((RELEASE_MS[value&15]*RELEASE_SILENCE_MARGIN+DRUM_PARK_PAD_MS)*sampleRate/1000);
    const overrides={
      sid_write:{value:(register,value)=>{
        const index=(register>>5)-DRUM_CHIP_START,offset=register&0x1f;
        if(index>=0&&index<chips){
          if(offset===6){sr[index]=value;if(closeAt[index]>=0)closeAt[index]=currentFrame+releaseFrames(value)}
          else if(offset===4){
            if(value&1){
              gated[index]=true;closeAt[index]=-1;
              if(!open[index]){open[index]=true;apply(index)}
            }else if(gated[index]||open[index]&&closeAt[index]<0){
              gated[index]=false;closeAt[index]=currentFrame+releaseFrames(sr[index]);
            }
          }
        }
        e.sid_write(register,value);
      }},
      sid_set_chip_level:{value:(chip,permille)=>{
        const index=chip-DRUM_CHIP_START;
        if(!(index>=0&&index<chips)){e.sid_set_chip_level(chip,permille);return}
        level[index]=permille;
        if(open[index])apply(index);
      }},
      sid_init:{value:(model,rate)=>{forget();const result=e.sid_init(model,rate);closeAll();return result}}
    };
    if(e.sid_reset)overrides.sid_reset={value:()=>{forget();const result=e.sid_reset();closeAll();return result}};
    closeAll();// the engine was initialized before this layer wraps it
    return Object.create(e,overrides);
  }
  /**
   * Drum SIDs (4–6): each hit plays on the next of the chip's three voices, so hits start on
   * time. Everything above (page, drum player, pitch envelopes, LFOs) keeps writing voice 1.
   *
   * Why (measured 2026-12-11): the SID never resets an envelope's rate counter. A voice left at
   * its drum's release rate waits for the counter to wrap before the next attack starts
   * (32,767 cycles, 33 ms): 31 of 32 kicks were late. So:
   * - A hit (voice 1's gate going 0 → 1) takes the next voice. The previous voice gets SR and
   *   AD $00: it fades within 6 ms and its counter then loops at the attack rate's period,
   *   ready for its next turn two hits later. One hit at a time per drum SID, as before.
   * - For one cycle after the gate the SID compares the counter with the decay rate, and a
   *   rested voice misses the attack's match one time in ten. So the gate is written with
   *   decay = attack and sustain 15 (the level holds at the top), and the real AD and SR follow
   *   at the start of the next block (runDrumVoiceDeferred), before the attack has ended.
   * Writes while no hit is held are kept for the next hit's voice. Control without a waveform
   * (Stop All, panic) goes to all three voices. Filter routing of voice 1 applies to all three.
   * Hits less than about 20 ms apart on one SID can still be late (a restarted voice needs 40 ms).
   */
  drumVoices(e){
    const chips=SID_CHIP_COUNT-DRUM_CHIP_START;
    const state=Array.from({length:chips},()=>({voice:2,gate:false,shadow:new Uint8Array(7),known:0}));
    const deferred=this.drumVoiceDeferred=[];
    const forget=()=>{
      for(const chip of state){chip.voice=2;chip.gate=false;chip.shadow.fill(0);chip.known=0}
      deferred.length=0;
    };
    const write=(index,voice,offset,value)=>e.sid_write((DRUM_CHIP_START+index)*0x20+voice*7+offset,value);
    // The real AD and SR of a chip's sounding voice; `all` also sends those not yet a block old.
    this.flushDrumVoiceDeferred=(index=null,all=false)=>{
      for(let i=deferred.length-1;i>=0;i--){
        const entry=deferred[i];
        if(index!==null&&entry.index!==index)continue;
        if(!all&&entry.frame>=currentFrame)continue;
        deferred.splice(i,1);
        const chip=state[entry.index];
        if(chip.voice!==entry.voice)continue;// that voice has been restarted since
        write(entry.index,entry.voice,5,chip.shadow[5]);
        write(entry.index,entry.voice,6,chip.shadow[6]);
      }
    };
    const waiting=index=>deferred.some(entry=>entry.index===index);
    const overrides={
      sid_write:{value:(register,value)=>{
        const index=(register>>5)-DRUM_CHIP_START,offset=register&0x1f;
        if(!(index>=0&&index<chips)){e.sid_write(register,value);return}
        if(offset===0x17){e.sid_write(register,value&1?value|7:value&~7);return}
        if(offset>=0x15){e.sid_write(register,value);return}
        if(offset>=7)return;// voices 2 and 3 belong to the rotation
        const chip=state[index];
        if(offset!==4){
          chip.shadow[offset]=value;chip.known|=1<<offset;
          // AD and SR of a hit whose real values are still to come: the deferred write sends them.
          if(chip.gate&&!((offset===5||offset===6)&&waiting(index)))write(index,chip.voice,offset,value);
          return;
        }
        if(value&1){
          if(chip.gate){write(index,chip.voice,4,value);return}
          this.flushDrumVoiceDeferred(index,true);
          const previous=chip.voice;
          write(index,previous,6,0);write(index,previous,5,0);
          chip.voice=(previous+1)%3;
          for(let o=0;o<4;o++)if(chip.known&1<<o)write(index,chip.voice,o,chip.shadow[o]);
          const ad=chip.shadow[5],sr=chip.shadow[6],attack=ad>>4;
          const gateAd=attack<<4|attack,gateSr=0xf0|sr&15;
          write(index,chip.voice,5,gateAd);write(index,chip.voice,6,gateSr);
          if(gateAd!==ad||gateSr!==sr)deferred.push({index,voice:chip.voice,frame:currentFrame});
          write(index,chip.voice,4,value&~1);write(index,chip.voice,4,value);
          chip.gate=true;
          return;
        }
        if(chip.gate){
          this.flushDrumVoiceDeferred(index,true);
          write(index,chip.voice,4,value);chip.gate=false;
        }else if(!(value&0xf0)){
          for(let voice=0;voice<3;voice++)write(index,voice,4,value);
        }
        chip.shadow[4]=value;chip.known|=1<<4;
      }},
      sid_init:{value:(model,rate)=>{forget();return e.sid_init(model,rate)}}
    };
    if(e.sid_reset)overrides.sid_reset={value:()=>{forget();return e.sid_reset()}};
    return Object.create(e,overrides);
  }
  /** Once per block: the real AD and SR of drum hits gated in an earlier block (drumVoices). */
  runDrumVoiceDeferred(){
    if(this.drumVoiceDeferred?.length)this.flushDrumVoiceDeferred();
  }
  /**
   * SID 1–3: a note on a rested voice starts on time. Same cause as in drumVoices (the envelope's
   * rate counter is never reset), but a patch can use all three voices, so they do not rotate:
   * - Once a voice's release has ended it rests at AD and SR $00. Its counter then loops at the
   *   shortest period, ready for an attack 33 ms later. Envelope changes are kept for its next note.
   * - The gate is written with decay = attack and sustain 15, and the real AD and SR follow at the
   *   start of the next block (runSynthVoices). Without this a rested voice is late one time in ten.
<<<<<<< HEAD
   * - Before an arp's step its voices get ready (prepareSynthVoices, from worklet-generators.js). On a
   *   voice still held, decay 0 brings the counter to the shortest period, and its level stays at the
   *   sustain level. On a released one AD and SR $00 end the tail. Not with a slow attack: it swells
   *   from the tail before it, and from silence each note of a pad would stay 12 dB quieter.
   * A live note on a voice that still sounds or releases can be late by up to 33 ms, as on the chip.
=======
   * A note on a voice that still sounds or releases can be late by up to 33 ms, as on the chip.
>>>>>>> origin/main
   */
  synthVoices(e){
    const state=Array.from({length:DRUM_CHIP_START*3},()=>({}));
    const forget=()=>{
      // resting: the engine starts with AD and SR $00. gateFrame: the real AD and SR are still to come.
<<<<<<< HEAD
      // prepared: held with decay 0 until the arp's next note.
      for(const voice of state)Object.assign(voice,{ad:0,sr:0,gate:false,resting:true,prepared:false,gateFrame:-1,gateOffFrame:0,restAt:Infinity});
=======
      for(const voice of state)Object.assign(voice,{ad:0,sr:0,gate:false,resting:true,gateFrame:-1,gateOffFrame:0,restAt:Infinity});
>>>>>>> origin/main
    };
    forget();
    const write=(index,offset,value)=>e.sid_write((index/3|0)*0x20+index%3*7+offset,value);
    const sendEnvelope=index=>{
      const voice=state[index];
      voice.gateFrame=-1;
<<<<<<< HEAD
      write(index,5,voice.prepared?voice.ad&0xf0:voice.ad);write(index,6,voice.sr);
    };
    const rest=index=>{
      Object.assign(state[index],{restAt:Infinity,resting:true});
      write(index,6,0);write(index,5,0);
    };
    this.prepareSynthVoices=voices=>{
      for(const index of voices){
        const voice=state[index];
        if(!voice||voice.resting||voice.prepared||voice.ad>>4>LAST_PREPARED_ATTACK)continue;
        if(!voice.gate){rest(index);continue}
        voice.prepared=true;
        if(voice.gateFrame<0)write(index,5,voice.ad&0xf0);
      }
    };
    this.unprepareSynthVoices=()=>{
      state.forEach((voice,index)=>{
        if(!voice.prepared)return;
        voice.prepared=false;
        if(voice.gateFrame<0)write(index,5,voice.ad);
      });
=======
      write(index,5,voice.ad);write(index,6,voice.sr);
>>>>>>> origin/main
    };
    const restFrame=index=>state[index].gateOffFrame+this.releaseSilencer.releaseFrames(state[index].sr,index);
    this.runSynthVoices=()=>{
      for(let index=0;index<state.length;index++){
        const voice=state[index];
        if(voice.gateFrame>=0&&voice.gateFrame<currentFrame)sendEnvelope(index);
<<<<<<< HEAD
        if(voice.restAt<=currentFrame)rest(index);
=======
        if(voice.restAt<=currentFrame){
          voice.restAt=Infinity;voice.resting=true;
          write(index,6,0);write(index,5,0);
        }
>>>>>>> origin/main
      }
    };
    const overrides={
      sid_write:{value:(register,value)=>{
        const chip=register>>5,offset=register&0x1f;
        if(chip>=DRUM_CHIP_START||offset>20){e.sid_write(register,value);return}
        const index=chip*3+(offset/7|0),voice=state[index],voiceOffset=offset%7;
        if(voiceOffset===5||voiceOffset===6){
          voice[voiceOffset===5?'ad':'sr']=value;
          if(voice.resting||voice.gateFrame>=0)return;
<<<<<<< HEAD
          e.sid_write(register,voice.prepared&&voiceOffset===5?value&0xf0:value);
=======
          e.sid_write(register,value);
>>>>>>> origin/main
          // As ReleaseSilencer: a new release during the release can only lengthen the wait.
          if(voiceOffset===6&&voice.restAt!==Infinity)voice.restAt=Math.max(voice.restAt,restFrame(index));
          return;
        }
        if(voiceOffset===4&&(value&1)!==(voice.gate?1:0)){
          if(value&1){
            const attack=voice.ad>>4,gateAd=attack<<4|attack,gateSr=0xf0|voice.sr&15;
            write(index,5,gateAd);write(index,6,gateSr);
<<<<<<< HEAD
            Object.assign(voice,{gate:true,resting:false,prepared:false,restAt:Infinity,gateFrame:gateAd===voice.ad&&gateSr===voice.sr?-1:currentFrame});
          }else{
            if(voice.gateFrame>=0)sendEnvelope(index);
            voice.gate=false;
            if(voice.prepared){
              // The next note is less than PREPARE_MS away: release 0, and no envelope until then.
              write(index,6,voice.sr&0xf0);
              voice.prepared=false;voice.resting=true;
            }else{voice.gateOffFrame=currentFrame;voice.restAt=restFrame(index)}
=======
            Object.assign(voice,{gate:true,resting:false,restAt:Infinity,gateFrame:gateAd===voice.ad&&gateSr===voice.sr?-1:currentFrame});
          }else{
            if(voice.gateFrame>=0)sendEnvelope(index);
            voice.gate=false;voice.gateOffFrame=currentFrame;voice.restAt=restFrame(index);
>>>>>>> origin/main
          }
        }
        e.sid_write(register,value);
      }},
      sid_init:{value:(model,rate)=>{forget();return e.sid_init(model,rate)}}
    };
    if(e.sid_reset)overrides.sid_reset={value:()=>{forget();return e.sid_reset()}};
    return Object.create(e,overrides);
  }
  /** A melodic SID's velocity level (0..1), from a note-on; the written volume ramps to it. */
  setChipLevel(chip,level){
    if(!Number.isInteger(chip)||chip<0||chip>=DRUM_CHIP_START||!this.chipLevel)return;
    this.chipLevel[chip]=Number.isFinite(level)?Math.max(0,Math.min(1,level)):1;
  }
  /**
   * Once per block: move each SID's written level toward its target, at most 4 volume
   * steps up (~10 ms to full) or 1 step down (~40 ms from full to 1) per block, and
   * rewrite $D418 when the written nibble changes.
   */
  rampChipLevels(){
    if(!this.chipLevelOut)return;
    for(let chip=0;chip<DRUM_CHIP_START;chip++){
      const target=this.chipLevel[chip],out=this.chipLevelOut[chip];
      if(out===target)continue;
      const next=target>out?Math.min(target,out+4/15):Math.max(target,out-1/15);
      this.chipLevelOut[chip]=next;
      this.writeChipVolume(chip);
    }
  }
  observeGate(register,value){
    const chip=register>>5,offset=register&31;
    if(chip>2||offset>18||offset%7!==4)return;
    const bit=1<<((offset-4)/7);
    if(value&1){this.voiceGates[chip]|=bit;this.voiceGateHold[chip]|=bit}
    else this.voiceGates[chip]&=~bit;
  }
  trackReleases(e){
    const silencer=new ReleaseSilencer((register,value)=>e.sid_write(register,value),SID_CHIP_COUNT);
    silencer.enabled=this.releaseSilenceEnabled;
    this.releaseSilencer=silencer;
    // WASM exports are read-only, so overrides are defined, not assigned.
    const overrides={
      sid_write:{value:(register,value)=>{silencer.observe(register,value,currentFrame);this.observeGate(register,value);e.sid_write(register,value)}},
      sid_init:{value:(model,rate)=>{silencer.reset();this.voiceGates=[0,0,0];return e.sid_init(model,rate)}},
    };
    if(e.sid_reset)overrides.sid_reset={value:()=>{silencer.reset();return e.sid_reset()}};
    return Object.create(e,overrides);
  }
  process(_inputs,outputs){
    const channels=outputs[0];
    for(const channel of channels)channel.fill(0);
    zeroBusOutput(outputs[1]);
    zeroBusOutput(outputs[2]);
    if(this.mirrorStatusPending)this.flushMirrorStatus();
    const blockEnd=currentFrame+(channels[0]?.length??128);
    let drumSteps=[];
    if(this.drumShadow?.running)drumSteps=this.drumShadow.advance(blockEnd,this.mirror?.transport)??[];
    if(this.drumShadow||this.workletDrums)this.flushShadowStatus();
    const e=this.exports;if(!e)return true;
    // Aftertouch smoothing, once per block before modulation and pitch read it.
    if(this.pressure!==this.pressureTarget){
      this.pressure+=(this.pressureTarget-this.pressure)*this.pressureCoeff;
      if(Math.abs(this.pressureTarget-this.pressure)<0.001)this.pressure=this.pressureTarget;
    }
    this.rampChipLevels();
    this.runDrumPrimes();
    this.runDrumVoiceDeferred();
    this.runSynthVoices?.();
    this.runDrumIdleGate?.();
    this.applyAudioClockModulation();
    const queuedWrites=this.queue.length;
    for(const item of this.queue){
      if(Array.isArray(item)){e.sid_write(item[0],item[1]);this.writes++}
      else if(item?.type==='note-op')this.applyNoteOp(item);
      else if(item?.type==='sequencer-generators')this.applyGeneratorControl(item);
      // Velocity plan V2: the page controller's level for a SID, in order with that note's writes.
      else if(item?.type==='chip-level')this.setChipLevel(item.chip,item.level);
    }
    if(this.generators?.running){
      try{this.generators.block(blockEnd,this.mirror?.transport)}catch(err){this.generatorError(err)}
    }
    if(this.generators?.hasReport())this.port.postMessage({type:'sequencer-generators-status',...this.generators.takeReport()});
    this.queue.length=0;
    // After the page's writes, so a drum hit's bus filter wins over a page
    // filter write to SID 4–6 in the same block.
    if(this.workletDrums){
      const commands=this.drumCommands;this.drumCommands=[];
      try{commands.push(...this.workletDrums.block(drumSteps,this.mirror,blockEnd))}
      catch(err){this.port.postMessage({type:'sequencer-shadow-status',sampleRate,steps:[],dropped:0,lead:null,error:String(err?.message??err)})}
      this.applyDrumCommands(commands);
    }
    if((this.keyLatencyEnabled||this.timingEnabled)&&queuedWrites>0){
      this.energyArmed=true;this.energyBlocks=0;
    }
    // Frequency updates occur at render-block boundaries, using the audio frame
    // clock. Max scheduling granularity is one render quantum (128 frames).
    for(const [register,state] of this.pitchEnvelopes){
      if(state.startFrame===null)state.startFrame=currentFrame;
      const ms=(currentFrame-state.startFrame)*1000/sampleRate;
      const points=state.points;
      const stepSemitones=state.waveSteps?this.runWaveSteps(register,state.waveSteps,ms):0;
      let semitones=points[0].semitones;
      if(ms>=points[points.length-1].ms){
        semitones=state.end==='zero'?0:points[points.length-1].semitones;
      }else{
        for(let i=1;i<points.length;i++){
          if(ms<=points[i].ms){
            const a=points[i-1],b=points[i];let t=(ms-a.ms)/(b.ms-a.ms);
            if(state.interpolation==='curve')t=t*t*(3-2*t);
            semitones=a.semitones+(b.semitones-a.semitones)*t;
            break;
          }
        }
      }
      semitones+=stepSemitones;
      if(state.glide){
        if(state.glide.startFrame===null)state.glide.startFrame=currentFrame;
        semitones+=this.glideOffset(state.glide,currentFrame);
        if(currentFrame-state.glide.startFrame>=state.glide.ms*sampleRate/1000)state.glide=null;
      }
      const chip=Math.floor(register/0x20);
      const lfo=state.vibrato||chip<DRUM_CHIP_START?this.pitchLfoOffsets(chip):null;
      if(lfo)semitones+=Math.max(-24,Math.min(24,lfo.pitchOffset));
      const vib=state.vibrato;
      if(vib&&ms>vib.delay){
        const base=vib.sync?this.syncedLfoHz(this.modulationConfig?.bpm,vib.division):vib.rate;
        const hz=Math.max(0.5,Math.min(64,base+(lfo?.vibratoRate??0)));
        const depth=Math.max(0,Math.min(100,vib.depth+(lfo?.vibratoDepth??0)));
        // Step Hz: hold each value for a 50 Hz frame, and swing a fixed frequency step set at middle C.
        const at=vib.stepHz?Math.floor((state.vibratoTime??0)*50)/50*hz:state.vibratoPhase;
        const p=at-Math.floor(at);
        const tri=p<0.25?4*p:p<0.75?2-4*p:4*p-4;
        if(vib.stepHz){
          const step=VIBRATO_STEP_REFERENCE*(2**(depth/1200)-1);
          const ratio=1+tri*step/Math.max(1,state.baseFrequency);
          semitones+=ratio>0?12*Math.log2(ratio):0;
        }else semitones+=depth/100*tri;
        state.vibratoPhase+=hz*128/sampleRate;
        state.vibratoTime=(state.vibratoTime??0)+128/sampleRate;
      }
      const frequency=Math.max(0,Math.min(65535,Math.round(state.baseFrequency*2**(semitones/12))));
      if(frequency!==state.lastFrequency){
        e.sid_write(register,frequency&255);e.sid_write(register+1,frequency>>8);
        state.lastFrequency=frequency;this.writes+=2;
      }
    }
    const frames=channels[0].length;
    // Optional worklet performance timing: browsers may not expose
    // performance.now() in AudioWorkletGlobalScope. Never depend on it for audio.
    const clock=this.timingEnabled&&typeof performance!=='undefined'&&typeof performance.now==='function';
    const started=clock?performance.now():null;
    this.releaseSilencer?.due(currentFrame);
    if(e.sid_render(frames)!==frames)return true;
    if(started!==null){
      const elapsed=performance.now()-started;
      this.renderMsTotal+=elapsed;
      this.renderMsMax=Math.max(this.renderMsMax,elapsed);
      this.timedRenderBlocks++;
    }
    if(this.pendingLatencyProbes.length){
      for(const id of this.pendingLatencyProbes)this.port.postMessage({type:'latency-probe-result',id});
      this.pendingLatencyProbes.length=0;
    }
    const ptr=e.sid_pcm_ptr();
    if(ptr<0 || ptr+frames*2>e.memory.buffer.byteLength){this.port.postMessage({type:'error',message:'Invalid PCM buffer'});this.exports=null;return true}
    const stereo=e.memory.buffer.byteLength>=ptr+frames*4;
    const pcm=stereo?new Int16Array(e.memory.buffer,ptr,frames*2):new Int16Array(e.memory.buffer,ptr,frames);
    if(this.monitorRecording){
      const allowed=Math.min(frames,Math.max(0,this.recordMaxFrames-this.recordFrames));
      if(this.recording){
        if(this.eventLogEnabled&&allowed>0&&this.recordFrames===0){
          this.port.postMessage({type:'wav-first-frame',audioFrame:currentFrame,sampleRate});
        }
        let consumed=0;
        while(consumed<allowed){
          const copy=Math.min(allowed-consumed,(this.recordSamples.length-this.recordLength)/this.recordChannels);
          for(let i=0;i<copy;i++){
            // Offset by `consumed`: a block can straddle a buffer flush.
            const frame=consumed+i;
            const left=stereo?pcm[frame*2]:pcm[frame],right=stereo?pcm[frame*2+1]:left;
            if(this.recordChannels===2){
              this.recordSamples[this.recordLength++]=left;
              this.recordSamples[this.recordLength++]=right;
            }else this.recordSamples[this.recordLength++]=(left+right)/2;
          }
          consumed+=copy;
          if(this.recordLength===this.recordSamples.length)this.flushRecording();
        }
      }
      this.recordFrames+=allowed;
      if(this.recordFrames>=this.recordMaxFrames){
        this.recording=false;this.monitorRecording=false;this.flushRecording();
        this.port.postMessage({type:'record-limit'});
      }
    }
    let peak=0;
    let chipPeaks=null;
    const peaksPtr=e.sid_chip_peaks_ptr?.();
    const peakBytes=SID_CHIP_COUNT*4;
    if(Number.isInteger(peaksPtr)&&peaksPtr>=0&&peaksPtr+peakBytes<=e.memory.buffer.byteLength)
      chipPeaks=Array.from(new Float32Array(e.memory.buffer,peaksPtr,SID_CHIP_COUNT));
    for(let i=0;i<frames;i++){
      const left=stereo?pcm[i*2]/32768:pcm[i]/32768;
      const right=stereo?pcm[i*2+1]/32768:left;
      const value=Math.max(Math.abs(left),Math.abs(right));
      peak=Math.max(peak,value);
      if(channels[0])channels[0][i]=left*BUS_OUTPUT_GAIN;
      if(channels[1])channels[1][i]=right*BUS_OUTPUT_GAIN;
    }
    copyBusStem(outputs[1],e,e.sid_keys_pcm_ptr?.(),frames);
    copyBusStem(outputs[2],e,e.sid_drums_pcm_ptr?.(),frames);
    const releases=this.releaseSilencer;
    if(releases){
      const leaks=!releases.enabled,drumChips=SID_CHIP_COUNT-DRUM_CHIP_START;
      // A chip that just started still slides to its resting level (applySettle mutes that).
      const settled=this.settleMute<=0&&this.settleFade<=0;
      this.keysRest.apply(outputs[1],frames,settled&&releases.released(0,DRUM_CHIP_START,currentFrame),leaks);
      this.drumsRest.apply(outputs[2],frames,settled&&releases.released(DRUM_CHIP_START,drumChips,currentFrame),leaks);
    }
    this.applySettle(outputs,frames);
    if(this.traceFirstRender){
      this.traceFirstRender=false;
      this.port.postMessage({type:'sid-first-render',audioFrame:currentFrame,frames,sampleRate});
    }
    if(this.eventLogEnabled&&this.pendingNoteEvents.length){
      // One bounded acknowledgment per block with tagged events, never console logging.
      this.port.postMessage({type:'note-rendered',eventIds:this.pendingNoteEvents,
        audioFrame:typeof currentFrame==='number'?currentFrame:null,frames,sampleRate});
      this.pendingNoteEvents=[];
    }
    if(this.energyArmed){
      this.energyBlocks++;
      let sampleOffset=-1;
      for(let i=0;i<frames;i++){
        const sample=stereo?Math.max(Math.abs(pcm[i*2]),Math.abs(pcm[i*2+1])):Math.abs(pcm[i]);
        if(sample>655){sampleOffset=i;break}
      }
      if(sampleOffset>=0||this.energyBlocks>=16){
        this.port.postMessage({type:'first-energy',hit:sampleOffset>=0,sampleOffset,blocks:this.energyBlocks,sampleRate,frames});
        this.energyArmed=false;
      }
    }
    this.lastPeak=Math.max(this.lastPeak,peak);
    this.masterPeakHold=Math.max(this.masterPeakHold,peak);
    let blockPeaks=null;
    if(Array.isArray(chipPeaks))blockPeaks=chipPeaks;
    else{
      const estimate=Math.min(1,peak*this.mixedMeterGain);
      blockPeaks=zeroChipPeaks().map(()=>estimate);
    }
    const chipCount=Math.min(SID_CHIP_COUNT,blockPeaks.length);
    for(let i=0;i<chipCount;i++){
      const sample=blockPeaks[i]||0;
      this.chipPeakHold[i]=Math.max(this.chipPeakHold[i],sample);
      this.chipPeakInterval[i]=Math.max(this.chipPeakInterval[i],sample);
    }
    if(++this.meterBlocks%16===0){
      this.port.postMessage({type:'meter-levels',chipPeaks:[...this.chipPeakHold],masterPeak:this.masterPeakHold,voiceGates:this.voiceGateHold});
      this.voiceGateHold=[...this.voiceGates];
      this.chipPeakHold=zeroChipPeaks();this.masterPeakHold=0;
    }
    if(++this.blocks%128===0){
      this.port.postMessage({
        type:'audio-stats',peak:this.lastPeak,chipPeaks:[...this.chipPeakInterval],writes:this.writes,frames:frames*128,
        renderAvgMs:this.timedRenderBlocks?this.renderMsTotal/this.timedRenderBlocks:null,
        renderMaxMs:this.timedRenderBlocks?this.renderMsMax:null,
        renderBudgetMs:frames*1000/sampleRate,audioFrame:currentFrame,
        threaded:this.exports?.threadStats?.()??null
      });
      if(this.noteController||this.noteControllerMissing){
        this.port.postMessage({type:'note-controller-status',...(this.noteController?.takeStats()??{ops:0,writes:0,errors:0,lastError:null}),
          missing:this.noteControllerMissing});
        this.noteControllerMissing=0;
      }
      this.lastPeak=0;this.writes=0;
      this.chipPeakInterval=zeroChipPeaks();
      this.renderMsTotal=0;this.renderMsMax=0;this.timedRenderBlocks=0;
    }
    return true;
  }
}
registerProcessor('residfp-processor',ReSidFpProcessor);
