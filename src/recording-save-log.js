// Saving a recording (Diagnostics): how long each step held the page, and what stood still afterwards.
// On the iPad the page stood still for 2 s around the end of a recording (Edward, 2026-12-28). Safari asks
// whether to download the file; a prompt can stop the drawing while the page's code goes on. So both are
// timed: `codeGapMaxMs` is the longest time between two timers, `frameGapMaxMs` between two drawn frames.

const WATCH_MS=6000,TIMER_MS=20;

/**
 * Starts when Stop is pressed. `step(name)` notes the time since the step before; `finish(details)` goes on
 * watching for WATCH_MS and then calls trace('recording-saved', {...details, steps, codeGapMaxMs, frameGapMaxMs}).
 */
export function startRecordingSaveLog({trace,now=()=>performance.now(),later=(fn,ms)=>setTimeout(fn,ms),
 frame=fn=>globalThis.requestAnimationFrame?.(fn),watchMs=WATCH_MS}){
 const steps={};
 let stepAt=now(),timerAt=stepAt,frameAt=stepAt,codeGapMaxMs=0,frameGapMaxMs=0,finished=null;
 const watching=at=>finished===null||at<finished.until;
 function onTimer(){
  const at=now();
  codeGapMaxMs=Math.max(codeGapMaxMs,at-timerAt);timerAt=at;
  if(watching(at)){later(onTimer,TIMER_MS);return}
  // A frame that is still being waited for counts as well.
  frameGapMaxMs=Math.max(frameGapMaxMs,at-frameAt);
  trace('recording-saved',{...finished.details,steps,codeGapMaxMs:Math.round(codeGapMaxMs),frameGapMaxMs:Math.round(frameGapMaxMs)});
 }
 function onFrame(){
  const at=now();
  frameGapMaxMs=Math.max(frameGapMaxMs,at-frameAt);frameAt=at;
  if(watching(at))frame(onFrame);
 }
 later(onTimer,TIMER_MS);frame(onFrame);
 return {
  step(name){const at=now();steps[name]=+(at-stepAt).toFixed(1);stepAt=at},
  finish(details={}){finished={details,until:now()+watchMs}}
 };
}
