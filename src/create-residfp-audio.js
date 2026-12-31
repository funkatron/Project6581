import {SID_CHIP_COUNT} from './sid-engines.js?v=__BUILD_ID__';
import {closeSidContext} from './sid-audio-lifecycle.js?v=__BUILD_ID__';
import {loadSidWasm} from './sid-wasm-cache.js?v=__BUILD_ID__';
import {createSidWriteBatcher} from './sid-write-batcher.js?v=__BUILD_ID__';
import {createEqProbe,createMasterFxBus,createMasterStage} from './master-fx-bus.js?v=__BUILD_ID__';
import {defaultDrumsFxChain,fxAlignDelaysMs,fxInputGains,fxOutputGains,migrateMasterFx,validateDrumsFxChain,validateFxChain,validateFxMutes,validateMasterStage} from './fx-chains.js?v=__BUILD_ID__';
import {FX_METER_TAPS,fxLevelsEvent} from './fx-levels.js?v=__BUILD_ID__';
import {RECORD_LIMIT_SECONDS,WAV_CHANNELS} from './recording-limit.js?v=__BUILD_ID__';
import {createOutputLayout} from './output-layout.js?v=__BUILD_ID__';
import {OUTPUT_GUARD_RANGE,OUTPUT_TRIM_DB,outputGuardCurve} from './master-fx.js?v=__BUILD_ID__';
/** How long a patch load keeps the Synth chain's input muted, and the time constant it mutes with. */
const PATCH_TRIM_HOLD_SECONDS=0.15;
const PATCH_TRIM_MUTE_SECONDS=0.001;

// Preload on page load; unlock audio separately during a trusted user gesture.
// onProgress(message,stage,part): `stage` and the finished `part` of it (0 to 1) are for the
// loading sheet; the message is null when only the part changed.
export async function createReSidFpAudio({model=6581,onStatus=()=>{},onContext=()=>{},onProgress=()=>{},eventLog=null,contextId=null,context=new AudioContext({latencyHint:'interactive'}),threadedRender=false,threadLeadBlocks=null,threadWorkers=3,forceModel=null}={}){
  // Prefs: run every chip as this model (8580) without changing requested models.
  forceModel=forceModel===8580?8580:null;
  let renderWorkers=[],closeRing=null;
  let node=null,batcher=null,closed=false,bus=null,drumsBus=null,master=null,stemsLive=false,busOut=null,tap=null,wavUsesTap=false,meter=null,outputStage=null,layout=null,recordRaw=null,recordGuarded=null;
  // Output guard, between the master bus and everything that takes its output (speakers,
  // recordings): a soft knee from −1 dBFS up, so a peak over full scale is rounded off, not
  // cut flat (a full-velocity kick peaks about 1.5× full scale for 2 ms). Below the knee the
  // signal passes unchanged. It has no delay. The pre-gain maps ±OUTPUT_GUARD_RANGE onto the
  // shaper's ±1 input and adds the fixed OUTPUT_TRIM_DB.
  const outputGuard=output=>{
    if(typeof context.createWaveShaper!=='function'||typeof context.createGain!=='function')return output;
    const pre=context.createGain(),shaper=context.createWaveShaper();
    pre.gain.value=10**(OUTPUT_TRIM_DB/20)/OUTPUT_GUARD_RANGE;
    shaper.curve=outputGuardCurve();
    shaper.oversample='none';
    output.connect(pre);pre.connect(shaper);
    return shaper;
  };
  // The last node before the destination: a plain gain that split outputs re-route
  // (output-layout.js). There is no limiter here; the output guard keeps peaks under full scale.
  const createOutputStage=()=>context.createGain();
  const lastStage=()=>{
    if(typeof context.createGain!=='function')return context.destination;
    outputStage=createOutputStage();
    return outputStage;
  };
  const chainSettings=chain=>({...validateFxChain(chain),input:{keys:true,drums:true}});
  let lastChains=null,fxMutes=null;
  // Chain level, mute and solo: the gain of each chain's output node and of the master stage.
  const applyOutputGains=()=>{
    if(closed||!bus)return;
    const gains=fxOutputGains(lastChains,fxMutes),now=context.currentTime||0;
    bus.output.gain.setTargetAtTime(gains.synth,now,0.005);
    drumsBus.output.gain.setTargetAtTime(gains.drums,now,0.005);
    master.setGain(gains.master);
  };
  // Input trim: the gain of the stem going into each chain, so the effects, bypass, master
  // stage, recordings and split outputs all hear it. Without stems it has nothing to act on.
  let synthHeldUntil=0;
  const applyInputGains=()=>{
    if(closed||!bus)return;
    const gains=fxInputGains(lastChains),now=context.currentTime||0;
    bus.keysInput.gain.setTargetAtTime(gains.synth,Math.max(now,synthHeldUntil),0.005);
    drumsBus.drumsInput.gain.setTargetAtTime(gains.drums,now,0.005);
  };
  // A patch load that changes the Synth trim: the last patch's voices ring on for a moment and the
  // chips pop as their settings change, and a higher trim would lift both. The stem
  // is muted from before the change until they have died away; applyInputGains brings it back.
  const holdSynthInput=()=>{
    if(closed||!bus)return;
    const gain=bus.keysInput.gain,now=context.currentTime||0;
    if(typeof gain.cancelScheduledValues!=='function')return;
    synthHeldUntil=now+PATCH_TRIM_HOLD_SECONDS;
    const from=gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(from,now);
    gain.setTargetAtTime(0,now,PATCH_TRIM_MUTE_SECONDS);
    applyInputGains();
  };
  // Align chains (a preference, off by default): the faster chain waits for the slower one.
  let alignChains=false;
  const applyAlign=()=>{
    if(closed||!bus||!lastChains)return;
    const ms=fxAlignDelaysMs(lastChains.synth,lastChains.drums,alignChains);
    bus.setAlignDelay?.(ms.synth/1000);
    drumsBus.setAlignDelay?.(ms.drums/1000);
  };
  const applyChains=(chains,bpm)=>{
    if(closed||!bus)return;
    const synth=validateFxChain(chains?.synth),drums=validateDrumsFxChain(chains?.drums),stage=validateMasterStage(chains?.master);
    lastChains={synth,drums,master:stage};
    bus.apply(chainSettings(synth),bpm);
    drumsBus.apply(chainSettings(drums),bpm);
    master.apply(stage);
    applyOutputGains();
    applyInputGains();
    applyAlign();
  };
  // With stems the Synth chain takes the keys alone and the Drums chain gets its input.
  const setStems=available=>{
    if(!bus||available===stemsLive)return;
    stemsLive=available;
    bus.setStemsAvailable(available);
    bus.setOnly(available?'keys':null);
    if(available)node.connect(drumsBus.drumsInput,2);
    else{try{node.disconnect(drumsBus.drumsInput,2)}catch{}}
  };
  const dispose=()=>{
    if(closed)return;
    closed=true;
    batcher?.close();
    try{layout?.dispose()}catch{}
    try{tap?.disconnect()}catch{}
    if(meter){meter.port.onmessage=null;try{meter.port.close()}catch{}}
    try{bus?.output?.disconnect()}catch{}
    try{drumsBus?.output?.disconnect()}catch{}
    try{master?.output?.disconnect()}catch{}
    try{recordRaw?.disconnect()}catch{}
    try{recordGuarded?.disconnect()}catch{}
    try{outputStage?.disconnect()}catch{}
    closeRing?.();closeRing=null;
    for(const worker of renderWorkers){worker.onmessage=null;worker.terminate()}
    renderWorkers=[];
    if(node){node.port.onmessage=null;node.onprocessorerror=null;node.port.close();node.disconnect();eventLog?.add('sid-worklet-disconnected',{contextId,model})}
  };
  try {
    onContext(context);
    // Do not resume here. A resume started outside a user gesture can stay
    // pending on iPad and swallow later presses that wait on that promise.
    const version='__BUILD_ID__';
    const deadline=async(promise,label,seconds=15)=>{
      let timer;
      try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' timed out after '+seconds+' seconds')),seconds*1000)})])}
      finally{clearTimeout(timer)}
    };
    onProgress('Loading SID audio worklet…');
    await deadline(context.audioWorklet.addModule('./src/residfp-worklet.js?v='+version),'Audio worklet loading');
    // Optional: pure sequencing modules for worklet sequencing. A failure here is
    // reported in diagnostics and never blocks the SID engine.
    let sequencerLoadError=null;
    try{
      await deadline(context.audioWorklet.addModule('./src/sequencer-worklet-modules.js?v='+version),'Sequencer module loading');
    }catch(error){
      sequencerLoadError=String(error?.message??error);
      eventLog?.add('sequencer-modules-failed',{contextId,error:sequencerLoadError});
    }
    let tapLoadError=null;
    try{
      await deadline(context.audioWorklet.addModule('./src/fx-tap-worklet.js?v='+version),'FX tap loading',5);
    }catch(error){
      tapLoadError=String(error?.message??error);
      eventLog?.add('fx-tap-failed',{contextId,error:tapLoadError});
    }
    let meterLoadError=null;
    try{
      await deadline(context.audioWorklet.addModule('./src/fx-meter-worklet.js?v='+version),'FX meter loading',5);
    }catch(error){
      meterLoadError=String(error?.message??error);
      eventLog?.add('fx-meter-failed',{contextId,error:meterLoadError});
    }
    let gateLoaded=false;
    try{
      await deadline(context.audioWorklet.addModule('./src/fx-gate-worklet.js?v='+version),'FX gate loading',5);
      gateLoaded=true;
    }catch(error){
      eventLog?.add('fx-gate-failed',{contextId,error:String(error?.message??error)});
    }
    const createGate=gateLoaded?()=>new AudioWorkletNode(context,'fx-gate-processor',{outputChannelCount:[2],channelCount:2,channelCountMode:'explicit'}):null;
    // Opt-in threaded render (diagnostics, session-only): required when requested.
    if(threadedRender)await deadline(context.audioWorklet.addModule('./src/sid-thread-mix.js?v='+version),'Threaded render module loading');
    // Shared memory needs a cross-origin isolated page (app.project6581.com).
    // Elsewhere the workers and the worklet send messages.
    const sharedRender=threadedRender&&globalThis.crossOriginIsolated===true;
    if(sharedRender)await deadline(context.audioWorklet.addModule('./src/sid-shared-ring.js?v='+version),'Shared memory module loading');
    onProgress('Preparing SID engine…');
    const bytes=await deadline(loadSidWasm('./dist/residfp.wasm?v='+version),'SID engine preparation');
    if(closed)throw Error('SID engine closed before initialization');
    onProgress('Initializing SID audio processor…');
    const threadMix=threadedRender?await import('./sid-thread-mix.js?v=__BUILD_ID__'):null;
    const threadRanges=threadMix?threadMix.THREAD_LAYOUTS[threadWorkers]??threadMix.DEFAULT_THREAD_RANGES:null;
    let ring=null;
    if(sharedRender){
      const {createSharedRing,ringForWorklet}=await import('./sid-shared-ring.js?v=__BUILD_ID__');
      ring=createSharedRing(threadRanges);
      closeRing=ringForWorklet(ring).close;
    }
    if(closed)throw Error('SID engine closed before initialization');
    // The ring goes in processorOptions, not in a message: see sid-shared-ring.js.
    node=new AudioWorkletNode(context,'residfp-processor',{numberOfOutputs:3,outputChannelCount:[2,2,2],...(ring?{processorOptions:{ring}}:{})});
    if(typeof createMasterFxBus==='function'){
      // Two chains (agents/fx-chains-plan.md): the Synth chain on the keys stem, the Drums chain
      // on the drums stem, then the master stage on their sum. Until the SID engine reports
      // stems, the Synth chain carries the mix and the Drums chain has no input.
      bus=createMasterFxBus(context,node,{createGate});
      drumsBus=createMasterFxBus(context,null,{createGate});
      drumsBus.setStemsAvailable(true);drumsBus.setOnly('drums');
      master=createMasterStage(context);
      bus.output.connect(master.input);
      drumsBus.output.connect(master.input);
      busOut=outputGuard(master.output);
      node.connect(bus.keysInput,1);
      {const out=lastStage();busOut.connect(out);if(out!==context.destination)out.connect(context.destination)}
      // What recordings capture: the master stage output (M4A) and the guarded output (WAV). Side
      // branches, so the audible path is unchanged; with split outputs the Drums chain joins them.
      recordRaw=context.createGain();recordGuarded=context.createGain();
      for(const gain of [recordRaw,recordGuarded]){gain.channelCount=2;gain.channelCountMode='explicit'}
      master.output.connect(recordRaw);busOut.connect(recordGuarded);
      // Split outputs (synth 1–2, drums 3–4): off until asked for; see output-layout.js.
      if(outputStage&&typeof context.createChannelMerger==='function'){
        layout=createOutputLayout({context,drumsBus,master,outputStage,guard:outputGuard,createOutputStage,recordRaw,recordGuarded});
      }
    }else{
      const out=lastStage();outputGuard(node).connect(out);if(out!==context.destination)out.connect(context.destination);
    }
    // FX meters (E7): peaks at UI rate, plus compressor and limiter reduction.
    if(bus&&!meterLoadError){
      try{
        // Only what a meter shows is measured: this runs on the audio thread, for every block.
        const points={output:master.output,drumsInput:drumsBus.drumsInput},taps=FX_METER_TAPS.map(name=>points[name]);
        meter=new AudioWorkletNode(context,'fx-meter-processor',{numberOfInputs:taps.length,numberOfOutputs:0,channelCount:2});
        taps.forEach((tapPoint,index)=>tapPoint.connect(meter,0,index));
        meter.port.onmessage=({data})=>{
          if(closed||data?.type!=='fx-peaks')return;
          onStatus(fxLevelsEvent(data.peaks,layout?.state().active==='split',
            {synth:bus.reduction(),drums:drumsBus.reduction(),master:master.reduction()}));
        };
      }catch(error){
        meter=null;
        eventLog?.add('fx-meter-failed',{contextId,error:String(error?.message??error)});
      }
    }
    const ensureTap=()=>{
      if(tap||tapLoadError||!bus)return tap;
      try{
        tap=new AudioWorkletNode(context,'fx-tap-processor',{numberOfInputs:1,numberOfOutputs:0,channelCount:2});
      }catch(error){
        tapLoadError=String(error?.message??error);
        eventLog?.add('fx-tap-failed',{contextId,error:tapLoadError});
        return null;
      }
      tap.port.onmessage=({data})=>{
        if(closed)return;
        if(data?.type==='record-chunk'){capture?.(data.samples);return}
        if(data?.type==='record-stopped'){
          try{recordGuarded?.disconnect(tap)}catch{}
          wavUsesTap=false;
          capture=null;const done=stopResolve;stopResolve=null;stopReject=null;
          done?.();return;
        }
        if(data?.type==='record-limit')onStatus(data);
      };
      return tap;
    };
    eventLog?.add('sid-worklet-connected',{contextId,model});
    let capture=null,stopResolve=null,stopReject=null,modelReady=null,chipModelReady=null,forceReady=null;
    let chipModelQueue=Promise.resolve();
    let probeId=0,lastProbeAt=-Infinity,timingEnabled=false;
    const pendingProbes=new Map(),pendingEvents=new Map();
    let eventLogEnabled=false;
    let diagnosticChipCount=SID_CHIP_COUNT,diagnosticChipRequest=null,diagnosticChipId=0;
    node.onprocessorerror=()=>{if(!closed)onStatus({type:'error',message:'SID audio processor stopped unexpectedly'})};
    node.port.onmessage=({data})=>{
      if(closed)return;
      if(data?.type==='diagnostic-chip-count-result'){
        const pending=diagnosticChipRequest;
        if(!pending||pending.id!==data.id)return;
        diagnosticChipRequest=null;clearTimeout(pending.timer);
        if(data.count!==pending.count){pending.reject(new Error('Diagnostic chip limit unsupported or rejected'));return}
        diagnosticChipCount=data.count;pending.resolve(data.count);return;
      }
      if(data?.type==='note-rendered'){
        if(!eventLogEnabled)return;
        const receivedAt=performance.now();
        for(const eventId of data.eventIds??[]){
          const dispatchedAt=pendingEvents.get(eventId);
          if(dispatchedAt===undefined)continue;
          pendingEvents.delete(eventId);
          eventLog?.add('render-acknowledged',{eventId,contextId,dispatchToAckMs:receivedAt-dispatchedAt,
            audioFrame:data.audioFrame,frames:data.frames,sampleRate:data.sampleRate,contextState:context.state});
        }
        return;
      }
      if(data?.type==='init-progress'){onProgress(data.message,'chip');return;}
      if(data?.type==='fx-stems'){setStems(data.available===true);if(layout)onStatus({type:'output-layout',state:layout.setStems(data.available===true)});return;}
      if(data?.type==='sequencer-support'){
        const support={...data,loadError:sequencerLoadError};
        eventLog?.add('sequencer-support',{contextId,available:support.available,ok:support.selfTest?.ok===true,
          error:support.loadError??support.selfTest?.error??null});
        onStatus(support);
        return;
      }
      if(data?.type==='latency-probe-result'){
        const pending=pendingProbes.get(data.id);
        pendingProbes.delete(data.id);
        if(pending)onStatus({
          type:'latency-probe',
          source:pending.source,
          dispatchToWorkletRoundTripMs:performance.now()-pending.at
        });
        return;
      }
      if(data?.type==='sid-first-render'){
        eventLog?.add('sid-first-render',{contextId,model,audioFrame:data.audioFrame,frames:data.frames,sampleRate:data.sampleRate});
        return;
      }
      if(data?.type==='wav-first-frame'){
        eventLog?.add('wav-first-frame',{contextId,audioFrame:data.audioFrame,sampleRate:data.sampleRate});
        return;
      }
      if(data?.type==='record-chunk'){
        capture?.(data.samples);return;
      }
      if(data?.type==='record-stopped'){
        capture=null;const done=stopResolve;stopResolve=null;stopReject=null;
        done?.();return;
      }
      if(data?.type==='force-model-applied'){
        const pending=forceReady;forceReady=null;pending?.resolve(data.model??null);return;
      }
      if(data?.type==='model-ready'){
        const pending=modelReady;modelReady=null;
        pending?.resolve(data.model);
        return;
      }
      if(data?.type==='chip-model-ready'){
        const pending=chipModelReady;chipModelReady=null;
        pending?.resolve(data);
        return;
      }
      if(data?.type==='record-started')return;
      if(data?.type==='error'){
        if(modelReady){
          const pending=modelReady;modelReady=null;
          pending.reject(new Error(data.message||'SID model switch failed'));
          return;
        }
        if(chipModelReady){
          const pending=chipModelReady;chipModelReady=null;
          pending.reject(new Error(data.message||'SID chip model switch failed'));
          return;
        }
      }
      onStatus(data);
    };
    let threadInfo=null;
    if(threadedRender){
      onProgress('Starting SID render workers…','workers',0);
      const {DEFAULT_THREAD_LEAD_BLOCKS,THREAD_LEAD_CHOICES,threadLatencyMs}=threadMix;
      const ranges=threadRanges;
      const lead=THREAD_LEAD_CHOICES.includes(threadLeadBlocks)?threadLeadBlocks:DEFAULT_THREAD_LEAD_BLOCKS;
      let workersReady=0;
      const ports=await deadline(Promise.all(ranges.map(([first,count],index)=>new Promise((resolve,reject)=>{
        const worker=new Worker('./src/sid-render-worker.js?v='+version,{type:'module'});
        renderWorkers.push(worker);
        const channel=ring?null:new MessageChannel();
        worker.onerror=event=>reject(new Error('SID render worker failed: '+(event?.message??'unknown error')));
        worker.onmessage=({data})=>{
          if(data?.type==='ready'){
            // With messages, a later error comes through the worklet; with shared memory, from here.
            worker.onmessage=ring?({data:late})=>{
              if(!closed&&late?.type==='error')onStatus({type:'error',message:'Render worker: '+late.message});
            }:null;
            workersReady+=1;
            onProgress(null,'workers',workersReady/ranges.length);
            resolve(channel?.port2);
          }
          else if(data?.type==='error')reject(new Error('SID render worker: '+data.message));
        };
        const copy=bytes.slice(0);
        worker.postMessage({type:'init',bytes:copy,model:forceModel??model,sampleRate:context.sampleRate,first,count,
          ...(ring?{ring,index}:{port:channel.port1})},ring?[copy]:[copy,channel.port1]);
      }))),'SID render worker startup');
      if(closed)throw Error('SID engine closed before initialization');
      threadInfo={workers:ranges.length,leadBlocks:lead,latencyMs:threadLatencyMs(lead,context.sampleRate),transport:ring?'shared':'messages'};
      node.port.postMessage({type:'threaded-render',shared:Boolean(ring),ranges:ranges.map(range=>[...range]),lead,...(ring?{}:{ports})},ring?[]:ports);
      eventLog?.add('sid-threaded-render',{contextId,...threadInfo});
    }
    if(forceModel)node.port.postMessage({type:'force-model',model:forceModel});
    const transferable=bytes.slice(0);
    node.port.postMessage({type:'load',bytes:transferable,model,traceFirstRender:eventLog?.enabled===true},[transferable]);
    batcher=createSidWriteBatcher(message=>{
      if(eventLogEnabled&&message.diagnostics){
        const now=performance.now();
        for(const [id,at] of pendingEvents){
          if(now-at>3000){pendingEvents.delete(id);eventLog?.add('ack-expired',{eventId:id})}
        }
        for(const tag of message.diagnostics){
          if(pendingEvents.size>=128){
            const oldest=pendingEvents.keys().next().value;pendingEvents.delete(oldest);
            eventLog?.add('ack-evicted',{eventId:oldest});
          }
          pendingEvents.set(tag.eventId,now);
          eventLog?.add('sid-dispatch',{eventId:tag.eventId,contextId,contextState:context.state,
            writes:message.writes.slice(tag.start,tag.end)});
        }
      }
      node.port.postMessage(message);
    });
    return {context,node,threadInfo,
      getDiagnosticChipCount(){return diagnosticChipCount},
      setDiagnosticChipCount(count){
        if(closed||![1,2,3,SID_CHIP_COUNT].includes(count)||diagnosticChipRequest)
          return Promise.reject(new Error('Diagnostic chip limit unavailable'));
        return new Promise((resolve,reject)=>{
          const id=++diagnosticChipId;
          const timer=setTimeout(()=>{
            diagnosticChipRequest=null;
            reject(new Error('No chip-limit acknowledgement; restart engine before continuing'));
          },8000);
          diagnosticChipRequest={id,count,timer,resolve,reject};
          node.port.postMessage({type:'diagnostic-chip-count',id,count});
        });
      },
      createOutputProbe(){
        if(closed||!bus||!outputStage)throw new Error('Final output probe is unavailable');
        // Tap stereo signals separately to avoid hiding phase cancellation in a mono downmix.
        // Before and after the output guard.
        const sources=[master.output,busOut],taps=[];
        const cleanup=()=>{
          for(const {source,splitter,analysers} of taps){
            try{source.disconnect(splitter)}catch{}
            splitter.disconnect();
            for(const analyser of analysers)analyser.disconnect();
          }
        };
        try{
          for(const source of sources){
            const splitter=context.createChannelSplitter(2);
            const analysers=[];
            taps.push({source,splitter,analysers});
            source.connect(splitter);
            for(let channel=0;channel<2;channel++){
              const analyser=context.createAnalyser();analyser.fftSize=1024;
              analysers.push(analyser);splitter.connect(analyser,channel);
            }
          }
        }catch(error){cleanup();throw error}
        const buffer=new Float32Array(1024);
        return {
          read:()=>taps.map(({analysers})=>Math.max(...analysers.map(analyser=>{
            analyser.getFloatTimeDomainData(buffer);
            let peak=0;for(const sample of buffer)peak=Math.max(peak,Math.abs(sample));
            return peak;
          }))),
          close:cleanup
        };
      },
      /** The spectrum of each chain's output, for the EQ curves. The caller closes it. */
      createEqProbe(options){
        if(closed||!bus||!drumsBus)throw new Error('EQ probe is unavailable');
        return createEqProbe(context,bus,drumsBus,options);
      },
      /**
       * Band Listen (EQ plan E9): plays one band ('low', 'mid' or 'high') of the EQ of one chain
       * ('synth' or 'drums'), its second one for 'eq2', and ends Listen everywhere else, so one band
       * is heard at a time. A null band ends it.
       */
      setEqListen(chain,band,name='eq'){
        const [target,other]=chain==='drums'?[drumsBus,bus]:[bus,drumsBus];
        other?.setEqListen?.(null);
        target?.setEqListen?.(band,name);
      },
      setDcBlock(enabled){bus?.setDcBlock?.(enabled);drumsBus?.setDcBlock?.(enabled)},
      /** Align chains: the chain with less effect delay waits for the other; a preference, off by default. */
      setFxAlign(enabled){alignChains=enabled===true;applyAlign()},
      // Prefs: clear a voice's waveform once its release has finished (worklet).
      setReleaseSilence(enabled){if(!closed&&node)node.port.postMessage({type:'release-silence',enabled:enabled===true})},
      beginNoteTrace(){return eventLogEnabled?batcher.pendingCount:null},
      endNoteTrace(eventId,start){
        if(!eventLogEnabled||eventId===null||start===null)return;
        if(!batcher.tag(eventId,start))eventLog?.add('no-tagged-writes',{eventId});
      },
      setEventLogging(enabled){
        eventLogEnabled=Boolean(enabled);pendingEvents.clear();batcher.clearDiagnostics();
        node.port.postMessage({type:'event-log-enable',enabled:eventLogEnabled});
      },
      write:(register,value)=>batcher.write(register,value),
      // Step G2: a worklet note-controller op, queued in order with register writes.
      noteOp:op=>batcher.op(op),
      // Velocity plan V2: a SID's velocity level, queued in order with the note's writes.
      chipLevel:(chip,level)=>batcher.op({type:'chip-level',chip,level}),
      setModel(nextModel){
        if(closed||!node)return Promise.reject(new Error('SID engine is closed'));
        return new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>{
            if(modelReady){modelReady=null;reject(new Error('SID model switch timed out'))}
          },4000);
          modelReady={
            resolve:model=>{clearTimeout(timer);resolve(model)},
            reject:error=>{clearTimeout(timer);reject(error)}
          };
          node.port.postMessage({type:'set-model',model:nextModel});
        });
      },
      // Re-initializes every chip (like a model switch): gains and mutes reset, so
      // the caller re-syncs them. Requested models are kept and reported unchanged.
      setForceModel(nextModel){
        const target=nextModel===8580?8580:null;
        if(closed||!node)return Promise.reject(new Error('SID engine is closed'));
        if(target===forceModel)return Promise.resolve(target);
        return new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>{if(forceReady){forceReady=null;reject(new Error('SID model override timed out'))}},4000);
          forceReady={resolve:model=>{clearTimeout(timer);forceModel=model;resolve(model)},reject:error=>{clearTimeout(timer);reject(error)}};
          node.port.postMessage({type:'force-model',model:target});
        });
      },
      getForceModel(){return forceModel},
      // One switch in flight at a time: the reply doesn't say which request it answers, and
      // callers don't always wait (a preset load sends SID 4–6 while it awaits SID 1–6).
      setChipModel(chip,nextModel){
        const run=()=>{
          if(closed||!node)return Promise.reject(new Error('SID engine is closed'));
          return new Promise((resolve,reject)=>{
            const pending={
              resolve:value=>{clearTimeout(timer);resolve(value)},
              reject:error=>{clearTimeout(timer);reject(error)}
            };
            // A late timeout must not clear a newer request, or that one never settles.
            const timer=setTimeout(()=>{
              if(chipModelReady===pending){chipModelReady=null;reject(new Error('SID chip model switch timed out'))}
            },4000);
            chipModelReady=pending;
            node.port.postMessage({type:'set-chip-model',chip,model:nextModel});
          });
        };
        const request=chipModelQueue.then(run,run);
        chipModelQueue=request.catch(()=>{});
        return request;
      },
      setPan(chip,pan){if(!closed&&node)node.port.postMessage({type:'set-pan',chip,pan:Math.round(pan)});},
      setChipGain(chip,gainDb){if(!closed&&node)node.port.postMessage({type:'set-chip-gain',chip,gainDb:Math.round(gainDb)});},
      // Drum hit velocity: the chip's output level 0..1 (glides ~1 ms natively).
      setChipLevel(chip,level){if(!closed&&node)node.port.postMessage({type:'set-chip-level',chip,level});},
      setChipMute(chip,muted){if(!closed&&node)node.port.postMessage({type:'set-chip-mute',chip,muted:Boolean(muted)});},
      setModulationConfig(config){if(!closed&&node)node.port.postMessage({type:'modulation-config',...config});},
      // MIDI mod wheel: extra vibrato depth in cents (0–100) on melodic chips `chips`.
      setModWheel(depth,chips){if(!closed&&node)node.port.postMessage({type:'mod-wheel',depth,chips:[...chips]});},
      // Aftertouch 0..1 on these melodic SIDs (velocity plan V3); the worklet smooths it.
      setAftertouch(pressure,chips){if(!closed&&node)node.port.postMessage({type:'aftertouch',pressure,chips:[...chips]});},
      sendSequencerMirror(message){if(!closed&&node)node.port.postMessage(message);},
      // Step G3: generator control goes after any queued note ops, so the worklet applies them in order.
      sendGenerators(message){if(!closed&&node){batcher.flush();node.port.postMessage(message)}},
      startPitchEnvelope(slot,note,envelope,vibrato=null,glide=null){
        if(!Number.isInteger(slot)||slot<0||slot>=SID_CHIP_COUNT*3||!Number.isFinite(note))return;
        const register=Math.floor(slot/3)*0x20+(slot%3)*7;
        // Flush the note-on frequency and gate before starting modulation.
        batcher.flush();
        const baseFrequency=Math.max(0,Math.min(65535,Math.round(440*2**((note-69)/12)*16777216/985248)));
        node.port.postMessage({type:'pitch-envelope-start',register,baseFrequency,
          points:envelope.points,interpolation:envelope.interpolation,end:envelope.end,vibrato,glide,steps:envelope.steps??null});
      },
      retunePitchEnvelope(slot,note,glide=null){
        if(!Number.isInteger(slot)||slot<0||slot>=SID_CHIP_COUNT*3||!Number.isFinite(note))return;
        const register=Math.floor(slot/3)*0x20+(slot%3)*7;
        const baseFrequency=Math.max(0,Math.min(65535,Math.round(440*2**((note-69)/12)*16777216/985248)));
        batcher.flush();
        node.port.postMessage({type:'pitch-envelope-retune',register,baseFrequency,glide});
      },
      stopPitchEnvelope(slot){
        if(!Number.isInteger(slot)||slot<0||slot>=SID_CHIP_COUNT*3)return;
        const register=Math.floor(slot/3)*0x20+(slot%3)*7;
        node.port.postMessage({type:'pitch-envelope-stop',register});
      },
      // Deliver each complete note-on register batch immediately, rather than
      // waiting for the next microtask. Probe at most twice per second.
      noteDispatched(source='keyboard'){
        batcher.flush();
        if(!timingEnabled)return;
        if(context.state!=='running')return;
        const now=performance.now();
        // Worklet stalls must not grow this map indefinitely. Expire old
        // requests and cap outstanding probes independently of acknowledgments.
        for(const [id,probe] of pendingProbes){
          if(now-probe.at>3000)pendingProbes.delete(id);
        }
        if(now-lastProbeAt<500||pendingProbes.size>=4){
          onStatus({type:'latency-probe-skipped',source});
          return;
        }
        lastProbeAt=now;
        const id=++probeId;
        pendingProbes.set(id,{at:now,source});
        node.port.postMessage({type:'latency-probe',id});
      },
      setTimingEnabled(enabled){
        timingEnabled=Boolean(enabled);
        if(!timingEnabled)pendingProbes.clear();
        node.port.postMessage({type:'timing-enable',enabled:timingEnabled});
      },
      setKeyLatencyMeasureEnabled(enabled){
        if(!closed&&node)node.port.postMessage({type:'key-latency-measure',enabled:Boolean(enabled)});
      },
      startWavCapture(onChunk){
        if(capture||stopResolve)throw new Error('A WAV capture is already active');
        if(typeof onChunk!=='function')throw new TypeError('Expected PCM callback');
        capture=onChunk;
        const sink=ensureTap();
        if(sink&&bus){
          wavUsesTap=true;
          try{recordGuarded.disconnect(sink)}catch{}
          recordGuarded.connect(sink);
          sink.port.postMessage({type:'record-start',maxSeconds:RECORD_LIMIT_SECONDS,channels:WAV_CHANNELS});
          return;
        }
        node.port.postMessage({type:'record-start',maxSeconds:RECORD_LIMIT_SECONDS,channels:WAV_CHANNELS});
      },
      startM4aMonitor(){node.port.postMessage({type:'record-monitor-start',maxSeconds:RECORD_LIMIT_SECONDS})},
      stopM4aMonitor(){node.port.postMessage({type:'record-monitor-stop'})},
      stopWavCapture(){
        if(!capture)return Promise.reject(new Error('WAV capture was not started'));
        if(stopResolve)return Promise.reject(new Error('WAV capture is already stopping'));
        return new Promise((resolve,reject)=>{
          stopResolve=resolve;stopReject=reject;
          const port=wavUsesTap&&tap?tap.port:node.port;
          port.postMessage({type:'record-stop'});
        });
      },
      /** The one-chain settings of the FX page, run as chains (migrateMasterFx). */
      setMasterFx(settings,bpm){
        const {synth,drums,master:stage}=migrateMasterFx(settings);
        applyChains({synth,drums:drums??defaultDrumsFxChain(),master:stage},bpm);
      },
      /** {synth, drums, master}: a chain for each group and the master stage. */
      setFxChains(chains,bpm){applyChains(chains,bpm)},
      holdSynthInput,
      /** {synth:{mute,solo}, drums:{mute,solo}, master:{mute}}; not saved anywhere. */
      setFxMutes(mutes){fxMutes=validateFxMutes(mutes);applyOutputGains()},
      /** 'stereo' or 'split' (synth 1–2, drums 3–4). Returns {wanted, active, reason, maxChannels}. */
      setOutputLayout(wanted){return layout?layout.set(wanted):{wanted:'stereo',active:'stereo',reason:'engine',maxChannels:Number(context.destination.maxChannelCount)||0}},
      /** Call after the output device changed: the channel count may differ. */
      refreshOutputLayout(){return layout?layout.refresh():{wanted:'stereo',active:'stereo',reason:'engine',maxChannels:Number(context.destination.maxChannelCount)||0}},
      output:recordRaw??bus?.output??null,
      close:async()=>{
        const reject=stopReject;capture=null;stopResolve=null;stopReject=null;
        reject?.(new Error('SID audio closed during WAV capture'));
        if(diagnosticChipRequest){
          clearTimeout(diagnosticChipRequest.timer);
          diagnosticChipRequest.reject(new Error('SID audio closed'));diagnosticChipRequest=null;
        }
        pendingProbes.clear();
        for(const eventId of pendingEvents.keys())eventLog?.add('engine-closed-before-ack',{eventId});
        pendingEvents.clear();dispose();await closeSidContext(context);
        eventLog?.add('sid-context-closed',{contextId,model})
      }};
  } catch(err){
    dispose();
    try{await closeSidContext(context)}catch(cleanup){throw new Error(err.message+'; '+cleanup.message,{cause:err})}
    throw err;
  }
}
