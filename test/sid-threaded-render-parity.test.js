import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createThreadedExports,applyThreadOps,readBusAccumulators,THREAD_LAYOUTS} from '../src/sid-thread-mix.js';
import {createSharedRing,ringForWorklet,ringForWorker} from '../src/sid-shared-ring.js';

const wasmPath=new URL('../dist/residfp.wasm',import.meta.url);
const imports={wasi_snapshot_preview1:{fd_write:()=>0,fd_close:()=>0,fd_seek:()=>0,proc_exit:()=>0},env:{}};

async function instance(bytes,model){
 const {instance:i}=await WebAssembly.instantiate(bytes,imports);
 const e=i.exports;e._initialize?.();
 assert.equal(e.sid_init(model,48000),1);
 return e;
}

// In-process stand-ins for sid-render-worker.js: same op handling and copies,
// delivered synchronously, over ports or over the shared ring.
function renderBlock(e,[first,count],ops){
 applyThreadOps(e,ops);
 assert.equal(e.sid_render_range(first,count,128),128);
 const acc=readBusAccumulators(e,128);
 const peaks=new Float32Array(new Float32Array(e.memory.buffer,e.sid_chip_peaks_ptr(),6).subarray(first,first+count));
 return {acc,peaks};
}
const links={
 messages:(engines,ranges)=>({ports:ranges.map((range,index)=>{
  const port={onmessage:null,postMessage:({b,ops})=>port.onmessage?.({data:{b,...renderBlock(engines[index],range,ops)}}),close(){}};
  return port;
 })}),
 'shared memory':(engines,ranges)=>{
  const shared=createSharedRing(ranges),ring=ringForWorklet(shared),workers=ranges.map((_,index)=>ringForWorker(shared,index));
  return {ring:{...ring,request(b,ops){
   const rest=ring.request(b,ops);
   workers.forEach((worker,index)=>{
    const block=worker.next(),{acc,peaks}=renderBlock(engines[index],ranges[index],block.ops);
    worker.finish(block.b,acc,peaks);
   });
   return rest;
  }}};
 },
};

function snapshot(e){
 return {
  pcm:Array.from(new Int16Array(e.memory.buffer,e.sid_pcm_ptr(),256)),
  keys:Array.from(new Float32Array(e.memory.buffer,e.sid_keys_pcm_ptr(),256)),
  drums:Array.from(new Float32Array(e.memory.buffer,e.sid_drums_pcm_ptr(),256)),
  peaks:Array.from(new Float32Array(e.memory.buffer,e.sid_chip_peaks_ptr(),6)),
 };
}

// Per-block register traffic on several chips, both buses, with pan/gain/mute changes.
function blockWrites(k){
 const ops=[];
 const note=(chip,hi,wave)=>{const r=chip*0x20;ops.push(['w',r+1,hi],['w',r+5,0x09],['w',r+6,0xa8],['w',r+4,wave])};
 if(k===0){for(let chip=0;chip<6;chip++){ops.push(['w',chip*0x20+0x18,0x1f],['w',chip*0x20+0x17,0xf1],['w',chip*0x20+0x16,0x50])}
  note(0,0x1c,0x21);note(2,0x30,0x41);note(4,0x08,0x81);ops.push(['pan',0,-60],['pan',4,70],['gain',5,6])}
 if(k===40){note(1,0x22,0x11);note(3,0x10,0x41);ops.push(['mute',2,1])}
 if(k===80){note(5,0x40,0x21);ops.push(['w',0x04,0x20],['mute',2,0],['pan',1,35])}
 if(k===120){ops.push(['w',2*0x20+0x04,0x40],['w',4*0x20+0x04,0x80]);note(0,0x2a,0x41)}
 return ops;
}
function apply(e,ops){
 for(const [kind,a,b] of ops){
  if(kind==='w')e.sid_write(a,b);
  else if(kind==='pan')e.sid_set_pan(a,b);
  else if(kind==='gain')e.sid_set_chip_gain(a,b);
  else if(kind==='mute')e.sid_set_chip_mute(a,b);
 }
}

for(const [linkName,makeLink] of Object.entries(links))for(const [model,lead,workers] of [[6581,8,3],[8580,8,3],[6581,4,3],[8580,4,6]]){
 test(`threaded render matches single-thread sid_render in timing and level, differing only by dither (${model}, ${lead}-block lead, ${workers} workers, ${linkName})`,async t=>{
  if(!existsSync(wasmPath)){t.skip('dist/residfp.wasm not built (run scripts/build-residfp.sh with Emscripten)');return}
  const bytes=readFileSync(wasmPath);
  const probe=await instance(bytes,model);
  if(typeof probe.sid_render_range!=='function'){t.skip('dist/residfp.wasm predates threaded render exports');return}
  const blocks=160;
  // Reference: lead idle blocks (the workers' primed blocks), then the traffic.
  const reference=await instance(bytes,model);
  for(let i=0;i<lead;i++)reference.sid_render(128);
  const expected=[];
  for(let k=0;k<blocks;k++){apply(reference,blockWrites(k));assert.equal(reference.sid_render(128),128);expected.push(snapshot(reference))}
  const local=await instance(bytes,model);
  const ranges=THREAD_LAYOUTS[workers];
  const engines=await Promise.all(ranges.map(()=>instance(bytes,model)));
  const shim=createThreadedExports({local,...makeLink(engines,ranges),ranges,lead});
  // libresidfp shares one dither-noise index per filter model across every chip
  // in an instance, so chips in separate instances draw different dither values.
  // Accepted (no vendor patch): timing and level must match; the difference must
  // stay at dither size. A timing slip of even one block fails the bounds.
  let compared=0,diffSquares=0,signalSquares=0,maxDiff=0,stemDiffSquares=0,stemSignalSquares=0;
  const actualPcm=[];
  for(let k=0;k<blocks+lead;k++){
   if(k<blocks)apply(shim,blockWrites(k));
   assert.equal(shim.sid_render(128),128);
   if(k<lead)continue;
   const actual=snapshot(local),reference=expected[k-lead];
   for(let i=0;i<256;i++){
    const d=actual.pcm[i]-reference.pcm[i];
    diffSquares+=d*d;signalSquares+=reference.pcm[i]**2;maxDiff=Math.max(maxDiff,Math.abs(d));
    for(const stem of ['keys','drums']){
     const ds=actual[stem][i]-reference[stem][i];
     stemDiffSquares+=ds*ds;stemSignalSquares+=reference[stem][i]**2;
    }
   }
   actualPcm.push(actual.pcm);compared++;
  }
  assert.equal(compared,blocks);
  assert.ok(signalSquares>0,'reference must contain audio');
  const separationDb=10*Math.log10(signalSquares/Math.max(1,diffSquares));
  assert.ok(separationDb>=50,`difference must stay at dither level (was ${separationDb.toFixed(1)} dB below signal)`);
  assert.ok(maxDiff<=32,`largest sample difference ${maxDiff} LSB`);
  // Negative control: the same bound rejects output that is one block late.
  let slipDiff=0,slipSignal=0;
  for(let k=1;k<blocks;k++)for(let i=0;i<256;i++){const d=actualPcm[k][i]-expected[k-1].pcm[i];slipDiff+=d*d;slipSignal+=expected[k-1].pcm[i]**2}
  assert.ok(10*Math.log10(slipSignal/Math.max(1,slipDiff))<20,'a one-block timing slip must fail the dither bound');
  const stemSeparationDb=10*Math.log10(stemSignalSquares/Math.max(1e-30,stemDiffSquares));
  assert.ok(stemSeparationDb>=50,`FX stems must differ only by dither (was ${stemSeparationDb.toFixed(1)} dB below signal)`);
  const stats=shim.threadStats();
  assert.equal(stats.missingBlocks,0);assert.equal(stats.lateResults,0);
 });
}
