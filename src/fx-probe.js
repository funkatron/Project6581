import {createMasterFxBus} from './master-fx-bus.js?v=__BUILD_ID__';
import {defaultMasterFx,outputGuardCurve,OUTPUT_GUARD_RANGE} from './master-fx.js?v=__BUILD_ID__';

/**
 * Effects cost probe (Diagnostics): what each master effect adds in latency and CPU, measured
 * on an OfflineAudioContext with the same graph the engine builds (master-fx-bus.js), followed
 * by the output guard and the safety limiter where a case asks for them.
 *
 * Latency: a single click goes in; the first sample that comes out above 1% of the output peak
 * says how late the effect passes sound. CPU: a few seconds of a busy test signal are rendered
 * as fast as the browser can, and the time taken is given per second of audio. Offline
 * rendering runs on its own thread, so the figures compare effects with each other; the live
 * audio thread on the same device will be in the same region, not identical.
 */

/** Master FX settings with only the named effects on (phaser and flanger share one unit). */
export function probeSettings(effects=[]){
 const fx=defaultMasterFx();
 for(const name of effects){
  if(name==='flanger'){fx.phaser.enabled=true;fx.phaser.mode='flanger'}
  else fx[name].enabled=true;
 }
 return fx;
}

/**
 * The cases, in report order. `direct` leaves the effects bus out (the reference for load);
 * `safety` adds the output guard and the safety limiter.
 */
export const FX_PROBE_CASES=Object.freeze([
 {id:'direct',label:'No bus (reference)',effects:[],safety:false,direct:true},
 {id:'off',label:'All off',effects:[],safety:false},
 {id:'distortion',label:'Distortion',effects:['distortion'],safety:false},
 {id:'phaser',label:'Phaser',effects:['phaser'],safety:false},
 {id:'flanger',label:'Flanger',effects:['flanger'],safety:false},
 {id:'delay',label:'Delay',effects:['delay'],safety:false},
 {id:'compressor',label:'Compressor',effects:['compressor'],safety:false},
 {id:'limiter',label:'Limiter',effects:['limiter'],safety:false},
 {id:'all',label:'All on',effects:['distortion','phaser','delay','compressor','limiter'],safety:false},
 {id:'safety',label:'Guard + safety',effects:[],safety:true},
 {id:'full',label:'All + guard + safety',effects:['distortion','phaser','delay','compressor','limiter'],safety:true}
]);

export const PROBE_CLICK_FRAME=4096;

/** Index of the first sample above `ratio` of the peak, or -1 for silence. */
export function firstArrival(samples,ratio=0.01){
 let peak=0;
 for(let i=0;i<samples.length;i++){const v=Math.abs(samples[i]);if(v>peak)peak=v}
 if(!(peak>0))return -1;
 const floor=peak*ratio;
 for(let i=0;i<samples.length;i++)if(Math.abs(samples[i])>=floor)return i;
 return -1;
}

/** A busy, repeatable stereo test signal: two detuned saws with short noise bursts, peak about 0.6. */
export function fillTestSignal(left,right,sampleRate){
 let seed=0x2545f491;
 const noise=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return ((seed>>>0)/0xffffffff)*2-1};
 const burst=Math.round(sampleRate/4);
 for(let i=0;i<left.length;i++){
  const t=i/sampleRate;
  const sawA=2*((t*110)%1)-1,sawB=2*((t*165.3)%1)-1;
  const hit=i%burst<burst/8?noise()*0.5:0;
  left[i]=0.3*sawA+0.15*sawB+0.3*hit;
  right[i]=0.15*sawA+0.3*sawB+0.3*hit;
 }
}

function buildGraph(context,source,probeCase){
 let out=source;
 if(!probeCase.direct){
  const bus=createMasterFxBus(context,source);
  bus.apply(probeSettings(probeCase.effects),120);
  out=bus.output;
 }
 if(probeCase.safety){
  const pre=context.createGain(),shaper=context.createWaveShaper(),limiter=context.createDynamicsCompressor();
  pre.gain.value=1/OUTPUT_GUARD_RANGE;shaper.curve=outputGuardCurve();shaper.oversample='none';
  limiter.threshold.value=-1;limiter.knee.value=0;limiter.ratio.value=20;
  limiter.attack.value=0.002;limiter.release.value=0.1;
  out.connect(pre);pre.connect(shaper);shaper.connect(limiter);
  out=limiter;
 }
 out.connect(context.destination);
}

/** Renders one case; returns {buffer, ms} where ms is the rendering time alone. */
async function render({OfflineContext,sampleRate,frames,fill,probeCase,now=()=>0}){
 const context=new OfflineContext(2,frames,sampleRate);
 const buffer=context.createBuffer(2,frames,sampleRate);
 fill(buffer.getChannelData(0),buffer.getChannelData(1));
 const source=context.createBufferSource();
 source.buffer=buffer;
 buildGraph(context,source,probeCase);
 source.start(0);
 const started=now();
 const rendered=await context.startRendering();
 return {buffer:rendered,ms:now()-started};
}

/**
 * Runs every case. Returns {sampleRate, seconds, rows:[{id, label, latencyMs, renderMsPerSecond,
 * loadPercent, extraLoadPercent}]}; a case that fails has `error` in place of the figures.
 * extraLoadPercent is the load above the reference case, which has no effects bus at all.
 */
export async function runFxProbe({OfflineContext=globalThis.OfflineAudioContext,sampleRate=48000,seconds=10,passes=3,
 now=()=>globalThis.performance.now(),onProgress=()=>{},cases=FX_PROBE_CASES}={}){
 if(typeof OfflineContext!=='function')throw new Error('This browser has no offline audio rendering');
 const rows=[];
 // One discarded render first: the browser's first offline render is slower than the rest.
 try{await render({OfflineContext,sampleRate,frames:Math.round(sampleRate),probeCase:cases[0],fill:(left,right)=>fillTestSignal(left,right,sampleRate)})}
 catch{/* the case itself reports the failure below */}
 for(const probeCase of cases){
  onProgress(probeCase.label);
  try{
   const clickFrames=Math.round(sampleRate/2);
   const click=await render({OfflineContext,sampleRate,frames:clickFrames,probeCase,
    fill:(left,right)=>{left[PROBE_CLICK_FRAME]=0.5;right[PROBE_CLICK_FRAME]=0.5}});
   const arrival=firstArrival(click.buffer.getChannelData(0));
   const frames=Math.round(sampleRate*seconds);
   let best=Infinity;
   for(let pass=0;pass<passes;pass++){
    const {ms}=await render({OfflineContext,sampleRate,frames,probeCase,now,fill:(left,right)=>fillTestSignal(left,right,sampleRate)});
    best=Math.min(best,ms);
   }
   const renderMsPerSecond=best/seconds;
   rows.push({id:probeCase.id,label:probeCase.label,
    latencyMs:arrival<0?null:(arrival-PROBE_CLICK_FRAME)*1000/sampleRate,
    renderMsPerSecond,loadPercent:renderMsPerSecond/10});
  }catch(error){
   rows.push({id:probeCase.id,label:probeCase.label,error:error?.message||String(error)});
  }
 }
 const base=rows.find(row=>row.id==='direct'&&!row.error);
 for(const row of rows)if(!row.error)row.extraLoadPercent=base?row.loadPercent-base.loadPercent:null;
 return {sampleRate,seconds,rows};
}

const pad=(text,width)=>String(text).padEnd(width);
const padLeft=(text,width)=>String(text).padStart(width);

/** The report as fixed-width text for the Diagnostics read-out. */
export function formatFxProbe(report,live=null){
 const lines=[
  'Effects cost at '+report.sampleRate+' Hz',
  pad('',21)+padLeft('latency',9)+padLeft('load',8)+padLeft('extra',8)
 ];
 for(const row of report.rows){
  if(row.error){lines.push(pad(row.label,21)+' failed: '+row.error);continue}
  const latency=row.latencyMs===null?'silent':row.latencyMs.toFixed(2)+' ms';
  const extra=row.extraLoadPercent===null||row.id==='direct'?'':(row.extraLoadPercent>=0?'+':'')+row.extraLoadPercent.toFixed(2)+'%';
  lines.push(pad(row.label,21)+padLeft(latency,9)+padLeft(row.loadPercent.toFixed(2)+'%',8)+padLeft(extra,8));
 }
 lines.push('');
 lines.push('latency: how late a click comes out.');
 lines.push('load: render time as a share of real time, measured offline on this device ('+report.seconds+' s per case).');
 lines.push('extra: load above the reference.');
 lines.push('An effect that is off is not processed; "All off" is the cost of the routing alone. Guard + safety is always on.');
 if(live)lines.push('Live audio thread now: '+(live.averageLoad*100).toFixed(1)+'% average, '+(live.peakLoad*100).toFixed(1)+'% peak'+
  (live.underrunRatio>0?', '+(live.underrunRatio*100).toFixed(1)+'% of blocks late':''));
 else lines.push('Live audio thread load: this browser does not report it.');
 return lines.join('\n');
}

/**
 * One reading of the live audio thread's load, where the browser reports it
 * (AudioContext.renderCapacity); null elsewhere or when no reading arrives in time.
 */
export function readLiveLoad(context,{interval=1,timeoutMs=2500,setTimer=globalThis.setTimeout}={}){
 const capacity=context?.renderCapacity;
 if(!capacity||typeof capacity.start!=='function')return Promise.resolve(null);
 return new Promise(resolve=>{
  let done=false;
  const finish=value=>{
   if(done)return;
   done=true;
   try{capacity.removeEventListener('update',onUpdate);capacity.stop()}catch{/* reading is best effort */}
   resolve(value);
  };
  const onUpdate=event=>finish({averageLoad:Number(event.averageLoad)||0,peakLoad:Number(event.peakLoad)||0,underrunRatio:Number(event.underrunRatio)||0});
  try{capacity.addEventListener('update',onUpdate);capacity.start({updateInterval:interval})}
  catch{finish(null);return}
  setTimer(()=>finish(null),timeoutMs);
 });
}
