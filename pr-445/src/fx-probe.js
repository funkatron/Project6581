import {createMasterFxBus,createMasterStage} from './master-fx-bus.js?v=0.162.0+20261218T141512338Z';
import {FX_EFFECTS,defaultFxChain,defaultMasterStage,fxAlignDelaysMs,validateFxChain,validateMasterStage} from './fx-chains.js?v=0.162.0+20261218T141512338Z';
import {defaultMasterFx,outputGuardCurve,OUTPUT_GUARD_RANGE,OUTPUT_TRIM_DB} from './master-fx.js?v=0.162.0+20261218T141512338Z';

/**
 * Effects cost probe (Diagnostics): what each master effect adds in latency and CPU, measured
 * on an OfflineAudioContext with the same graph the engine builds (master-fx-bus.js), followed
 * by the output guard where a case asks for it.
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
 * `guard` adds the output guard, which is always on in the app.
 */
export const FX_PROBE_CASES=Object.freeze([
 {id:'direct',label:'No bus (reference)',effects:[],direct:true},
 {id:'off',label:'All off',effects:[]},
 {id:'distortion',label:'Distortion',effects:['distortion']},
 {id:'phaser',label:'Phaser',effects:['phaser']},
 {id:'flanger',label:'Flanger',effects:['flanger']},
 {id:'delay',label:'Delay',effects:['delay']},
 {id:'compressor',label:'Compressor',effects:['compressor']},
 {id:'limiter',label:'Limiter',effects:['limiter']},
 {id:'all',label:'All on',effects:['distortion','phaser','delay','compressor','limiter']},
 {id:'guard',label:'Output guard',effects:[],guard:true},
 {id:'full',label:'All on + guard',effects:['distortion','phaser','delay','compressor','limiter'],guard:true},
 // The real setup (create-residfp-audio.js): Synth chain on the keys, Drums chain on the drums,
 // the master stage on both, then the guard. 'current' is what the FX page holds now.
 {id:'setup-off',label:'Setup: all off',setup:'off',guard:true},
 {id:'setup-current',label:'Setup: current',setup:'current',guard:true},
 {id:'setup-all',label:'Setup: all on',setup:'all',guard:true}
]);

/** Synth chain, Drums chain and master stage for a setup case; null for 'current' without one. */
export function setupChains(kind,current=null){
 if(kind==='current'){
  if(!current?.chains)return null;
  return {synth:validateFxChain(current.chains.synth),drums:validateFxChain(current.chains.drums),
   master:validateMasterStage(current.chains.master),align:current.align===true};
 }
 const synth=defaultFxChain(),drums=defaultFxChain(),master=defaultMasterStage();
 if(kind==='all'){
  for(const chain of [synth,drums])for(const name of FX_EFFECTS)chain[name].enabled=true;
  master.compressor.enabled=true;master.limiter.enabled=true;
 }
 return {synth,drums,master,align:false};
}

function buildSetup(context,source,chains,only=null){
 const synth=createMasterFxBus(context,null),drums=createMasterFxBus(context,null);
 for(const [bus,stem] of [[synth,'keys'],[drums,'drums']]){bus.setStemsAvailable(true);bus.setOnly(stem)}
 // only: feed one chain alone, to time it (the click test).
 if(only!=='drums')source.connect(synth.keysInput);
 if(only!=='keys')source.connect(drums.drumsInput);
 const input={keys:true,drums:true};
 synth.apply({...chains.synth,input},120);drums.apply({...chains.drums,input},120);
 const delays=fxAlignDelaysMs(chains.synth,chains.drums,chains.align);
 synth.setAlignDelay(delays.synth/1000);drums.setAlignDelay(delays.drums/1000);
 const master=createMasterStage(context);
 master.apply(chains.master);
 synth.output.connect(master.input);drums.output.connect(master.input);
 return master.output;
}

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
 if(probeCase.setup)out=buildSetup(context,source,probeCase.chains,probeCase.only??null);
 else if(!probeCase.direct){
  const bus=createMasterFxBus(context,source);
  bus.apply(probeSettings(probeCase.effects),120);
  out=bus.output;
 }
 if(probeCase.guard){
  const pre=context.createGain(),shaper=context.createWaveShaper();
  pre.gain.value=10**(OUTPUT_TRIM_DB/20)/OUTPUT_GUARD_RANGE;shaper.curve=outputGuardCurve();shaper.oversample='none';
  out.connect(pre);pre.connect(shaper);
  out=shaper;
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
 now=()=>globalThis.performance.now(),onProgress=()=>{},current=null,cases:wanted=FX_PROBE_CASES}={}){
 // Setup cases carry their chains; 'current' is left out when the page's effects are not given.
 const cases=wanted.flatMap(probeCase=>{
  if(!probeCase.setup)return [probeCase];
  const chains=setupChains(probeCase.setup,current);
  return chains?[{...probeCase,chains}]:[];
 });
 if(typeof OfflineContext!=='function')throw new Error('This browser has no offline audio rendering');
 const rows=[];
 // One discarded render first: the browser's first offline render is slower than the rest.
 try{await render({OfflineContext,sampleRate,frames:Math.round(sampleRate),probeCase:cases[0],fill:(left,right)=>fillTestSignal(left,right,sampleRate)})}
 catch{/* the case itself reports the failure below */}
 for(const probeCase of cases){
  onProgress(probeCase.label);
  try{
   const clickFrames=Math.round(sampleRate/2);
   const clickFill=(left,right)=>{left[PROBE_CLICK_FRAME]=0.5;right[PROBE_CLICK_FRAME]=0.5};
   const late=async item=>{
    const arrival=firstArrival((await render({OfflineContext,sampleRate,frames:clickFrames,probeCase:item,fill:clickFill})).buffer.getChannelData(0));
    return arrival<0?null:(arrival-PROBE_CLICK_FRAME)*1000/sampleRate;
   };
   // A setup times each chain alone; its latency is the later of the two.
   const chains=probeCase.setup?{synth:await late({...probeCase,only:'keys'}),drums:await late({...probeCase,only:'drums'})}:null;
   const latencyMs=chains?(chains.synth===null&&chains.drums===null?null:Math.max(chains.synth??0,chains.drums??0)):await late(probeCase);
   const frames=Math.round(sampleRate*seconds);
   let best=Infinity;
   for(let pass=0;pass<passes;pass++){
    const {ms}=await render({OfflineContext,sampleRate,frames,probeCase,now,fill:(left,right)=>fillTestSignal(left,right,sampleRate)});
    best=Math.min(best,ms);
   }
   const renderMsPerSecond=best/seconds;
   rows.push({id:probeCase.id,label:probeCase.label,latencyMs,...(chains?{chainLatencyMs:chains}:{}),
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
 lines.push('An effect that is off is not processed; "All off" is the cost of the routing alone. The output guard is always on.');
 lines.push('Setup: both chains and the master stage together, as the studio runs them (current: the FX page now, with Align chains). Its latency is the later chain.');
 for(const row of report.rows)if(row.chainLatencyMs){
  const ms=value=>value===null?'silent':value.toFixed(2)+' ms';
  lines.push(row.label+': Synth '+ms(row.chainLatencyMs.synth)+', Drums '+ms(row.chainLatencyMs.drums));
 }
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
