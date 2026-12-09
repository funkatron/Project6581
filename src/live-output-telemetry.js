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
