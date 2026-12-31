/**
 * The longest recording (Edward, 2026-12-30; it was 3 minutes). It bounds memory: a WAV holds
 * about 11.5 MB a minute in stereo at 48 kHz until it is saved. The worklets count the frames, so the limit
 * holds when the page's timers are held back.
 */
export const RECORD_LIMIT_SECONDS=600;

/** A WAV recording is stereo, as the app plays (Edward, 2026-12-31): its samples alternate left, right. */
export const WAV_CHANNELS=2;

/** Time left in a recording, as "9:59". It starts at the full limit and ends at "0:00". */
export function recordTimeLeft(elapsedMs,limitSeconds=RECORD_LIMIT_SECONDS){
 const left=Math.max(0,Math.ceil(limitSeconds-Math.max(0,elapsedMs)/1000));
 return Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
}

const CLOCK_MS=250;
/** Calls `show` with the time left, at once and then as it runs down. Returns the function that stops it. */
export function startRecordClock(show){
 const startedAt=performance.now(),tick=()=>show(recordTimeLeft(performance.now()-startedAt));
 tick();
 const timer=setInterval(tick,CLOCK_MS);
 return ()=>clearInterval(timer);
}

/** What the Rec button holds: `show(text)` puts a text in its place, `rest()` gives it its dot and label back. */
export function createRecordButtonFace(button){
 let own=null;
 return {
  show(text){own??=[...button.childNodes];button.replaceChildren(text)},
  rest(){if(own)button.replaceChildren(...own);own=null}
 };
}
