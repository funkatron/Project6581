// Where a running step clock's steps fall: step n is due at firstAt + n × ms.
//
// The arps play on the audio thread (worklet-generators.js), so the page needs no timer
// for them. It does need to know when their next step is: drums started later begin on it
// (phase lock), and the MIDI clock moves it (midi-clock-follow.js). Both use the same calls
// on this grid as on the drums' ticking one (grid-timer.js).
//
// Times are milliseconds on the now() clock.

import {nextStepAt} from './grid-timer.js?v=__BUILD_ID__';

export function createStepGrid({now=()=>performance.now()}={}){
 let grid=null;
 const checkStep=ms=>{if(!(ms>0))throw new RangeError('step grid interval must be positive')};
 return {
  /** Step 0 is delayMs from now. */
  start({ms,delayMs=0}){
   checkStep(ms);
   if(!(delayMs>=0))throw new RangeError('step grid delay must be zero or more');
   grid={anchor:now()+delayMs,ms};
  },
  stop(){grid=null},
  /** The first step that is not past: {n, at}; null when stopped. */
  peek(){return grid?nextStepAt(grid,now()):null},
  /** Step 0 is (or was) due at firstAt, and steps are ms apart. Returns false when stopped. */
  retime({ms,firstAt}){
   checkStep(ms);
   if(!Number.isFinite(firstAt))throw new RangeError('step grid first step time must be a number');
   if(!grid)return false;
   grid={anchor:firstAt,ms};
   return true;
  },
  /** Milliseconds to the first step at least minDelayMs away; null when stopped. */
  delayToGrid(minDelayMs=0){
   return grid?Math.max(0,nextStepAt(grid,now()+minDelayMs).at-now()):null;
  },
  /** The step length in milliseconds; null when stopped. */
  get ms(){return grid?grid.ms:null},
  get running(){return grid!==null}
 };
}
