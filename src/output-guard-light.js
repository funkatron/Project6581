import {preFxDb} from './fx-levels.js?v=__BUILD_ID__';
import {OUTPUT_GUARD_KNEE} from './master-fx.js?v=__BUILD_ID__';

/** How long the light stays on after the last peak the guard rounded off, so a single hit can be seen. */
export const GUARD_LIGHT_HOLD_MS=1000;
const KNEE_DB=20*Math.log10(OUTPUT_GUARD_KNEE);

/** True when a peak at the master output (fx-levels `output`, a stereo pair) is over the guard's knee. */
export function guardRoundsOff(output){
 return output.some(peak=>preFxDb(peak)>KNEE_DB);
}

/**
 * The output guard's light (Edward, 2026-12-30). Returns push(levels), for each `fx-levels` event, and
 * stop(). `show(lit)` is called only when the light changes. It goes out by a timer, since the events
 * stop when the engine or the visuals do.
 */
export function createGuardLight(show,{holdMs=GUARD_LIGHT_HOLD_MS,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let timer=null;
 return {
  push({output}){
   if(!guardRoundsOff(output))return;
   if(timer===null)show(true);else clearTimer(timer);
   timer=setTimer(()=>{timer=null;show(false)},holdMs);
  },
  stop(){if(timer!==null){clearTimer(timer);timer=null}}
 };
}
