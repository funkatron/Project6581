// Dropout watch (Diagnostics): during normal playing, compares how far the audio clock moved
// with how far real time moved, about once a second. When the audio cannot keep up the audio
// clock falls behind (the same clock ratio as Output test → Measure 5 s). A run of short windows
// is logged once, when it ends, as `audio-dropout`. Windows taken while the page is hidden, the
// audio is not running, or the timer was held up (background tab, sleep) are skipped.
//
// To tell what caused one, each dropout also keeps:
// - before: what the studio did in the seconds before it started (recent(), studio trace lines
//   other than notes), taken when the run starts, before note lines push them out of the trace;
// - pageLateMs: how late the page's own once-a-second check ran during the run. A late check
//   means the page itself was busy (a large redraw, a preset load), not only the audio.
// - stalls: page stalls over the same seconds (stalls(fromMs, toMs), from page-stalls.js): the
//   longest gap between animation frames, and long tasks where the browser reports them.
// - controlEdits: controls moved over the same seconds (edits(fromMs, toMs), from control-edit-log.js).

import {NOTE_TRACE_TYPES} from './studio-trace-log.js?v=__BUILD_ID__';

const DEFAULTS=Object.freeze({threshold:0.97,minWindowMs:500,maxWindowMs:3000,keep:20,beforeMs:5000,intervalMs:1000});

/**
 * @param {object} o now() wall ms; read() → {audioSeconds, running, visible} or null; trace(type, details);
 *   details() extra fields for each logged dropout (chips, threaded render, visuals);
 *   recent(sinceMs) studio events since that wall time, for `before` (list of {type, ...});
 *   stalls(fromMs, toMs) page stalls over the run's seconds, or null;
 *   edits(fromMs, toMs) control edits over the run's seconds, or null;
 *   onShort(run) after each short window, with the run so far: {seconds, clockRatio, worstRatio}
 * @returns {{sample(), start(), reset(), stats()}}
 */
export function createDropoutWatch({now=()=>performance.now(),read=()=>null,trace=()=>{},details=()=>({}),recent:recentEvents=()=>[],stalls=()=>null,edits=()=>null,onShort=()=>{},...options}={}){
 const {threshold,minWindowMs,maxWindowMs,keep,beforeMs,intervalMs}={...DEFAULTS,...options};
 let last=null,run=null;
 // The newest dropouts with their context, kept apart from the trace (note lines push old entries out of it).
 const recent=[];
 const totals={windows:0,short:0,dropouts:0,lostMs:0,worstRatio:null,lastAt:null};
 function close(){
  if(!run)return;
  totals.dropouts++;
  totals.lostMs+=run.lostMs;
  totals.lastAt=run.startedAt;
  let pageStalls=null,controlEdits=null;
  try{pageStalls=stalls(run.fromMs,run.toMs)??null}catch{pageStalls=null}
  try{controlEdits=edits(run.fromMs,run.toMs)??null}catch{controlEdits=null}
  const entry={seconds:+(run.wallMs/1000).toFixed(1),lostMs:Math.round(run.lostMs),worstRatio:+run.worst.toFixed(3),
   pageLateMs:Math.round(run.pageLateMs),stalls:pageStalls,controlEdits,...details(),before:run.before};
  trace('audio-dropout',entry);
  recent.push({at:new Date(run.startedAt).toISOString(),...entry});
  if(recent.length>keep)recent.shift();
  run=null;
 }
 let timer=null;
 const api={
  /** Samples once a second from now on (not a sequencer: a missed tick only widens a window). */
  start(setTimer=globalThis.setInterval){if(timer===null)timer=setTimer(()=>api.sample(),intervalMs)},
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
    if(!run){
     let before=[];
     try{before=recentEvents(prev.at-beforeMs).slice(-8)}catch{before=[]}
     run={startedAt:Date.now(),fromMs:prev.at,toMs:at,wallMs:0,lostMs:0,worst:ratio,pageLateMs:0,before};
    }
    run.toMs=at;run.wallMs+=wallMs;run.lostMs+=wallMs-audioMs;run.worst=Math.min(run.worst,ratio);
    run.pageLateMs=Math.max(run.pageLateMs,wallMs-intervalMs);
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


/**
 * Studio trace lines since `sinceMs` other than notes (most of the trace, and no cause), oldest first, each as
 * {type, secondsBefore, ...details}, where secondsBefore counts back from `nowMs`.
 * An earlier dropout comes without its own `before`: each would hold the one before it.
 */
export function dropoutRecentEvents(entries,sinceMs,nowMs){
 return (entries??[]).filter(entry=>entry&&!NOTE_TRACE_TYPES.has(entry.type)&&Number.isFinite(entry.atMs)&&entry.atMs>=sinceMs)
  .map(({atMs,type,before,...details})=>({type,secondsBefore:+((nowMs-atMs)/1000).toFixed(1),...details}));
}
