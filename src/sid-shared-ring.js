// Shared memory between the AudioWorklet and the SID render workers
// (agents/shared-memory-render-plan.md).
//
// In Safari a message between a worker and an AudioWorklet waits for the page's
// main thread, so a busy page makes every worker late. This ring carries the same
// traffic as those messages (register ops out, bus accumulators and chip peaks
// back) without the page taking part.
//
// Blocks are requested in order, 0, 1, 2…; block b uses slot b % RING_SLOTS. Each
// side writes a slot first and then stores its counter: the store is what makes
// the slot visible to the other side.
//
// The page makes the memory and hands it over in processorOptions, when the
// worklet node is made: sent by message, Safari gave the worklet a copy
// (WebKit 237144).
import {BUS_COUNT,THREAD_BLOCK_FRAMES,THREAD_CHIP_COUNT,wholeOpsLength} from './sid-thread-mix.js?v=__BUILD_ID__';

/**
 * Blocks the ring holds. The worklet requests a block only after mixing the one a render-ahead
 * before it, so a slot is free again long before it is reused; the longest render-ahead is 8.
 */
export const RING_SLOTS=64;
/** Numbers per block, not ops: an op is a code and its arguments. */
export const OPS_PER_SLOT=4096;
const ACC_LENGTH=BUS_COUNT*THREAD_BLOCK_FRAMES;
const RUNNING=0,CLOSED=1;
// A worker wakes this often without a request, in case close() came just before it went to sleep.
const WAIT_MS=1000;

function layout(workers){
 let bytes=0;
 const part=(Type,length)=>{
  const offset=bytes;
  bytes+=Math.ceil(length*Type.BYTES_PER_ELEMENT/8)*8;
  return {Type,offset,length};
 };
 const parts={
  requested:part(Int32Array,1),
  state:part(Int32Array,1),
  done:part(Int32Array,workers),
  failed:part(Int32Array,workers),
  slowestUs:part(Int32Array,workers),
  opCount:part(Int32Array,RING_SLOTS),
  ops:part(Float64Array,RING_SLOTS*OPS_PER_SLOT),
  acc:part(Int32Array,workers*RING_SLOTS*ACC_LENGTH),
  peaks:part(Float32Array,workers*RING_SLOTS*THREAD_CHIP_COUNT),
 };
 return {parts,bytes};
}

function viewRing(buffer,workers){
 const {parts,bytes}=layout(workers);
 if(buffer.byteLength!==bytes)throw Error('Shared ring size does not match its chip ranges');
 return Object.fromEntries(Object.entries(parts).map(([name,{Type,offset,length}])=>[name,new Type(buffer,offset,length)]));
}

const slotViews=(array,first,length)=>Array.from({length:RING_SLOTS},(_,slot)=>array.subarray((first+slot)*length,(first+slot+1)*length));
const resultViews=(ring,worker)=>{
 const acc=slotViews(ring.acc,worker*RING_SLOTS,ACC_LENGTH),peaks=slotViews(ring.peaks,worker*RING_SLOTS,THREAD_CHIP_COUNT);
 return acc.map((view,slot)=>({acc:view,peaks:peaks[slot]}));
};

export function sharedRingBytes(ranges){return layout(ranges.length).bytes}

/** The page's side: one ring for one engine, with one worker per chip range. */
export function createSharedRing(ranges){
 return {buffer:new SharedArrayBuffer(sharedRingBytes(ranges)),ranges:ranges.map(range=>[...range])};
}

/** The AudioWorklet's side. Never waits. The page may use it too, for close(). */
export function ringForWorklet({buffer,ranges}){
 const ring=viewRing(buffer,ranges.length);
 const opSlots=slotViews(ring.ops,0,OPS_PER_SLOT);
 const results=ranges.map((_,worker)=>resultViews(ring,worker));
 return {
  /** Asks every worker for block b. Returns the ops that did not fit, for the next block. */
  request(b,ops){
   const slot=b%RING_SLOTS,length=wholeOpsLength(ops,OPS_PER_SLOT),target=opSlots[slot];
   for(let i=0;i<length;i++)target[i]=ops[i];
   ring.opCount[slot]=length;
   Atomics.store(ring.requested,0,b+1);
   Atomics.notify(ring.requested,0);
   return ops.slice(length);
  },
  /** One worker's block b, or null until it is finished. A view: use it before b+RING_SLOTS is requested. */
  result(worker,b){return Atomics.load(ring.done,worker)<=b?null:results[worker][b%RING_SLOTS]},
  /** True when this worker has finished block b. */
  has(worker,b){return Atomics.load(ring.done,worker)>b},
  /** The longest this worker took over one block since the last call, in ms (missed-blocks log). */
  takeSlowestMs(worker){return Atomics.exchange(ring.slowestUs,worker,0)/1000},
  /** How many workers have failed. */
  failures(){
   let count=0;
   for(let worker=0;worker<ranges.length;worker++)count+=Atomics.load(ring.failed,worker);
   return count;
  },
  /** Ends every worker's next(). */
  close(){Atomics.store(ring.state,0,CLOSED);Atomics.notify(ring.requested,0)},
 };
}

/** One render worker's side; `index` is the place of its chip range in `ranges`. */
export function ringForWorker({buffer,ranges},index){
 if(!Number.isInteger(index)||index<0||index>=ranges.length)throw Error('Invalid render worker index');
 const ring=viewRing(buffer,ranges.length);
 const opSlots=slotViews(ring.ops,0,OPS_PER_SLOT),results=resultViews(ring,index);
 return {
  /** Blocks this thread until a block is asked for. Returns null once the ring is closed. */
  next(){
   const b=Atomics.load(ring.done,index);
   while(Atomics.load(ring.state,0)===RUNNING){
    const requested=Atomics.load(ring.requested,0);
    if(requested>b){
     const slot=b%RING_SLOTS;
     return {b,ops:opSlots[slot].subarray(0,ring.opCount[slot])};
    }
    Atomics.wait(ring.requested,0,requested,WAIT_MS);
   }
   return null;
  },
  /** Hands over block b: its bus accumulators, the peaks of this worker's chips from the first on, and how long it took. */
  finish(b,acc,peaks,tookMs=0){
   const result=results[b%RING_SLOTS],tookUs=Math.round(tookMs*1000);
   result.acc.set(acc);result.peaks.set(peaks);
   if(tookUs>Atomics.load(ring.slowestUs,index))Atomics.store(ring.slowestUs,index,tookUs);
   Atomics.store(ring.done,index,b+1);
  },
  /** This worker renders no more blocks. */
  fail(){Atomics.store(ring.failed,index,1)},
 };
}

globalThis.project6581SharedRing={ringForWorklet};
