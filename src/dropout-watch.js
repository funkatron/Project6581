// Dropout watch (Diagnostics): during normal playing, compares how far the audio clock moved
// with how far real time moved, about once a second. When the audio cannot keep up the audio
// clock falls behind (the same clock ratio as Output test → Measure 5 s). A run of short windows
// is logged once, when it ends, as `audio-dropout`. Windows taken while the page is hidden, the
// audio is not running, or the timer was held up (background tab, sleep) are skipped.

const DEFAULTS=Object.freeze({threshold:0.97,minWindowMs:500,maxWindowMs:3000,keep:20});

/**
 * @param {object} o now() wall ms; read() → {audioSeconds, running, visible} or null; trace(type, details);
 *   details() extra fields for each logged dropout (chips, threaded render, visuals);
 *   onShort(run) after each short window, with the run so far: {seconds, clockRatio, worstRatio}
 * @returns {{sample(), start(), reset(), stats()}}
 */
export function createDropoutWatch({now=()=>performance.now(),read=()=>null,trace=()=>{},details=()=>({}),onShort=()=>{},...options}={}){
 const {threshold,minWindowMs,maxWindowMs,keep}={...DEFAULTS,...options};
 let last=null,run=null;
 // The newest dropouts with their context, kept apart from the trace (note lines push old entries out of it).
 const recent=[];
 const totals={windows:0,short:0,dropouts:0,lostMs:0,worstRatio:null,lastAt:null};
 function close(){
  if(!run)return;
  totals.dropouts++;
  totals.lostMs+=run.lostMs;
  totals.lastAt=run.startedAt;
  const entry={seconds:+(run.wallMs/1000).toFixed(1),lostMs:Math.round(run.lostMs),worstRatio:+run.worst.toFixed(3),...details()};
  trace('audio-dropout',entry);
  recent.push({at:new Date(run.startedAt).toISOString(),...entry});
  if(recent.length>keep)recent.shift();
  run=null;
 }
 let timer=null;
 const api={
  /** Samples once a second from now on (not a sequencer: a missed tick only widens a window). */
  start(setTimer=globalThis.setInterval){if(timer===null)timer=setTimer(()=>api.sample(),1000)},
  /** Call about once a second. */
  sample(){
   const at=now(),state=read();
   if(!state||!state.running||!state.visible||!Number.isFinite(state.audioSeconds)){close();last=null;return}
   const prev=last;
   last={at,audio:state.audioSeconds};
   if(!prev)return;
   const wallMs=at-prev.at,audioMs=(state.audioSeconds-prev.audio)*1000;
   if(wallMs<minWindowMs)return void (last=prev);
   if(wallMs>maxWindowMs||audioMs<0){close();return}
   const ratio=audioMs/wallMs;
   totals.windows++;
   if(totals.worstRatio===null||ratio<totals.worstRatio)totals.worstRatio=ratio;
   if(ratio<threshold){
    totals.short++;
    run??={startedAt:Date.now(),wallMs:0,lostMs:0,worst:ratio};
    run.wallMs+=wallMs;run.lostMs+=wallMs-audioMs;run.worst=Math.min(run.worst,ratio);
    onShort({seconds:run.wallMs/1000,clockRatio:1-run.lostMs/run.wallMs,worstRatio:run.worst});
   }else close();
  },
  /** A new audio context: start again (an open run is logged first). */
  reset(){close();last=null},
  stats(){
   return {...totals,lostMs:Math.round(totals.lostMs),worstRatio:totals.worstRatio===null?null:+totals.worstRatio.toFixed(3),
    open:run?{seconds:+(run.wallMs/1000).toFixed(1),worstRatio:+run.worst.toFixed(3)}:null,threshold,recent:recent.map(entry=>({...entry}))};
  }
 };
 return api;
}
