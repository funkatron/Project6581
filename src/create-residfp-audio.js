import {SID_CHIP_COUNT} from './sid-engines.js?v=__BUILD_ID__';
import {closeSidContext} from './sid-audio-lifecycle.js?v=__BUILD_ID__';
import {loadSidWasm} from './sid-wasm-cache.js?v=__BUILD_ID__';
import {createSidWriteBatcher} from './sid-write-batcher.js?v=__BUILD_ID__';
import {createMasterFxBus} from './master-fx-bus.js?v=__BUILD_ID__';
import {createOutputLayout} from './output-layout.js?v=__BUILD_ID__';
import {OUTPUT_GUARD_RANGE,outputGuardCurve} from './master-fx.js?v=__BUILD_ID__';
// Preload on page load; unlock audio separately during a trusted user gesture.
export async function createReSidFpAudio({model=6581,onStatus=()=>{},onContext=()=>{},onProgress=()=>{},eventLog=null,contextId=null,context=new AudioContext({latencyHint:'interactive'}),threadedRender=false,threadLeadBlocks=null,threadWorkers=3,forceModel=null}={}){
  // Prefs: run every chip as this model (8580) without changing requested models.
  forceModel=forceModel===8580?8580:null;
  let renderWorkers=[];
  let node=null,batcher=null,closed=false,bus=null,busOut=null,tap=null,wavUsesTap=false,meter=null,safety=null,bypassGain=null,layout=null,recordRaw=null,recordGuarded=null;
  // Fast, hard limiter at -1 dBFS; passes audio through where the context has no compressor.
  // Output guard, between the master bus and everything that takes its output (speakers,
  // recordings): a soft knee from −1 dBFS up, so a peak over full scale is rounded off, not
  // cut flat. A full-velocity kick peaks about 1.5× full scale for 2 ms; the safety limiter's
  // 2 ms attack let it through and the output clipped it (a click). Below the knee the signal
  // passes unchanged. The pre-gain maps ±OUTPUT_GUARD_RANGE onto the shaper's ±1 input.
  const outputGuard=output=>{
    if(typeof context.createWaveShaper!=='function'||typeof context.createGain!=='function')return output;
    const pre=context.createGain(),shaper=context.createWaveShaper();
    pre.gain.value=1/OUTPUT_GUARD_RANGE;
    shaper.curve=outputGuardCurve();
    shaper.oversample='none';
    output.connect(pre);pre.connect(shaper);
    return shaper;
  };
  const createLimiter=()=>{
    const limiter=context.createDynamicsCompressor();
    limiter.threshold.value=-1;limiter.knee.value=0;limiter.ratio.value=20;
    limiter.attack.value=0.002;limiter.release.value=0.1;
    return limiter;
  };
  const safetyLimiter=()=>{
    if(typeof context.createDynamicsCompressor!=='function')return context.destination;
    safety=createLimiter();
    return safety;
  };
  const dispose=()=>{
    if(closed)return;
    closed=true;
    batcher?.close();
    try{layout?.dispose()}catch{}
    try{tap?.disconnect()}catch{}
    if(meter){meter.port.onmessage=null;try{meter.port.close()}catch{}}
    try{bus?.output?.disconnect()}catch{}
    try{recordRaw?.disconnect()}catch{}
    try{recordGuarded?.disconnect()}catch{}
    try{safety?.disconnect()}catch{}
    try{bypassGain?.disconnect()}catch{}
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
      await deadline(context.audioWorklet.addModule('./src/sequencer-worklet-modules.js?v='+version),'Sequencer module loading',5);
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
    // Opt-in threaded render (diagnostics, session-only): required when requested.
    if(threadedRender)await deadline(context.audioWorklet.addModule('./src/sid-thread-mix.js?v='+version),'Threaded render module loading');
    onProgress('Preparing SID engine…');
    const bytes=await deadline(loadSidWasm('./dist/residfp.wasm?v='+version),'SID engine preparation');
    if(closed)throw Error('SID engine closed before initialization');
    onProgress('Initializing SID audio processor…');
    node=new AudioWorkletNode(context,'residfp-processor',{numberOfOutputs:3,outputChannelCount:[2,2,2]});
    if(typeof createMasterFxBus==='function'){
      bus=createMasterFxBus(context,node);
      busOut=outputGuard(bus.output);
      node.connect(bus.keysInput,1);
      node.connect(bus.drumsInput,2);
      // Safety limiter: catches peaks from the +18 dB output gain (residfp-worklet.js) before 0 dBFS.
      {const out=safetyLimiter();busOut.connect(out);if(out!==context.destination)out.connect(context.destination)}
      // What recordings capture: the bus output (M4A) and the guarded output (WAV). Side branches,
      // so the audible path is unchanged; with split outputs the drums chain joins them.
      recordRaw=context.createGain();recordGuarded=context.createGain();
      for(const gain of [recordRaw,recordGuarded]){gain.channelCount=2;gain.channelCountMode='explicit'}
      bus.output.connect(recordRaw);busOut.connect(recordGuarded);
      // Split outputs (synth 1–2, drums 3–4): off until asked for; see output-layout.js.
      if(safety&&typeof context.createChannelMerger==='function'&&typeof bus.setOnly==='function'){
        layout=createOutputLayout({context,node,bus,safety,createBus:createMasterFxBus,guard:outputGuard,createLimiter,recordRaw,recordGuarded,
          diagnosticBypass:()=>Boolean(bypassGain)});
      }
    }else{
      const out=safetyLimiter();node.connect(out);if(out!==context.destination)out.connect(context.destination);
    }
    // FX meters (E7): post-effect peaks at UI rate, plus compressor and limiter reduction.
    if(bus?.meterTaps&&!meterLoadError){
      try{
        meter=new AudioWorkletNode(context,'fx-meter-processor',{numberOfInputs:bus.meterTaps.length,numberOfOutputs:0,channelCount:2});
        bus.meterTaps.forEach((tapPoint,index)=>tapPoint.connect(meter,0,index));
        meter.port.onmessage=({data})=>{
          if(closed||data?.type!=='fx-peaks')return;
          // While split, show the harder-working of the synth and drums chains.
          const reduction=bus.reduction?.()??null,drums=layout?.drumsReduction()??null;
          onStatus({type:'fx-levels',peaks:data.peaks,reduction:reduction&&drums?
            {compressor:Math.min(reduction.compressor,drums.compressor),limiter:Math.min(reduction.limiter,drums.limiter)}:reduction});
        };
        layout?.setMeter(meter);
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
      if(data?.type==='init-progress'){onProgress(data.message);return;}
      if(data?.type==='fx-stems'){bus?.setStemsAvailable?.(data.available===true);if(layout)onStatus({type:'output-layout',state:layout.setStems(data.available===true)});return;}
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
      onProgress('Starting SID render workers…');
      const {DEFAULT_THREAD_RANGES,DEFAULT_THREAD_LEAD_BLOCKS,THREAD_LEAD_CHOICES,THREAD_LAYOUTS,threadLatencyMs}=await import('./sid-thread-mix.js?v=__BUILD_ID__');
      const ranges=THREAD_LAYOUTS[threadWorkers]??DEFAULT_THREAD_RANGES;
      const lead=THREAD_LEAD_CHOICES.includes(threadLeadBlocks)?threadLeadBlocks:DEFAULT_THREAD_LEAD_BLOCKS;
      const ports=await deadline(Promise.all(ranges.map(([first,count])=>new Promise((resolve,reject)=>{
        const worker=new Worker('./src/sid-render-worker.js?v='+version,{type:'module'});
        renderWorkers.push(worker);
        const channel=new MessageChannel();
        worker.onerror=event=>reject(new Error('SID render worker failed: '+(event?.message??'unknown error')));
        worker.onmessage=({data})=>{
          if(data?.type==='ready'){worker.onmessage=null;resolve(channel.port2)}
          else if(data?.type==='error')reject(new Error('SID render worker: '+data.message));
        };
        const copy=bytes.slice(0);
        worker.postMessage({type:'init',bytes:copy,model:forceModel??model,sampleRate:context.sampleRate,first,count,port:channel.port1},[copy,channel.port1]);
      }))),'SID render worker startup');
      if(closed)throw Error('SID engine closed before initialization');
      threadInfo={workers:ports.length,leadBlocks:lead,latencyMs:threadLatencyMs(lead,context.sampleRate)};
      node.port.postMessage({type:'threaded-render',ports,ranges:ranges.map(range=>[...range]),lead},ports);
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
      // Session-only comparison; the normal protected route is unchanged until requested.
      setDiagnosticBypass(enabled){
        if(closed||!bus||!safety)throw new Error('Final safety limiter is unavailable');
        if(Boolean(enabled)===Boolean(bypassGain))return;
        if(enabled&&layout?.state().active==='split')throw new Error('Not available with split outputs');
        if(enabled){
          const gain=context.createGain();gain.gain.value=0.125;
          gain.connect(context.destination);
          try{
            busOut.disconnect(safety);
            try{busOut.connect(gain)}catch(error){busOut.connect(safety);throw error}
          }catch(error){gain.disconnect();throw error}
          bypassGain=gain;
        }else{
          busOut.disconnect(bypassGain);
          try{busOut.connect(safety)}catch(error){busOut.connect(bypassGain);throw error}
          bypassGain.disconnect();bypassGain=null;
        }
        layout?.refresh();
      },
      getDiagnosticBypass(){return Boolean(bypassGain)},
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
        if(closed||!bus||!safety)throw new Error('Final output probe is unavailable');
        // Tap stereo signals separately to avoid hiding phase cancellation in a mono downmix.
        const sources=[busOut,bypassGain||safety],taps=[];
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
      /** DC blocker (20 Hz low cut) at the end of the effects chain; a preference, on by default. */
      setDcBlock(enabled){bus?.setDcBlock?.(enabled);layout?.setDcBlock(enabled)},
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
          points:envelope.points,interpolation:envelope.interpolation,end:envelope.end,vibrato,glide});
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
          sink.port.postMessage({type:'record-start'});
          return;
        }
        node.port.postMessage({type:'record-start'});
      },
      startM4aMonitor(){node.port.postMessage({type:'record-monitor-start'})},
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
      setMasterFx(settings,bpm){if(!closed&&bus){bus.apply(settings,bpm);layout?.applyFx(settings,bpm)}},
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
