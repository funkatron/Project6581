import {formatFxProbe,readLiveLoad,runFxProbe} from './fx-probe.js?v=0.158.0+20261217T191548972Z';

/**
 * Effects cost module on the Diagnostics page: one button that runs the probe (fx-probe.js)
 * and shows the report. getContext returns the live AudioContext or null; its sample rate is
 * used for the measurement, and its load is read where the browser reports one.
 */
const TEXT={
 running:label=>'Measuring: '+label+'…',
 done:'Measured.',
 failed:message=>'Could not measure: '+message
};

export function mountFxProbe({$,getContext=()=>null,getCurrent=()=>null,run=runFxProbe,readLoad=readLiveLoad}){
 const button=$('fxProbeRun'),report=$('fxProbeReport'),status=$('fxProbeStatus');
 if(!button||!report)return null;
 let busy=false,last=null;
 async function measure(){
  if(busy)return last;
  busy=true;button.disabled=true;
  try{
   const context=getContext();
   const sampleRate=Number(context?.sampleRate)||48000;
   const live=context?.state==='running'?readLoad(context):Promise.resolve(null);
   const result=await run({sampleRate,current:getCurrent(),onProgress:label=>{if(status)status.textContent=TEXT.running(label)}});
   last={...result,live:await live,measuredAt:new Date().toISOString()};
   report.textContent=formatFxProbe(result,last.live);
   if(status)status.textContent=TEXT.done;
  }catch(error){
   if(status)status.textContent=TEXT.failed(error?.message||String(error));
  }finally{
   busy=false;button.disabled=false;
  }
  return last;
 }
 button.addEventListener('click',()=>{void measure()});
 return {measure,last:()=>last};
}
