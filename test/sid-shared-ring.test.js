import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setImmediate} from 'node:timers';
import {Worker} from 'node:worker_threads';
import {createSharedRing,ringForWorklet,ringForWorker,RING_SLOTS,OPS_PER_SLOT} from '../src/sid-shared-ring.js';
import {applyThreadOps,OP,THREAD_LAYOUTS} from '../src/sid-thread-mix.js';

const ACC_LENGTH=512;
const accFor=(worker,b)=>Int32Array.from({length:ACC_LENGTH},(_,i)=>(worker+1)*1000000-b*1000-i);
const peaksFor=(worker,b,count)=>Float32Array.from({length:count},(_,chip)=>worker+chip/8+b/1024);

function ringWithWorkers(ranges){
 const shared=createSharedRing(ranges);
 return {worklet:ringForWorklet(shared),workers:ranges.map((_,index)=>ringForWorker(shared,index))};
}

for(const [name,ranges] of Object.entries(THREAD_LAYOUTS)){
 test(`ops and results come back unchanged over 200 blocks (${name} workers)`,()=>{
  const {worklet,workers}=ringWithWorkers(ranges);
  for(let b=0;b<200;b++){
   const ops=Array.from({length:b%5},(_,i)=>[OP.write,i,b]).flat();
   assert.equal(worklet.request(b,ops).length,0);
   assert.ok(workers.every((_,index)=>!worklet.has(index,b)));
   workers.forEach((worker,index)=>{
    assert.equal(worklet.result(index,b),null,'no result before the worker is finished');
    const job=worker.next();
    assert.equal(job.b,b);assert.deepEqual(Array.from(job.ops),ops);
    worker.finish(b,accFor(index,b),peaksFor(index,b,ranges[index][1]));
   });
   assert.ok(workers.every((_,index)=>worklet.has(index,b)));
   ranges.forEach(([,count],index)=>{
    const result=worklet.result(index,b);
    assert.deepEqual(result.acc,accFor(index,b));
    assert.deepEqual(Array.from(result.peaks.subarray(0,count)),Array.from(peaksFor(index,b,count)));
   });
  }
 });
}

test('several blocks wait in the ring and are rendered in order',()=>{
 const {worklet,workers:[worker]}=ringWithWorkers([[0,6]]);
 for(let b=0;b<8;b++)worklet.request(b,[OP.write,b,1]);
 for(let b=0;b<8;b++){
  const job=worker.next();
  assert.deepEqual([job.b,...job.ops],[b,OP.write,b,1]);
  worker.finish(b,accFor(0,b),peaksFor(0,b,6));
 }
 for(let b=0;b<8;b++)assert.deepEqual(worklet.result(0,b).acc,accFor(0,b));
});

test('each worker\'s longest block is kept until it is read',()=>{
 const {worklet,workers}=ringWithWorkers([[0,3],[3,3]]);
 [1.5,7.25,2].forEach((tookMs,b)=>{
  worklet.request(b,[]);
  workers[1].finish(workers[1].next().b,accFor(1,b),peaksFor(1,b,3),tookMs);
 });
 assert.deepEqual([worklet.takeSlowestMs(0),worklet.takeSlowestMs(1)],[0,7.25]);
 assert.equal(worklet.takeSlowestMs(1),0,'reading starts it again');
});

test('an op value with a fraction survives',()=>{
 const {worklet,workers:[worker]}=ringWithWorkers([[0,6]]);
 worklet.request(0,[OP.gain,2,-3.5]);
 assert.deepEqual(Array.from(worker.next().ops),[OP.gain,2,-3.5]);
});

test('ops over the limit move to the next blocks, in order and whole',()=>{
 const {worklet,workers:[worker]}=ringWithWorkers([[0,6]]);
 // Ops of one and of three numbers, so the limit falls inside an op.
 const count=OPS_PER_SLOT;
 let pending=[OP.reset];
 for(let i=0;i<count;i++)pending.push(OP.write,i%192,i%251);
 const expected=[['reset'],...Array.from({length:count},(_,i)=>[i%192,i%251])],seen=[];
 const engine={sid_write:(register,value)=>seen.push([register,value]),sid_reset:()=>seen.push(['reset'])};
 let blocks=0;
 while(pending.length){
  pending=worklet.request(blocks,pending);
  const {b,ops}=worker.next();
  assert.ok(ops.length>0&&ops.length<=OPS_PER_SLOT);
  // Throws on an op cut in two.
  applyThreadOps(engine,ops);
  worker.finish(b,accFor(0,b),peaksFor(0,b,6));
  blocks++;
 }
 assert.ok(blocks>1,'the ops must not fit in one block');
 assert.deepEqual(seen,expected);
});

test('ops that fill a block exactly all go in it',()=>{
 const {worklet,workers:[worker]}=ringWithWorkers([[0,6]]);
 const ops=[OP.reset,...Array.from({length:(OPS_PER_SLOT-1)/3},()=>[OP.write,1,2]).flat()];
 assert.equal(ops.length,OPS_PER_SLOT);
 assert.equal(worklet.request(0,ops).length,0);
 assert.equal(worker.next().ops.length,OPS_PER_SLOT);
});

test('each worker\'s blocks are finished on their own',()=>{
 const {worklet,workers:[quick,slow]}=ringWithWorkers([[0,3],[3,3]]);
 const render=(worker,index)=>{const {b}=worker.next();worker.finish(b,accFor(index,b),peaksFor(index,b,3))};
 worklet.request(0,[]);worklet.request(1,[]);
 render(quick,0);render(quick,0);
 const finished=()=>[0,1].map(worker=>[worklet.has(worker,0),worklet.has(worker,1)]);
 assert.deepEqual(finished(),[[true,true],[false,false]]);
 render(slow,1);
 assert.deepEqual(finished(),[[true,true],[true,false]]);
});

test('a failed worker is counted, and its blocks are never finished',()=>{
 const {worklet,workers:[running,failed]}=ringWithWorkers([[0,3],[3,3]]);
 assert.equal(worklet.failures(),0);
 failed.fail();
 assert.equal(worklet.failures(),1);
 worklet.request(0,[]);running.next();running.finish(0,accFor(0,0),peaksFor(0,0,3));
 assert.deepEqual([worklet.has(0,0),worklet.has(1,0)],[true,false]);
});

test('a worker index outside the chip ranges is refused',()=>{
 assert.throws(()=>ringForWorker(createSharedRing([[0,6]]),1),/index/);
});

test('a real worker thread renders blocks across the ring, and close() ends its wait',async t=>{
 const shared=createSharedRing([[0,6]]),worklet=ringForWorklet(shared);
 const source=`
  const {parentPort,workerData}=require('node:worker_threads');
  import(workerData.module).then(({ringForWorker})=>{
   const ring=ringForWorker(workerData.shared,0);
   let job,blocks=0;
   while((job=ring.next())){
    ring.finish(job.b,new Int32Array(${ACC_LENGTH}).fill(job.ops[2]),new Float32Array(6));
    blocks++;
   }
   parentPort.postMessage(blocks);
  });`;
 const worker=new Worker(source,{eval:true,workerData:{module:new URL('../src/sid-shared-ring.js',import.meta.url).href,shared}});
 t.after(()=>worker.terminate());
 const finished=once(worker,'message');
 const blocks=RING_SLOTS*3;
 for(let b=0;b<blocks;b++){
  worklet.request(b,[OP.write,0,b*7]);
  let result;
  while(!(result=worklet.result(0,b)))await new Promise(resolve=>setImmediate(resolve));
  assert.ok(result.acc.every(value=>value===b*7),`block ${b}`);
 }
 worklet.close();
 assert.deepEqual(await finished,[blocks]);
});
