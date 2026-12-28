import test from 'node:test';
import assert from 'node:assert/strict';
import {createMissedBlocksLog} from '../src/missed-blocks-log.js';

const BLOCK_MS=128/48,BLOCKS=128;
/** A log fed one engine report per call: `missed` and `silent` blocks out of 128, 341 ms after the last. */
function harness(options){
 const s={at:0,page:'fx',lines:[],asked:[]};
 let stats={blocks:0,missingBlocks:0,silentBlocks:0};
 const log=createMissedBlocksLog({now:()=>s.at,page:()=>s.page,trace:(type,d)=>s.lines.push({type,...d}),
  context:(from,to)=>{s.asked.push([from,to]);return {stalls:'kept'}},...options});
 const report=(missed=0,silent=0)=>{s.at+=BLOCKS*BLOCK_MS;
  stats={blocks:stats.blocks+BLOCKS,missingBlocks:stats.missingBlocks+missed,silentBlocks:stats.silentBlocks+silent};log.report(stats,BLOCK_MS)};
 return {s,log,report,restart(){stats={blocks:0,missingBlocks:0,silentBlocks:0}}};
}

test('misses close together are one run, logged when it is quiet again, with what was going on',()=>{
 const {s,log,report}=harness();
 report();report(3,2);report();report(5,5);
 assert.equal(s.lines.length,0,'the run is still open');
 assert.equal(log.stats().open,true);
 report();report();report();
 assert.equal(s.lines.length,1);
 const [line]=s.lines;
 assert.equal(line.type,'missed-blocks');
 assert.deepEqual([line.missed,line.silent,line.lostMs,line.pages,line.stalls],[8,7,Math.round(8*BLOCK_MS),['fx'],'kept']);
 assert.equal(s.asked.length,1);
 assert.ok(s.asked[0][0]<s.asked[0][1]);
 report();report();report();
 assert.equal(s.lines.length,1,'quiet: nothing more');
});

test('a run says which workers were late, and the longest block and audio-thread wait, the quiet end included',()=>{
 const lines=[];
 let at=0,stats={blocks:0,missingBlocks:0,silentBlocks:0,lateBlocks:[0,0,0]};
 const log=createMissedBlocksLog({now:()=>at,trace:(_type,line)=>lines.push(line)});
 const report=(late,slowestMs,callGapMaxMs)=>{
  at+=BLOCKS*BLOCK_MS;
  const missed=Math.max(...late);
  stats={blocks:stats.blocks+BLOCKS,missingBlocks:stats.missingBlocks+missed,silentBlocks:stats.silentBlocks+missed,
   lateBlocks:stats.lateBlocks.map((count,worker)=>count+late[worker]),slowestMs,callGapMaxMs};
  log.report(stats,BLOCK_MS);
 };
 // What came before the run is not in it.
 report([9,9,9],[90,90,90],90);report([0,0,0],[80,80,80],80);
 report([0,4,1],[1,2,1],9);report([0,0,0],[1,33.333,1],10);report([0,0,0],[1,1,1],8);report([0,0,0],[1,1,1],8);
 assert.equal(lines.length,1);
 assert.deepEqual([lines[0].lateBlocks,lines[0].slowestMs,lines[0].callGapMaxMs],[[0,4,1],[1,33.3,1],10]);
});

test('each page has its own share, so one that pops stands out',()=>{
 const {s,log,report}=harness();
 report();
 s.page='voice';report();report();
 s.page='fx';report(64,64);report(0);
 const {byPage,share}=log.stats();
 assert.deepEqual(byPage.voice,{blocks:256,missed:0,silent:0,share:0});
 assert.deepEqual(byPage.fx,{blocks:256,missed:64,silent:64,share:0.25});
 assert.equal(share,0.125);
});

test('trouble that does not stop is logged as it goes',()=>{
 const {s,report}=harness({maxReports:4});
 report();
 for(let i=0;i<8;i++)report(1);
 assert.equal(s.lines.length,2);
});

test('a new engine starts its counters again: no miss is made up, and the open run is logged',()=>{
 const {s,log,report,restart}=harness();
 report();report(4);
 restart();report(2);
 assert.equal(s.lines.length,1);
 assert.equal(log.stats().missed,4);
 report(1);log.reset();
 assert.equal(s.lines.length,2);
 report(9);
 assert.equal(log.stats().missed,5,'the first report after a reset only sets the starting point');
});

test('without threaded render there is nothing to report',()=>{
 const {s,log}=harness();
 log.report(null,BLOCK_MS);log.report(null,BLOCK_MS);
 assert.deepEqual([s.lines.length,log.stats().blocks,log.stats().share],[0,0,0]);
});

test('only the newest runs are kept, and a failing context does not lose the run',()=>{
 const {log,report}=harness({keep:2,quietReports:1,context(){throw new Error('x')}});
 report();
 for(let i=1;i<=3;i++){report(i);report()}
 assert.deepEqual(log.stats().recent.map(run=>run.missed),[2,3]);
 assert.equal(log.stats().runs,3);
});
