// A step clock for the page sequencers (drums, Root Arp, Game Arp).
//
// Each step aims at start + n × step (anchor + n × ms) instead of "one interval
// after the last tick" (setInterval). setInterval never catches up: a tick delayed
// past the next one makes every later step late by the same amount, so a busy page
// drags the groove (iPad, 2026-11-25: +2.3 s by the end of a drum run while
// playing the keyboard with Game Arp on). Here, a step late by less than one
// interval plays at once and the next aims back at the grid; after a stall of a
// whole step or more, the passed steps are skipped (reported as `skipped`), never
// played in a burst.
//
// now() is in milliseconds. now/setTimer/clearTimer are injectable for tests.

/** The first step of a grid ({anchor, ms, first: its first step}) due at `time` or later: {n, at}. */
export function nextStepAt({anchor,ms,first=0},time){
 const n=Math.max(first,Math.ceil((time-anchor)/ms-1e-9));
 return {n,at:anchor+n*ms};
}

export function createGridTimer({
 now=()=>performance.now(),
 setTimer=(fn,ms)=>setTimeout(fn,ms),
 clearTimer=id=>clearTimeout(id)
}={}){
 let grid=null,pending=null;
 function schedule(){
  const due=grid.anchor+grid.n*grid.ms;
  pending=setTimer(fire,Math.max(0,due-now()));
 }
 function fire(){
  pending=null;
  const current=grid;
  if(!current)return;
  const behind=Math.floor((now()-(current.anchor+current.n*current.ms))/current.ms);
  const skipped=Math.max(0,behind);
  current.n+=skipped;
  const n=current.n-current.first;
  current.n++;
  current.onStep({n,skipped,nextAt:current.anchor+current.n*current.ms});
  // onStep may stop or restart this timer.
  if(grid===current&&pending===null)schedule();
 }
 const api={
  /**
   * Starts stepping every ms. immediate: the first step runs now (n = 0);
   * otherwise the first step is one interval from now. delayMs, when given,
   * puts the first step (n = 0) that far from now instead. onStep({n, skipped}):
   * n counts grid positions since start, skipped steps included; nextAt is
   * when (on the now() clock) the next step is due.
   */
  start({ms,onStep,immediate=true,delayMs=null}){
   api.stop();
   if(!(ms>0))throw new RangeError('grid timer interval must be positive');
   if(delayMs!==null){
    if(!(delayMs>=0))throw new RangeError('grid timer delay must be zero or more');
    grid={anchor:now()+delayMs,ms,n:0,first:0,onStep};
    schedule();
    return api;
   }
   const current={anchor:now(),ms,n:immediate?0:1,first:immediate?0:1,onStep};
   grid=current;
   if(immediate){
    current.n=1;
    onStep({n:0,skipped:0,nextAt:current.anchor+current.ms});
    if(grid!==current||pending!==null)return api;
   }
   schedule();
   return api;
  },
  stop(){
   if(pending!==null)clearTimer(pending);
   pending=null;grid=null;
  },
  /**
   * Runs the pending step now if it is due within toleranceMs (another clock on the
   * same grid instant fired first). Returns true when it ran. Keeps a defined order
   * for steps that share an instant: the Root Arp step before the Game Arp step.
   */
  runDue(toleranceMs=1){
   if(!grid||pending===null)return false;
   if(grid.anchor+grid.n*grid.ms>now()+toleranceMs)return false;
   clearTimer(pending);
   fire();
   return true;
  },
  /**
   * Milliseconds from now to this grid's first step at least minDelayMs away,
   * never before its first step; null when stopped. Another clock started with
   * this delay steps in phase with this one (arps ↔ drums).
   */
  delayToGrid(minDelayMs=0){
   if(!grid)return null;
   return Math.max(0,nextStepAt(grid,now()+minDelayMs).at-now());
  },
  /**
   * The next step: {n, at}. n is the number onStep will report for it; at is when
   * (on the now() clock) it is due. null when stopped.
   */
  peek(){
   if(!grid)return null;
   return {n:grid.n-grid.first,at:grid.anchor+grid.n*grid.ms};
  },
  /**
   * Moves the running grid: step 0 (as onStep counts) is due at firstAt and steps
   * are ms apart. The step count is kept, so the next step keeps its number and
   * moves to its place on the new grid (a step now in the past runs at once; whole
   * passed steps are skipped, as after a stall). For an outside tempo (MIDI clock).
   * Returns false when stopped.
   */
  retime({ms,firstAt}){
   if(!(ms>0))throw new RangeError('grid timer interval must be positive');
   if(!Number.isFinite(firstAt))throw new RangeError('grid timer first step time must be a number');
   if(!grid)return false;
   grid.ms=ms;
   grid.anchor=firstAt-grid.first*ms;
   if(pending!==null){clearTimer(pending);schedule()}
   return true;
  },
  /** The current step length in milliseconds; null when stopped. */
  get ms(){return grid?grid.ms:null},
  get running(){return grid!==null}
 };
 return api;
}
