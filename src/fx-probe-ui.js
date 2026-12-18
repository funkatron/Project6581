import {formatFxProbe,formatLiveView,readLiveLoad,runFxProbe,setupLatencyMs,watchLiveLoad} from './fx-probe.js?v=__BUILD_ID__';

/**
 * Effects cost module on the Diagnostics page. Measure effects runs the probe (fx-probe.js) and
 * shows the report. Watch live puts a block on top of it, updated every second while the Effects
 * cost view is showing: the audio thread's load, whether the audio keeps up, and the delay each
 * part of the current setup adds. getContext returns the live AudioContext or null; getCurrent
 * returns the FX page's chains ({chains, align}) or null.
 */
const TEXT={
 running:label=>'Measuring: '+label+'…',
 done:'Measured.',
 failed:message=>'Could not measure: '+message,
 empty:'No measurement yet.'
};

export function mountFxProbe({$,getContext=()=>null,getCurrent=()=>null,getDevice=()=>null,trace=()=>{},run=runFxProbe,readLoad=readLiveLoad,
 watchLoad=watchLiveLoad,now=()=>globalThis.performance.now(),setTimer=globalThis.setInterval,clearTimer=globalThis.clearInterval}){
 const button=$('fxProbeRun'),report=$('fxProbeReport'),status=$('fxProbeStatus'),liveButton=$('fxProbeLive');
 if(!button||!report)return null;
 let busy=false,last=null,reportText=TEXT.empty;
 // Watch live state: the timer, the context being watched, its load watcher and the last clock sample.
 let timer=null,watched=null,stopLoad=null,load=null,clock=null;
 const showing=()=>!report.hidden&&report.getClientRects?.().length!==0;
 function show(){
  report.textContent=timer===null?reportText:liveText()+'\n\n'+reportText;
 }
 function liveText(){
  const context=getContext();
  if(context!==watched){
   stopLoad?.();watched=context;load=null;clock=null;
   stopLoad=context?watchLoad(context,reading=>{load=reading}):null;
   if(context&&!stopLoad)load=false;
  }
  const running=context?.state==='running';
  let clockRatio=null;
  if(running){
   const sample={wall:now(),audio:Number(context.currentTime)};
   if(clock&&sample.wall-clock.wall>=500)clockRatio=(sample.audio-clock.audio)*1000/(sample.wall-clock.wall);
   if(!clock||sample.wall-clock.wall>=500)clock=sample;
  }else clock=null;
  let setup=null;
  try{setup=setupLatencyMs(getCurrent())}catch{setup=null}
  const output=Number(context?.outputLatency);
  return formatLiveView({load,clockRatio,setup,running,outputMs:Number.isFinite(output)&&output>0?output*1000:null});
 }
 function stopLive(){
  if(timer!==null)clearTimer(timer);
  timer=null;stopLoad?.();stopLoad=null;watched=null;load=null;clock=null;
  liveButton?.setAttribute('aria-pressed','false');
  show();
 }
 function startLive(){
  if(timer!==null)return;
  liveButton?.setAttribute('aria-pressed','true');
  timer=setTimer(()=>{if(showing())show();else stopLive()},1000);
  show();
 }
 async function measure(){
  if(busy)return last;
  busy=true;button.disabled=true;
  // In the trace, so a dropout during a measurement shows it in its `before` list.
  trace('effects-cost',{state:'start'});
  try{
   const context=getContext();
   const sampleRate=Number(context?.sampleRate)||48000;
   const live=context?.state==='running'?readLoad(context):Promise.resolve(null);
   const result=await run({sampleRate,current:getCurrent(),onProgress:label=>{if(status)status.textContent=TEXT.running(label)}});
   const device=getDevice();
   last={...result,live:await live,device,measuredAt:new Date().toISOString()};
   reportText=formatFxProbe(result,last.live,device);
   show();
   if(status)status.textContent=TEXT.done;
  }catch(error){
   if(status)status.textContent=TEXT.failed(error?.message||String(error));
  }finally{
   busy=false;button.disabled=false;
   trace('effects-cost',{state:'done'});
  }
  return last;
 }
 button.addEventListener('click',()=>{void measure()});
 liveButton?.addEventListener('click',()=>{if(timer===null)startLive();else stopLive()});
 return {measure,last:()=>last,startLive,stopLive,watching:()=>timer!==null,measuring:()=>busy};
}
