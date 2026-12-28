// Missed blocks (Diagnostics): with threaded render, a block whose chips do not arrive in time is
// played without them. That is a pop, or a gap when it lasts, and the dropout watch cannot see it: the
// audio clock keeps running. The engine counts them; this turns its reports (about three a second) into
// runs with a time, a page and what was going on, and into a rate per page.

const DEFAULTS=Object.freeze({keep:20,quietReports:3,maxReports:30});

const largest=(a,b)=>b.map((value,i)=>Math.max(value,a[i]??0));
const ratio=(part,whole)=>whole?+(part/whole).toFixed(4):0;

/**
 * @param {object} o
 *   now()     wall ms (performance.now timebase)
 *   page()    the open page's name
 *   trace(type, details)
 *   context(fromMs, toMs)  extra fields for a logged run (page stalls, control edits, …)
 *   keep          runs kept for stats()
 *   quietReports  reports without a miss that end a run
 *   maxReports    a run longer than this is logged and a new one starts, so constant trouble shows as it goes
 * @returns {{report(stats, blockMs), reset(), stats()}}
 *   report  takes the engine's running totals: {blocks, missingBlocks, silentBlocks, lateBlocks: one per worker},
 *           and since the report before: {slowestMs: one per worker, callGapMaxMs}
 * A logged run says what was late: `lateBlocks`, `slowestMs` and `callGapMaxMs` (docs/live-output-diagnostics.md).
 */
export function createMissedBlocksLog({now=()=>performance.now(),page=()=>null,trace=()=>{},context=()=>({}),...options}={}){
 const {keep,quietReports,maxReports}={...DEFAULTS,...options};
 let last=null,lastAt=null,run=null;
 const recent=[],byPage=new Map(),totals={runs:0,blocks:0,missed:0,silent:0,lostMs:0};
 function close(){
  if(!run)return;
  const {startedAt,fromMs,toMs,blocks,missed,silent,lostMs,pages,lateBlocks,slowestMs,callGapMaxMs}=run;
  run=null;
  totals.runs++;
  let extra={};
  try{extra=context(fromMs,toMs)??{}}catch{extra={}}
  const entry={seconds:+((toMs-fromMs)/1000).toFixed(1),missed,silent,blocks,lostMs:Math.round(lostMs),pages:[...pages],
   lateBlocks,slowestMs:slowestMs.map(ms=>+ms.toFixed(1)),callGapMaxMs,...extra};
  trace('missed-blocks',entry);
  recent.push({at:new Date(startedAt).toISOString(),...entry});
  if(recent.length>keep)recent.shift();
 }
 return {
  report(stats,blockMs){
   const at=now(),before=last,fromMs=lastAt??at;
   last=stats?{blocks:stats.blocks,missingBlocks:stats.missingBlocks,silentBlocks:stats.silentBlocks??0,lateBlocks:stats.lateBlocks??[]}:null;
   lastAt=at;
   if(!last){close();return}
   // The first report, or a new engine whose counters started again: nothing to compare with.
   if(!before||last.blocks<before.blocks)return void close();
   const blocks=last.blocks-before.blocks,missed=last.missingBlocks-before.missingBlocks,silent=last.silentBlocks-before.silentBlocks;
   const name=page()??'unknown',sum=byPage.get(name)??{blocks:0,missed:0,silent:0};
   sum.blocks+=blocks;sum.missed+=missed;sum.silent+=silent;
   byPage.set(name,sum);
   totals.blocks+=blocks;totals.missed+=missed;totals.silent+=silent;totals.lostMs+=missed*blockMs;
   if(missed>0){
    run??={startedAt:Date.now()-(at-fromMs),fromMs,toMs:at,blocks:0,missed:0,silent:0,lostMs:0,pages:new Set(),quiet:0,reports:0,
     lateBlocks:last.lateBlocks.map(()=>0),slowestMs:[],callGapMaxMs:0};
    run.quiet=0;run.toMs=at;run.missed+=missed;run.silent+=silent;run.lostMs+=missed*blockMs;run.pages.add(name);
   }else if(run)run.quiet++;
   if(!run)return;
   run.blocks+=blocks;run.reports++;
   run.lateBlocks=run.lateBlocks.map((count,worker)=>count+last.lateBlocks[worker]-(before.lateBlocks[worker]??0));
   // The quiet reports at the end of a run count too: a block that held a worker up is timed when it is done.
   run.slowestMs=largest(run.slowestMs,stats.slowestMs??[]);
   run.callGapMaxMs=Math.max(run.callGapMaxMs,stats.callGapMaxMs??0);
   if(run.quiet>=quietReports||run.reports>=maxReports)close();
  },
  /** The engine is gone: an open run is logged. */
  reset(){close();last=null;lastAt=null},
  /** Totals, the share of missed blocks per page, and the newest runs. */
  stats(){
   return {...totals,lostMs:Math.round(totals.lostMs),share:ratio(totals.missed,totals.blocks),open:Boolean(run),
    byPage:Object.fromEntries([...byPage].map(([name,sum])=>[name,{...sum,share:ratio(sum.missed,sum.blocks)}])),
    recent:recent.map(entry=>({...entry}))};
  }
 };
}
