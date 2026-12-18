// Session-local opt-in timing. No clock reads when measurement is idle.
let active=null,quiet=false;
export function setVisualPause(value){quiet=Boolean(value)}
export function visualPaused(){return quiet}
export function beginVisualMeasurement(){active={};return active}
export function endVisualMeasurement(){active=null}
export function timeVisualWork(name,run){
 if(!active)return run();
 const start=performance.now();
 try{return run()}finally{
  if(active){
   const elapsed=performance.now()-start;
   const stat=active[name]??={calls:0,totalMs:0,maxMs:0};
   stat.calls++;stat.totalMs+=elapsed;stat.maxMs=Math.max(stat.maxMs,elapsed);
  }
 }
}
// Threaded render counters are cumulative since engine start; a measurement
// reports its own window. Null when either snapshot is missing or the engine
// restarted in between (counters went backwards).
export function threadStatsWindow(start,end){
 if(!start||!end||end.blocks<start.blocks||end.missingBlocks<start.missingBlocks)return null;
 return {blocks:end.blocks-start.blocks,missingBlocks:end.missingBlocks-start.missingBlocks};
}
