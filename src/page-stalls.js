// Page stalls (Diagnostics): notes when the page was held up, so a dropout can say whether the
// whole tab stopped at the same time as the audio (the system or the browser pausing it) or the
// audio fell behind on its own.
// - Frame gaps: the time between two animation frames. Frames normally come every 8–17 ms; a gap
//   over `overMs` means nothing on the page ran for that long.
// - Long tasks: script that ran for over 50 ms (only where the browser reports them; Safari does not).
//   A frame gap with no long task means the hold-up was outside the page's script.

const DEFAULTS=Object.freeze({overMs:50,keep:64,pausedMs:5000});

/**
 * @param {object} o now() wall ms (performance.now timebase); frame(fn) requests the next frame;
 *   visible() whether the page is showing; observer the PerformanceObserver class, if any
 * @returns {{start(), noteFrame(), noteLongTask(atMs, ms), between(fromMs, toMs)}}
 */
export function createPageStalls({now=()=>performance.now(),frame=fn=>globalThis.requestAnimationFrame?.(fn),
 visible=()=>globalThis.document?.visibilityState!=='hidden',observer=globalThis.PerformanceObserver,...options}={}){
 const {overMs,keep,pausedMs}={...DEFAULTS,...options};
 const gaps=[],tasks=[];
 const longTasks=Boolean(observer?.supportedEntryTypes?.includes?.('longtask'));
 let last=null,started=false;
 const push=(list,entry)=>{list.push(entry);if(list.length>keep)list.shift()};
 const api={
  /** Watches frames (and long tasks where reported) from now on, once only. */
  start(){
   if(started)return;
   started=true;
   const tick=()=>{api.noteFrame();frame(tick)};
   frame(tick);
   if(longTasks){
    try{new observer(list=>{for(const entry of list.getEntries())api.noteLongTask(entry.startTime,entry.duration)}).observe({type:'longtask'})}
    catch{/* not reported here: long tasks stay null */}
   }
  },
  /** One animation frame. A hidden page gets no frames, so the gap after it is not a stall. */
  noteFrame(){
   const at=now();
   if(!visible()){last=null;return}
   if(last!==null){
    const gapMs=at-last;
    if(gapMs>overMs&&gapMs<pausedMs)push(gaps,{atMs:at,gapMs});
   }
   last=at;
  },
  noteLongTask(atMs,ms){if(Number.isFinite(atMs)&&Number.isFinite(ms))push(tasks,{atMs,ms})},
  /**
   * Stalls that overlap fromMs..toMs: the longest frame gap over overMs (null when none), how many
   * there were, and long tasks ({count, maxMs, totalMs}, or null where the browser does not report them).
   */
  between(fromMs,toMs){
   const inGap=gaps.filter(({atMs,gapMs})=>atMs>=fromMs&&atMs-gapMs<=toMs);
   const inTask=tasks.filter(({atMs,ms})=>atMs<=toMs&&atMs+ms>=fromMs);
   return {
    frameGapMaxMs:inGap.length?Math.round(Math.max(...inGap.map(gap=>gap.gapMs))):null,
    framesOver50ms:inGap.length,
    longTasks:longTasks?{count:inTask.length,maxMs:inTask.length?Math.round(Math.max(...inTask.map(task=>task.ms))):0,
     totalMs:Math.round(inTask.reduce((sum,task)=>sum+task.ms,0))}:null
   };
  }
 };
 return api;
}
