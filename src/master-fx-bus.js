import {SWEEP_FLANGER_BASE,SWEEP_PHASER_CENTER,compressorAudioParams,delayAudioParams,distortionAudioParams,distortionGateThreshold,distortionCurve,fxBypassed,limiterAudioParams,limiterCeilingCurve,phaserAudioParams,sweepScreamCurve,validateMasterFx} from './master-fx.js?v=__BUILD_ID__';
import {FX_EFFECTS,fxEffectOf,fxSignalPath,validateFxEffect,validateFxOrder} from './fx-chains.js?v=__BUILD_ID__';
import {EQ_SMOOTH_SECONDS,defaultFxEq,validateFxEq} from './fx-eq.js?v=__BUILD_ID__';
import {shelfQBells} from './fx-eq-curve.js?v=__BUILD_ID__';

function stereoGain(context){
 const gain=context.createGain();
 gain.channelCount=2;
 gain.channelCountMode='explicit';
 gain.channelInterpretation='speakers';
 return gain;
}

function stereoProcessor(node){
 node.channelCount=2;
 node.channelCountMode='explicit';
 return node;
}

function monoNode(node){
 node.channelCount=1;
 node.channelCountMode='explicit';
 return node;
}

function monoGain(context){
 return monoNode(context.createGain());
}

/** The 2× oversampled distortion shaper's delay (about 2.8 ms), with a little margin. */
const DISTORTION_LATENCY_SECONDS=0.004;
/** A DynamicsCompressorNode's fixed look-ahead (6 ms), with a little margin. */
const DYNAMICS_LOOKAHEAD_SECONDS=0.008;
// Align chains: the most one chain can wait for the other (all effects: 14.8 ms), and the glide.
const ALIGN_MAX_SECONDS=0.05;
const ALIGN_GLIDE_SECONDS=0.01;
/** The dip to silence and back while a chain's effects are rewired in a new order. */
const REWIRE_FADE_SECONDS=0.012;

/**
 * Sets a gain at `at`, dropping anything scheduled from now on first: a switch-on is scheduled a
 * few ms ahead, and a switch-off right after it must not be overruled by that later event.
 */
function setGainAt(param,value,at,now){
 param.cancelScheduledValues?.(now);
 param.setValueAtTime(value,at);
}

function linkOutput(output,destination){
 let live=false;
 return function set(next){
  if(next===live)return;
  live=next;
  if(next)output.connect(destination);
  else output.disconnect(destination);
 };
}

/** Time constant of the EQ's on/off and Listen crossfades, in seconds: settled in about 10 ms. */
const EQ_SWITCH_SECONDS=0.003;
/** How long after a crossfade the silent branch stays fed, in ms, so its fade-out is not cut. */
const EQ_UNFEED_MS=50;
/** Q of the Listen filter for the low and high bands: a plain second-order low-pass or high-pass. */
const EQ_LISTEN_SHELF_Q=0.707;

/**
 * One chain's three-band EQ (agents/fx-eq-plan.md, E3): low shelf → mid bell → high shelf
 * between `input` and `output`. Each shelf is followed by the two bells that give it its Q
 * (shelfQBells() in fx-eq-curve.js), flat at the default Q.
 *
 * - Off: `input` reaches `output` through `dry` only, and the filters are not fed, so they
 *   cost nothing.
 * - `apply(eq)` glides the filter values (no zipper noise on a swept fader) and crossfades
 *   between the dry and the filtered path when `enabled` changes.
 * - `listen(band)` plays only that band's range ('low', 'mid' or 'high') through a separate
 *   filter until `listen(null)`. It reads `input`, so it works with the EQ off. Never saved.
 *
 * Where a value cannot glide (no setTargetAtTime: the tests' fake context) it is set at once.
 */
export function createEqStage(context){
 const input=stereoGain(context),output=stereoGain(context);
 const dry=stereoGain(context),wet=stereoGain(context),normal=stereoGain(context),listenGain=stereoGain(context);
 const filter=type=>{const node=stereoProcessor(context.createBiquadFilter());node.type=type;return node};
 const low=filter('lowshelf'),mid=filter('peaking'),high=filter('highshelf'),listenFilter=filter('bandpass');
 const lowBells=[filter('peaking'),filter('peaking')],highBells=[filter('peaking'),filter('peaking')];
 const bellsFor=eq=>[[lowBells,shelfQBells('lowshelf',eq.lowFreq,eq.lowGain,eq.lowQ,context.sampleRate||48000)],
  [highBells,shelfQBells('highshelf',eq.highFreq,eq.highGain,eq.highQ,context.sampleRate||48000)]];
 /** Calls write(param, value) for every value of the four bells. */
 const writeBells=(eq,write)=>{for(const [nodes,bells] of bellsFor(eq))nodes.forEach((node,i)=>{
  write(node.frequency,bells[i].freq);write(node.gain,bells[i].gain);write(node.Q,bells[i].q)})};
 const now0=context.currentTime||0,start=defaultFxEq();
 const set=(param,value)=>param.setValueAtTime(value,now0);
 set(dry.gain,1);set(wet.gain,0);set(normal.gain,1);set(listenGain.gain,0);
 set(low.frequency,start.lowFreq);set(low.gain,start.lowGain);
 set(mid.frequency,start.midFreq);set(mid.gain,start.midGain);set(mid.Q,start.midQ);
 set(high.frequency,start.highFreq);set(high.gain,start.highGain);
 writeBells(start,set);
 set(listenFilter.frequency,start.midFreq);set(listenFilter.Q,start.midQ);
 input.connect(dry);dry.connect(normal);normal.connect(output);
 const path=[low,...lowBells,mid,high,...highBells,wet,normal];
 path.slice(1).forEach((node,i)=>path[i].connect(node));
 listenFilter.connect(listenGain);listenGain.connect(output);
 const feedEq=linkOutput(input,low),feedListen=linkOutput(input,listenFilter);

 const glides=param=>typeof param.setTargetAtTime==='function';
 const glide=(param,value,seconds)=>{
  const now=context.currentTime||0;
  if(glides(param))param.setTargetAtTime(value,now,seconds);
  else param.setValueAtTime(value,now);
 };
 let current=start,band=null,offTimer=null,listenTimer=null;
 function listenSettings(eq,name){
  if(name==='low')return {type:'lowpass',frequency:eq.lowFreq,q:EQ_LISTEN_SHELF_Q};
  if(name==='high')return {type:'highpass',frequency:eq.highFreq,q:EQ_LISTEN_SHELF_Q};
  return {type:'bandpass',frequency:eq.midFreq,q:eq.midQ};
 }
 function apply(value){
  const eq=validateFxEq(value),was=current.enabled;
  current=eq;
  glide(low.frequency,eq.lowFreq,EQ_SMOOTH_SECONDS);glide(low.gain,eq.lowGain,EQ_SMOOTH_SECONDS);
  glide(mid.frequency,eq.midFreq,EQ_SMOOTH_SECONDS);glide(mid.gain,eq.midGain,EQ_SMOOTH_SECONDS);glide(mid.Q,eq.midQ,EQ_SMOOTH_SECONDS);
  glide(high.frequency,eq.highFreq,EQ_SMOOTH_SECONDS);glide(high.gain,eq.highGain,EQ_SMOOTH_SECONDS);
  writeBells(eq,(param,value)=>glide(param,value,EQ_SMOOTH_SECONDS));
  if(eq.enabled&&!was){
   clearTimeout(offTimer);offTimer=null;
   feedEq(true);
   glide(wet.gain,1,EQ_SWITCH_SECONDS);glide(dry.gain,0,EQ_SWITCH_SECONDS);
  }else if(!eq.enabled&&was){
   glide(dry.gain,1,EQ_SWITCH_SECONDS);glide(wet.gain,0,EQ_SWITCH_SECONDS);
   clearTimeout(offTimer);
   if(glides(wet.gain))offTimer=setTimeout(()=>{offTimer=null;feedEq(false)},EQ_UNFEED_MS);
   else feedEq(false);
  }
  if(band){
   const next=listenSettings(eq,band);
   glide(listenFilter.frequency,next.frequency,EQ_SMOOTH_SECONDS);glide(listenFilter.Q,next.q,EQ_SMOOTH_SECONDS);
  }
 }
 function listen(name){
  const next=name==='low'||name==='mid'||name==='high'?name:null;
  if(next===band)return;
  band=next;
  clearTimeout(listenTimer);listenTimer=null;
  if(next){
   const to=listenSettings(current,next),now=context.currentTime||0;
   listenFilter.type=to.type;
   listenFilter.frequency.setValueAtTime(to.frequency,now);listenFilter.Q.setValueAtTime(to.q,now);
   feedListen(true);
   glide(normal.gain,0,EQ_SWITCH_SECONDS);glide(listenGain.gain,1,EQ_SWITCH_SECONDS);
   return;
  }
  glide(normal.gain,1,EQ_SWITCH_SECONDS);glide(listenGain.gain,0,EQ_SWITCH_SECONDS);
  if(glides(listenGain.gain))listenTimer=setTimeout(()=>{listenTimer=null;feedListen(false)},EQ_UNFEED_MS);
  else feedListen(false);
 }
 return {input,output,low,lowBells,mid,high,highBells,dry,wet,normal,listenFilter,listenGain,apply,listen,listening:()=>band};
}

/** The EQ probe's analysers: bins of about 6 Hz, so the lowest one-third-octave band has one. */
const EQ_PROBE_FFT_SIZE=8192,EQ_PROBE_SMOOTHING=0.8;

/**
 * Reads the spectrum of what each chain sends to the mix (agents/fx-eq-plan.md, E8): an analyser on
 * each bus's `toOutput`, before the chain's Level. The analysers lead nowhere, so the sound does not
 * change. `read(name, floatArray)` fills in `bins` levels in dB for 'synth' or 'drums'; `close()`
 * takes both analysers off again. `smoothing` (0 to 1) is how much of the last read each read keeps.
 */
export function createEqProbe(context,synthBus,drumsBus,{smoothing=EQ_PROBE_SMOOTHING}={}){
 const tap=bus=>{
  const analyser=context.createAnalyser();
  analyser.fftSize=EQ_PROBE_FFT_SIZE;
  analyser.smoothingTimeConstant=smoothing;
  bus.toOutput.connect(analyser);
  return {bus,analyser};
 };
 const taps={synth:tap(synthBus),drums:tap(drumsBus)};
 let closed=false;
 return {
  sampleRate:context.sampleRate,fftSize:EQ_PROBE_FFT_SIZE,bins:EQ_PROBE_FFT_SIZE/2,
  read(name,levels){taps[name].analyser.getFloatFrequencyData(levels)},
  close(){
   if(closed)return;
   closed=true;
   for(const {bus,analyser} of Object.values(taps))bus.toOutput.disconnect(analyser);
  }
 };
}

/*
 * The effects, one function each. A stage is {in, out, nodes, apply(settings, bpm)}: the bus wires
 * the stages in the chain's order, and nothing in one runs until the bus connects it. `apply` takes
 * that effect's own checked settings. Inside, an effect is fed only while it is on, so an idle one
 * costs no processor time. `dispose()`, where there is one, ends what would keep running when the stage
 * is dropped. A chain can hold two of an effect: two stages from the same function.
 */

/** Distortion: dry beside gate → drive → shaper → scoop → presence → tone. */
function createDistortionStage(context,createGate){
 const now0=context.currentTime||0;
 const distIn=stereoGain(context);
 const distDry=stereoGain(context);
 const distWet=stereoGain(context);
 const drive=stereoGain(context);
 const level=stereoGain(context);
 const sum=stereoGain(context);
 const shaper=stereoProcessor(context.createWaveShaper());
 shaper.curve=distortionCurve(12);
 shaper.oversample='2x';
 const pre=stereoProcessor(context.createBiquadFilter());
 pre.type='highshelf';
 pre.frequency.setValueAtTime(1400,now0);
 pre.Q.setValueAtTime(1,now0);
 const scoop=stereoProcessor(context.createBiquadFilter());
 scoop.type='peaking';
 scoop.frequency.setValueAtTime(700,now0);
 scoop.Q.setValueAtTime(0.8,now0);
 const presence=stereoProcessor(context.createBiquadFilter());
 presence.type='highshelf';
 presence.frequency.setValueAtTime(3200,now0);
 presence.Q.setValueAtTime(1,now0);
 const tone=stereoProcessor(context.createBiquadFilter());
 tone.type='lowpass';
 tone.Q.setValueAtTime(0.707,now0);
 pre.connect(shaper);
 shaper.connect(scoop);
 scoop.connect(presence);
 presence.connect(tone);
 tone.connect(level);
 level.connect(distWet);
 // The Gate sits in front of both, only while it is in use: made the first time it is.
 const feedDry=linkOutput(distIn,distDry),feedDrive=linkOutput(distIn,drive);
 feedDry(true);feedDrive(true);
 let gate=null,feedGate=null;
 function applyGate(threshold,now){
  const on=threshold!==null&&typeof createGate==='function';
  if(on&&!gate){
   gate=createGate();
   gate.connect(distDry);gate.connect(drive);
   feedGate=linkOutput(distIn,gate);
  }
  if(on)gate.parameters.get('threshold').setValueAtTime(threshold,now);
  feedGate?.(on);
  feedDry(!on);feedDrive(!on);
 }
 distDry.connect(sum);
 distWet.connect(sum);
 const feedDistortion=linkOutput(drive,pre);
 let distortionOn=false,shapedFor={driveDb:null,voice:null};
 function apply(settings){
  const shaped=distortionAudioParams(settings);
  const now=context.currentTime||0;
  const distortionNext=settings.enabled===true;
  feedDistortion(distortionNext);
  applyGate(distortionGateThreshold(settings),now);
  // Newly switched on, the oversampled shaper passes nothing for about 3 ms: the dry wire
  // stays as it was that long, so there is no gap.
  const distortionAt=distortionNext&&!distortionOn?now+DISTORTION_LATENCY_SECONDS:now;
  distortionOn=distortionNext;
  setGainAt(distDry.gain,shaped.dry,distortionAt,now);
  setGainAt(distWet.gain,shaped.wet,distortionAt,now);
  drive.gain.setValueAtTime(shaped.drive,now);
  pre.gain.setValueAtTime(shaped.edge,now);
  scoop.gain.setValueAtTime(shaped.scoop,now);
  presence.gain.setValueAtTime(shaped.presence,now);
  // Every edit of any effect comes through here, and the curve is 8193 points: it is made again only when it changes.
  const {drive:driveDb,voice}=settings;
  if(driveDb!==shapedFor.driveDb||voice!==shapedFor.voice){
   shaper.curve=distortionCurve(driveDb,8193,voice);
   shapedFor={driveDb,voice};
  }
  level.gain.setValueAtTime(shaped.level,now);
  tone.frequency.setValueAtTime(shaped.tone,now);
 }
 return {
  in:distIn,out:sum,apply,
  /** By the Web Audio spec the gate keeps running, connected or not, until it says that it has ended. */
  dispose(){gate?.port?.postMessage('end')},
  nodes:{distIn,distDry,distWet,drive,level,sum,shaper,pre,scoop,presence,tone}
 };
}

/** Phaser and flanger, one unit: dry beside a swept filter or delay per channel, with feedback. */
function createPhaserStage(context){
 const now0=context.currentTime||0;
 const modIn=stereoGain(context);
 const modDry=stereoGain(context);
 const modWet=stereoGain(context);
 const post=stereoGain(context);
 const splitter=context.createChannelSplitter(2);
 const merger=context.createChannelMerger(2);
 const lfo=context.createOscillator();
 lfo.type='sine';
 const rightSign=monoGain(context);
 const phaseDepthL=monoGain(context);
 const phaseDepthR=monoGain(context);
 const flangeDepthL=monoGain(context);
 const flangeDepthR=monoGain(context);
 lfo.connect(phaseDepthL);
 lfo.connect(flangeDepthL);
 lfo.connect(rightSign);
 rightSign.connect(phaseDepthR);
 rightSign.connect(flangeDepthR);
 lfo.start(now0);
 function scream(){
  const clip=monoNode(context.createWaveShaper());
  clip.curve=sweepScreamCurve();
  clip.oversample='none';
  return clip;
 }
 // Positive feedback holds a DC latch after the input stops. Metal distortion
 // feeds that latch a positive offset, and the master then sits above full scale.
 function dcBlock(){
  const filter=monoNode(context.createBiquadFilter());
  filter.type='highpass';
  filter.frequency.setValueAtTime(20,now0);
  filter.Q.setValueAtTime(0.707,now0);
  return filter;
 }
 function allpass(){
  const filter=monoNode(context.createBiquadFilter());
  filter.type='allpass';
  filter.Q.setValueAtTime(0.5,now0);
  filter.frequency.setValueAtTime(SWEEP_PHASER_CENTER,now0);
  return filter;
 }
 function sweepChannel(outputIndex,phaseDepth,flangeDepth){
  const phaserSend=monoGain(context);
  const phaserSum=monoGain(context);
  const phaserFb=monoGain(context);
  const phaserFollow=monoGain(context);
  phaserFollow.gain.setValueAtTime(0,now0);
  const phaserClip=scream();
  const phaserDc=dcBlock();
  const stages=[];
  let stage=phaserSum;
  for(let i=0;i<4;i++){
   const filter=allpass();
   phaseDepth.connect(filter.frequency);
   stage.connect(filter);
   stage=filter;
   stages.push(filter);
  }
  stage.connect(merger,0,outputIndex);
  stage.connect(phaserFb);
  phaserFb.connect(phaserFollow);
  phaserFollow.connect(phaserClip);
  phaserClip.connect(phaserDc);
  phaserDc.connect(phaserSum);
  const flangerSend=monoGain(context);
  const flangerSum=monoGain(context);
  const flangerFb=monoGain(context);
  const flangerFollow=monoGain(context);
  flangerFollow.gain.setValueAtTime(0,now0);
  const flangerClip=scream();
  const flangerDc=dcBlock();
  const delay=monoNode(context.createDelay(0.02));
  delay.delayTime.setValueAtTime(SWEEP_FLANGER_BASE,now0);
  flangeDepth.connect(delay.delayTime);
  flangerSum.connect(delay);
  delay.connect(merger,0,outputIndex);
  delay.connect(flangerFb);
  flangerFb.connect(flangerFollow);
  flangerFollow.connect(flangerClip);
  flangerClip.connect(flangerDc);
  flangerDc.connect(flangerSum);
  splitter.connect(phaserSend,outputIndex);
  splitter.connect(flangerSend,outputIndex);
  phaserSend.connect(phaserSum);
  flangerSend.connect(flangerSum);
  return {phaserSend,phaserFb,phaserFollow,phaserDc,stages,flangerSend,flangerFb,flangerFollow,flangerDc,delay};
 }
 const left=sweepChannel(0,phaseDepthL,flangeDepthL);
 const right=sweepChannel(1,phaseDepthR,flangeDepthR);
 modIn.connect(modDry);
 // The scream follows the dry sound. When the notes stop, this envelope closes
 // the loop so the feedback cannot keep singing on its own.
 const envTap=monoGain(context);
 const envRect=monoNode(context.createWaveShaper());
 const envShape=new Float32Array(257);
 for(let i=0;i<envShape.length;i++){
  const x=(i/(envShape.length-1))*2-1;
  envShape[i]=Math.abs(x);
 }
 envRect.curve=envShape;
 envRect.oversample='none';
 const envDrive=monoGain(context);
 envDrive.gain.setValueAtTime(8,now0);
 const envOpen=monoNode(context.createWaveShaper());
 envOpen.curve=envShape;
 envOpen.oversample='none';
 const envSmooth=monoNode(context.createBiquadFilter());
 envSmooth.type='lowpass';
 envSmooth.frequency.setValueAtTime(4,now0);
 envSmooth.Q.setValueAtTime(0.5,now0);
 envTap.connect(envRect);
 envRect.connect(envDrive);
 envDrive.connect(envOpen);
 envOpen.connect(envSmooth);
 envSmooth.connect(left.phaserFollow.gain);
 envSmooth.connect(right.phaserFollow.gain);
 envSmooth.connect(left.flangerFollow.gain);
 envSmooth.connect(right.flangerFollow.gain);
 modDry.connect(post);
 merger.connect(modWet);
 modWet.connect(post);
 const feedSweepAudio=linkOutput(modIn,splitter),feedSweepEnvelope=linkOutput(modIn,envTap);
 function apply(settings){
  const swept=phaserAudioParams(settings);
  const now=context.currentTime||0;
  const sweepNext=settings.enabled===true;
  feedSweepAudio(sweepNext);feedSweepEnvelope(sweepNext);
  modDry.gain.setValueAtTime(swept.dry,now);
  modWet.gain.setValueAtTime(swept.wet,now);
  left.phaserSend.gain.setValueAtTime(swept.phaser,now);
  right.phaserSend.gain.setValueAtTime(swept.phaser,now);
  left.flangerSend.gain.setValueAtTime(swept.flanger,now);
  right.flangerSend.gain.setValueAtTime(swept.flanger,now);
  left.phaserFb.gain.setValueAtTime(swept.phaser?swept.feedback:0,now);
  right.phaserFb.gain.setValueAtTime(swept.phaser?swept.feedback:0,now);
  left.flangerFb.gain.setValueAtTime(swept.flanger?swept.feedback:0,now);
  right.flangerFb.gain.setValueAtTime(swept.flanger?swept.feedback:0,now);
  lfo.frequency.setValueAtTime(swept.rate,now);
  phaseDepthL.gain.setValueAtTime(swept.phaseDepth,now);
  phaseDepthR.gain.setValueAtTime(swept.phaseDepth,now);
  flangeDepthL.gain.setValueAtTime(swept.flangeDepth,now);
  flangeDepthR.gain.setValueAtTime(swept.flangeDepth,now);
  rightSign.gain.setValueAtTime(swept.rightSign,now);
 }
 return {
  in:modIn,out:post,apply,
  /** The LFO runs from the start, connected or not, until it is stopped here. */
  dispose(){lfo.stop()},
  nodes:{
   modIn,modDry,modWet,post,lfo,rightSign,phaseDepthL,flangeDepthL,
   phaserSendL:left.phaserSend,phaserFbL:left.phaserFb,phaserFollowL:left.phaserFollow,phaserDcL:left.phaserDc,phaserStagesL:left.stages,
   flangerSendL:left.flangerSend,flangerFbL:left.flangerFb,flangerDcL:left.flangerDc,flangerL:left.delay
  }
 };
}

/** Delay: dry beside an echo that feeds back through a low-pass. */
function createDelayStage(context){
 const now0=context.currentTime||0;
 const delayIn=stereoGain(context);
 const delayOut=stereoGain(context);
 const delayDry=stereoGain(context);
 const delayWet=stereoGain(context);
 const delaySend=stereoGain(context);
 const feedback=stereoGain(context);
 const echo=stereoProcessor(context.createDelay(4));
 const delayTone=stereoProcessor(context.createBiquadFilter());
 delayTone.type='lowpass';
 delayTone.frequency.setValueAtTime(4000,now0);
 delayTone.Q.setValueAtTime(0.7,now0);
 delayIn.connect(delayDry);
 delaySend.connect(echo);
 echo.connect(delayWet);
 echo.connect(delayTone);
 delayTone.connect(feedback);
 feedback.connect(echo);
 delayDry.connect(delayOut);
 delayWet.connect(delayOut);
 const feedDelay=linkOutput(delayIn,delaySend);
 function apply(settings,bpm){
  const echoed=delayAudioParams(settings,bpm);
  const now=context.currentTime||0;
  feedDelay(settings.enabled===true);
  delayDry.gain.setValueAtTime(echoed.dry,now);
  delayWet.gain.setValueAtTime(echoed.wet,now);
  delaySend.gain.setValueAtTime(echoed.send,now);
  feedback.gain.setValueAtTime(echoed.feedback,now);
  echo.delayTime.setValueAtTime(echoed.time,now);
 }
 return {in:delayIn,out:delayOut,apply,nodes:{delayIn,delayOut,delayDry,delayWet,delaySend,feedback,echo}};
}

/** The chain's DC blocker. Not an effect: it has no settings, only setDcBlock(). */
function createDcStage(context){
 const now0=context.currentTime||0;
 // Last stop for offset from the clipper. 20 Hz leaves kicks alone and lets a latch drain.
 // A preference can switch it off (setDcBlock): then the chain ends with a plain wire.
 const chainSum=stereoGain(context);
 const chainLowCut=stereoProcessor(context.createBiquadFilter());
 chainLowCut.type='highpass';
 chainLowCut.frequency.setValueAtTime(20,now0);
 chainLowCut.Q.setValueAtTime(0.707,now0);
 const dcOn=stereoGain(context);
 const dcOff=stereoGain(context);
 dcOff.gain.setValueAtTime(0,now0);
 const chainOut=stereoGain(context);
 chainSum.connect(chainLowCut);
 chainLowCut.connect(dcOn);
 dcOn.connect(chainOut);
 chainSum.connect(dcOff);
 dcOff.connect(chainOut);
 return {
  in:chainSum,out:chainOut,nodes:{chainSum,chainOut,dcBlock:chainLowCut,dcOn,dcOff},
  /** DC blocker (20 Hz low cut) at the end of the chain: on by default, a preference. */
  setDcBlock(enabled){
   const now=context.currentTime||0;
   dcOn.gain.setValueAtTime(enabled===false?0:1,now);
   dcOff.gain.setValueAtTime(enabled===false?1:0,now);
  }
 };
}

/**
 * When a dynamics stage is switched on its compressor starts from silence and passes nothing for its
 * look-ahead, so the dry wire stays open that long; switching off is immediate.
 */
const dynamicsSwitchTime=(now,wasOn,on)=>on&&!wasOn?now+DYNAMICS_LOOKAHEAD_SECONDS:now;

/**
 * Compressor. Like the limiter it is fed only while enabled: a DynamicsCompressor costs processor
 * time whenever it has input, also behind a silent wet gain. Off, it is a plain wire.
 */
function createCompressorStage(context){
 const compIn=stereoGain(context);
 const dry=stereoGain(context);
 const wet=stereoGain(context);
 const makeup=stereoGain(context);
 const compressor=stereoProcessor(context.createDynamicsCompressor());
 const limitIn=stereoGain(context);
 compIn.connect(dry);
 compressor.connect(makeup);
 makeup.connect(wet);
 dry.connect(limitIn);
 wet.connect(limitIn);
 const feedCompressor=linkOutput(compIn,compressor);
 let compressorOn=false;
 function apply(settings){
  const params=compressorAudioParams(settings);
  const now=context.currentTime||0;
  const compressorNext=params.wet>0;
  if(compressorNext)feedCompressor(true);
  const compressorAt=dynamicsSwitchTime(now,compressorOn,compressorNext);
  setGainAt(dry.gain,params.dry,compressorAt,now);
  setGainAt(wet.gain,params.wet,compressorAt,now);
  if(!compressorNext)feedCompressor(false);
  compressorOn=compressorNext;
  compressor.threshold.setValueAtTime(params.threshold,now);
  compressor.ratio.setValueAtTime(params.ratio,now);
  compressor.knee.setValueAtTime(params.knee,now);
  compressor.attack.setValueAtTime(params.attack,now);
  compressor.release.setValueAtTime(params.release,now);
  makeup.gain.setValueAtTime(params.makeup,now);
 }
 return {
  in:compIn,out:limitIn,apply,nodes:{compIn,dry,wet,makeup,compressor,limitIn},
  /** Gain reduction in dB (≤ 0), read at UI rate. */
  reduction:()=>compressorOn?Number(compressor.reduction)||0:0
 };
}

/** Limiter: input gain → fast compressor → hard clip at the ceiling. Off, it is a plain wire. */
function createLimiterStage(context){
 const limitFeed=stereoGain(context);
 const limitDry=stereoGain(context);
 const limitGain=stereoGain(context);
 const limiter=stereoProcessor(context.createDynamicsCompressor());
 const limitClip=context.createWaveShaper();
 limitClip.oversample='none';
 const limitWet=stereoGain(context);
 const limitOut=stereoGain(context);
 limitFeed.connect(limitDry);
 limitGain.connect(limiter);
 limiter.connect(limitClip);
 limitClip.connect(limitWet);
 limitDry.connect(limitOut);
 limitWet.connect(limitOut);
 const feedLimiter=linkOutput(limitFeed,limitGain);
 let limiterOn=false,lastCeiling=null;
 function apply(settings){
  const limit=limiterAudioParams(settings);
  const now=context.currentTime||0;
  const limiterNext=limit.wet>0;
  if(limiterNext)feedLimiter(true);
  const limiterAt=dynamicsSwitchTime(now,limiterOn,limiterNext);
  setGainAt(limitDry.gain,limit.dry,limiterAt,now);
  setGainAt(limitWet.gain,limit.wet,limiterAt,now);
  if(!limiterNext)feedLimiter(false);
  limiterOn=limiterNext;
  limitGain.gain.setValueAtTime(limit.inputGain,now);
  limiter.threshold.setValueAtTime(limit.threshold,now);
  limiter.ratio.setValueAtTime(limit.ratio,now);
  limiter.knee.setValueAtTime(limit.knee,now);
  limiter.attack.setValueAtTime(limit.attack,now);
  limiter.release.setValueAtTime(limit.release,now);
  if(limit.ceiling!==lastCeiling){
   lastCeiling=limit.ceiling;
   limitClip.curve=limiterCeilingCurve(limit.ceiling);
  }
 }
 return {
  in:limitFeed,out:limitOut,apply,nodes:{limitFeed,limitDry,limitGain,limiter,limitClip,limitWet,limitOut},
  /** Gain reduction in dB (≤ 0), read at UI rate. */
  reduction:()=>limiterOn?Number(limiter.reduction)||0:0
 };
}

/** The EQ in the shape of the other stages. */
function createEqEffectStage(context){
 const eq=createEqStage(context);
 return {in:eq.input,out:eq.output,nodes:eq,apply:eq.apply};
}

const STAGE_MAKERS=Object.freeze({
 distortion:createDistortionStage,phaser:createPhaserStage,delay:createDelayStage,
 eq:createEqEffectStage,compressor:createCompressorStage,limiter:createLimiterStage
});

/**
 * The master stage: a compressor and a limiter on the sum of the Synth and Drums chains.
 * `apply({compressor, limiter})`; `setSkipped(true)` makes it a plain wire at gain 1 (split outputs).
 */
export function createMasterStage(context){
 const compressor=createCompressorStage(context),limiter=createLimiterStage(context);
 const off=validateMasterFx(null);
 let last=off,skipped=false;
 let gain=1;
 compressor.out.connect(limiter.in);
 const run=()=>{
  const fx=skipped?off:last;
  compressor.apply(fx.compressor);
  limiter.apply(fx.limiter);
  limiter.out.gain.setValueAtTime(skipped?1:gain,context.currentTime||0);
 };
 run();
 return {
  input:compressor.in,output:limiter.out,compressor:compressor.nodes.compressor,limiter:limiter.nodes.limiter,
  limitIn:compressor.out,
  apply(stage){
   const fx=validateMasterFx({compressor:stage?.compressor,limiter:stage?.limiter});
   last={compressor:fx.compressor,limiter:fx.limiter};
   run();
  },
  setSkipped(next){skipped=next===true;run()},
  /** Output gain (level and mute); 1 while skipped. */
  setGain(next){gain=next;run()},
  reduction:()=>({compressor:compressor.reduction(),limiter:limiter.reduction()})
 };
}

/**
 * Gains for the input routing: which signal enters the chain and which goes dry to the output.
 * `only` ('keys' or 'drums', split outputs) limits the bus to that stem: the mix and the other
 * stem are silent here, because a second bus carries them.
 */
export function fxInputRouting(input,stemsAvailable,only=null){
 const keys=input?.keys!==false,drums=input?.drums!==false;
 const route={mixChain:0,mixDry:0,keysChain:0,keysDry:0,drumsChain:0,drumsDry:0,chain:keys||drums};
 if(only==='keys'||only==='drums'){
  const on=only==='keys'?keys:drums;
  route[only+'Chain']=on?1:0;route[only+'Dry']=on?0:1;route.chain=on;
  return route;
 }
 if(!keys&&!drums)route.mixDry=1;
 else if(keys&&drums||!stemsAvailable)route.mixChain=1;
 else{
  route.keysChain=keys?1:0;route.keysDry=keys?0:1;
  route.drumsChain=drums?1:0;route.drumsDry=drums?0:1;
 }
 return route;
}

/**
 * One insert chain and the compressor. Input routing (`fx.input`):
 * - Keys and Drums on: the mixed SID output runs through the chain.
 * - One on (needs the keys and drums stems): that stem runs through the chain,
 *   the other goes straight to the output. Without stems the mix runs through.
 * - Both off (Bypass): the mixed output goes straight to the output, bit for bit.
 * The caller connects `output` to the speakers and the stem inputs when they exist.
 */
export function createMasterFxBus(context,source,{createGate=null}={}){
 const chainIn=stereoGain(context);
 const mixChain=stereoGain(context);
 const mixDry=stereoGain(context);
 const keysInput=stereoGain(context);
 const drumsInput=stereoGain(context);
 const keysChain=stereoGain(context);
 const keysDry=stereoGain(context);
 const drumsChain=stereoGain(context);
 const drumsDry=stereoGain(context);
 const output=stereoGain(context);
 // The stages in use, by their names in the order, plus the DC blocker ('dc'), which follows the last
 // distortion, phaser or delay. A second copy is made when an order first has it.
 const stages={dc:createDcStage(context)};
 const stageOf=name=>stages[name]??=STAGE_MAKERS[fxEffectOf(name)](context,createGate);
 FX_EFFECTS.forEach(stageOf);
 // The end of the chain: the last effect feeds it only while the chain is in use, so an unused
 // chain does not run. Its gain dips while the effects are rewired.
 const end=stereoGain(context);
 let order=validateFxOrder(null),wires=[],endWire=null,joined=false,rewireTimer=null;
 /**
  * Drops the stages that have left the chain, once their wires are gone. A delay that is not connected
  * stands still with its echoes in it; a new one does not play them when the effect comes back.
  */
 function dropUnused(){
  for(const name of Object.keys(stages)){
   if(name==='dc'||order.includes(name))continue;
   stages[name].dispose?.();
   delete stages[name];
  }
 }
 function wire(){
  for(const [from,to] of wires)from.disconnect(to);
  if(endWire&&joined)endWire.disconnect(end);
  dropUnused();
  const path=fxSignalPath(order).map(name=>name==='dc'?stages.dc:stageOf(name));
  wires=[[chainIn,path[0].in]];
  for(let i=1;i<path.length;i++)wires.push([path[i-1].out,path[i].in]);
  for(const [from,to] of wires)from.connect(to);
  endWire=path.at(-1).out;
  if(joined)endWire.connect(end);
 }
 function joinChain(next){
  if(next===joined)return;
  joined=next;
  if(next)endWire.connect(end);
  else endWire.disconnect(end);
 }
 /** Rewires at once when nothing can be heard or timed (not in use, audio not running, tests); otherwise inside a short dip. */
 function setOrder(next){
  if(next.every((name,i)=>name===order[i]))return;
  order=[...next];
  const gain=end.gain,now=context.currentTime||0;
  const standsStill=context.state==='suspended'||context.state==='interrupted';
  if(!joined||standsStill||typeof gain.linearRampToValueAtTime!=='function'){wire();return}
  clearTimeout(rewireTimer);
  gain.cancelScheduledValues?.(now);
  gain.setValueAtTime(gain.value,now);
  gain.linearRampToValueAtTime(0,now+REWIRE_FADE_SECONDS);
  rewireTimer=setTimeout(()=>{
   wire();
   const at=context.currentTime||0;
   gain.cancelScheduledValues?.(at);
   gain.setValueAtTime(0,at);
   gain.linearRampToValueAtTime(1,at+REWIRE_FADE_SECONDS);
  },REWIRE_FADE_SECONDS*1000+4);
 }
 // No source: a chain fed by a stem input alone (the Drums chain).
 if(source){source.connect(mixChain);source.connect(mixDry)}
 keysInput.connect(keysChain);
 keysInput.connect(keysDry);
 drumsInput.connect(drumsChain);
 drumsInput.connect(drumsDry);
 for(const gate of [mixChain,keysChain,drumsChain])gate.connect(chainIn);
 // Dry (bypassed) sound gets the same 20 Hz low cut, so the SID chips' own DC can't reach the
 // output or a recording. The same preference switches it (setDcBlock).
 const dryIn=stereoGain(context);
 const dryLowCut=stereoProcessor(context.createBiquadFilter());
 dryLowCut.type='highpass';
 dryLowCut.frequency.setValueAtTime(20,0);
 dryLowCut.Q.setValueAtTime(0.707,0);
 const dryDcOn=stereoGain(context);
 const dryDcOff=stereoGain(context);
 dryDcOn.gain.setValueAtTime(1,0);
 dryDcOff.gain.setValueAtTime(0,0);
 for(const gate of [mixDry,keysDry,drumsDry])gate.connect(dryIn);
 dryIn.connect(dryLowCut);
 dryLowCut.connect(dryDcOn);
 // Everything the chain sends out passes the align delay first (Align chains: the chain with
 // less effect delay waits for the other). 0 unless setAlignDelay says otherwise.
 const toOutput=stereoGain(context);
 const align=typeof context.createDelay==='function'?stereoProcessor(context.createDelay(ALIGN_MAX_SECONDS)):null;
 if(align){toOutput.connect(align);align.connect(output)}else toOutput.connect(output);
 dryDcOn.connect(toOutput);
 dryIn.connect(dryDcOff);
 dryDcOff.connect(toOutput);
 wire();
 end.connect(toOutput);
 let stemsAvailable=false;
 let only=null;
 let lastSettings=null;
 let lastBpm;
 function apply(settings,bpm){
  lastSettings=settings;
  lastBpm=bpm;
  const fx=validateMasterFx(settings);
  const now=context.currentTime||0;
  const route=fxInputRouting(fx.input,stemsAvailable,only);
  setOrder(validateFxOrder(settings?.order));
  // Only what is in the chain: an effect that is leaving stays as it is until the dip is silent.
  for(const name of order)stageOf(name).apply(validateFxEffect(fxEffectOf(name),settings?.[name]),bpm);
  joinChain(route.chain);
  mixChain.gain.setValueAtTime(route.mixChain,now);
  mixDry.gain.setValueAtTime(route.mixDry,now);
  keysChain.gain.setValueAtTime(route.keysChain,now);
  keysDry.gain.setValueAtTime(route.keysDry,now);
  drumsChain.gain.setValueAtTime(route.drumsChain,now);
  drumsDry.gain.setValueAtTime(route.drumsDry,now);
 }
 function setStemsAvailable(available){
  const next=available===true;
  if(next===stemsAvailable)return;
  stemsAvailable=next;
  apply(lastSettings,lastBpm);
 }
 /** Split outputs: carry only the keys or only the drums stem (null: the normal routing). */
 function setOnly(stem){
  const next=stem==='keys'||stem==='drums'?stem:null;
  if(next===only)return;
  only=next;
  apply(lastSettings,lastBpm);
 }
 apply(null);
 /** Align chains: extra delay for this chain, in seconds, glided so it does not click. */
 function setAlignDelay(seconds){
  if(!align)return;
  const next=Math.max(0,Math.min(ALIGN_MAX_SECONDS,Number(seconds)||0)),time=align.delayTime,now=context.currentTime||0;
  if(typeof time.setTargetAtTime==='function')time.setTargetAtTime(next,now,ALIGN_GLIDE_SECONDS);
  else time.setValueAtTime(next,now);
 }
 /** Listen on one EQ of the chain ('eq' or 'eq2'); it ends on the other. */
 function setEqListen(band,name='eq'){
  for(const eq of ['eq','eq2'])stages[eq]?.nodes.listen(eq===name?band:null);
 }
 /** Gain reduction of one dynamics effect; 0 for one that is not in the chain. */
 const reductionOf=name=>order.includes(name)?stages[name].reduction():0;
 const bus={
  output,end,toOutput,align,setAlignDelay,order:()=>[...order],apply,setEqListen,
  /** The nodes of an effect in the chain, by its name in the order; undefined for one that is not. */
  nodesOf:name=>stages[name]?.nodes,
  get eq(){return stages.eq?.nodes},
  setStemsAvailable,setOnly,keysInput,drumsInput,chainIn,mixChain,mixDry,keysChain,keysDry,drumsChain,drumsDry,
  bypassed:()=>fxBypassed(validateMasterFx(lastSettings)),
  ...stages.dc.nodes,
  setDcBlock:enabled=>{
   stages.dc.setDcBlock(enabled);
   const now=context.currentTime||0;
   dryDcOn.gain.setValueAtTime(enabled===false?0:1,now);
   dryDcOff.gain.setValueAtTime(enabled===false?1:0,now);
  },dryIn,dryLowCut,dryDcOn,dryDcOff,
  reduction:()=>({compressor:reductionOf('compressor'),limiter:reductionOf('limiter'),compressor2:reductionOf('compressor2'),limiter2:reductionOf('limiter2')})
 };
 // The first copies' nodes by name (bus.delayIn). Looked up on each read: a stage can be replaced by a new one.
 for(const effect of FX_EFFECTS){
  if(effect==='eq')continue;
  for(const key of Object.keys(stages[effect].nodes))Object.defineProperty(bus,key,{enumerable:true,get:()=>stages[effect]?.nodes[key]});
 }
 return bus;
}
