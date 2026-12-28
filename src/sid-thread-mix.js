// Opt-in threaded SID render (diagnostics, session-only).
//
// One AudioWorklet stays the only clock. Render workers each clock a range of
// the six native chips (sid_render_range) and return their int32 bus
// accumulators for a numbered 128-frame block. The worklet mixes block n from
// every worker when it renders block n, with the same divisor, clamp and stem
// scale as native sid_render, so the output matches the single-thread path
// sample for sample. Register writes made during block n are sent with the
// request for block n+lead and applied by every worker before it renders that
// block, so the cost is a fixed latency of `lead` blocks, never drift.
//
// When a worker is late, the worklet plays silence and mixes the same block on
// its next call. Skipping the block instead made a short stall into a long gap:
// the worker still had to render every skipped block before a new one could be
// on time. Register writes go out with the next request, so notes after a wait
// have the same latency as before it.
//
// The requests and results travel by shared memory where the page is
// cross-origin isolated (sid-shared-ring.js), otherwise by MessagePort.
//
// Loaded into the AudioWorklet with addModule (sets globalThis.project6581ThreadMix)
// and imported by the render worker and tests.

export const THREAD_CHIP_COUNT=6;
export const THREAD_BLOCK_FRAMES=128;
export const DEFAULT_THREAD_RANGES=Object.freeze([[0,2],[2,2],[4,2]]);
// Worker layouts: 3 workers x 2 chips (default) or 6 workers x 1 chip (half the
// load per worker, for CPUs where a two-chip block nears the budget).
export const THREAD_LAYOUTS=Object.freeze({3:DEFAULT_THREAD_RANGES,6:Object.freeze([[0,1],[1,1],[2,1],[3,1],[4,1],[5,1]])});
export const DEFAULT_THREAD_LEAD_BLOCKS=8;
// Render-ahead choices: 8 blocks (21.3 ms at 48 kHz) or 4 blocks (10.7 ms).
export const THREAD_LEAD_CHOICES=Object.freeze([8,4]);
// Flat op stream: [code, args...]. Every worker applies every op so all
// instances keep identical register and configuration state.
export const OP={write:0,chipModel:1,pan:2,gain:3,mute:4,reset:5,init:6,level:7};
const OP_ARGS=[2,2,2,2,2,0,2,2];
// Native layout: keys L, keys R, drums L, drums R; one int32 per frame each.
export const BUS_COUNT=4;
const STEM_SCALE=Math.fround(1/(THREAD_CHIP_COUNT*32768));

export function threadLatencyMs(leadBlocks,sampleRate){
 return leadBlocks*THREAD_BLOCK_FRAMES*1000/sampleRate;
}

// Applies an op stream to a native instance. Returns the count applied; throws
// on a malformed stream so a worker reports it rather than desynchronizing.
export function applyThreadOps(e,ops){
 let i=0,count=0;
 while(i<ops.length){
  const code=ops[i],args=OP_ARGS[code];
  if(args===undefined||i+1+args>ops.length)throw Error('Malformed SID thread op at '+i);
  const a=ops[i+1],b=ops[i+2];
  if(code===OP.write)e.sid_write(a,b);
  else if(code===OP.chipModel)e.sid_set_chip_model(a,b);
  else if(code===OP.pan)e.sid_set_pan(a,b);
  else if(code===OP.gain)e.sid_set_chip_gain(a,b);
  else if(code===OP.mute)e.sid_set_chip_mute(a,b);
  else if(code===OP.level)e.sid_set_chip_level?.(a,b);
  else if(code===OP.reset)e.sid_reset();
  else if(code===OP.init){if(!e.sid_init(a,b))throw Error('SID reinitialization failed in render worker')}
  i+=1+args;count++;
 }
 return count;
}

// How much of an op stream fits in `limit` numbers without cutting an op in two.
export function wholeOpsLength(ops,limit){
 if(ops.length<=limit)return ops.length;
 let length=0;
 for(;;){
  const args=OP_ARGS[ops[length]];
  if(args===undefined)throw Error('Malformed SID thread op at '+length);
  if(length+1+args>limit)return length;
  length+=1+args;
 }
}

// Copies one instance's bus accumulators into a block-sized Int32Array.
export function readBusAccumulators(e,frames,target=new Int32Array(BUS_COUNT*frames)){
 for(let bus=0;bus<BUS_COUNT;bus++)
  target.set(new Int32Array(e.memory.buffer,e.sid_bus_acc_ptr(bus),frames),bus*frames);
 return target;
}

// Mirrors the finalize loop of native sid_render: integer bus sums, truncating
// division by the chip count, int16 clamp, float32 stem scale.
export function mixBusAccumulators(sums,frames,pcm,keys,drums){
 for(let i=0;i<frames;i++){
  const kl=sums[i],kr=sums[frames+i],dl=sums[2*frames+i],dr=sums[3*frames+i];
  pcm[i*2]=Math.max(-32768,Math.min(32767,Math.trunc((kl+dl)/THREAD_CHIP_COUNT)));
  pcm[i*2+1]=Math.max(-32768,Math.min(32767,Math.trunc((kr+dr)/THREAD_CHIP_COUNT)));
  keys[i*2]=Math.fround(kl)*STEM_SCALE;keys[i*2+1]=Math.fround(kr)*STEM_SCALE;
  drums[i*2]=Math.fround(dl)*STEM_SCALE;drums[i*2+1]=Math.fround(dr)*STEM_SCALE;
 }
}

// Requests and results over one MessagePort per worker, with the methods of
// ringForWorklet (sid-shared-ring.js).
function messageLink(ports,{onError}){
 const results=ports.map(()=>new Map()),slowestMs=ports.map(()=>0);
 let failures=0,closed=false;
 ports.forEach((port,index)=>{
  port.onmessage=({data})=>{
   if(closed)return;
   if(data?.type==='error'){failures++;onError(String(data.message));return}
   if(!Number.isInteger(data?.b))return;
   results[index].set(data.b,data);
   slowestMs[index]=Math.max(slowestMs[index],data.tookMs??0);
  };
 });
 return {
  request(b,ops){for(const port of ports)port.postMessage({b,ops});return []},
  result(worker,b){
   const result=results[worker].get(b)??null;
   results[worker].delete(b);
   return result;
  },
  has:(worker,b)=>results[worker].has(b),
  takeSlowestMs(worker){const ms=slowestMs[worker];slowestMs[worker]=0;return ms},
  failures:()=>failures,
  close(){closed=true;for(const port of ports){port.onmessage=null;try{port.close()}catch{}}},
 };
}

// Stand-in for the native exports inside the worklet. The processor keeps its
// own instance (`local`) for validation and its output memory; rendering is
// delegated to the workers behind `ring` (ringForWorklet) or `ports` (one per range).
export function createThreadedExports({local,ring=null,ports=null,ranges=DEFAULT_THREAD_RANGES,lead=DEFAULT_THREAD_LEAD_BLOCKS,onError=()=>{},now=()=>Date.now()}){
 if(!ring&&(!Array.isArray(ports)||ports.length!==ranges.length||!ports.length))throw Error('One render worker per chip range is required');
 if(!Number.isInteger(lead)||lead<1||lead>64)throw Error('Invalid render lead');
 const covered=new Set();
 for(const [first,count] of ranges)for(let c=first;c<first+count;c++){
  if(c<0||c>=THREAD_CHIP_COUNT||covered.has(c))throw Error('Chip ranges must cover each chip once');
  covered.add(c);
 }
 if(covered.size!==THREAD_CHIP_COUNT)throw Error('Chip ranges must cover all six chips');
 let pending=[],next=0,closed=false;
 // blocks: calls of sid_render. missingBlocks: the calls that played silence, waiting for a worker;
 // silentBlocks is the same number, kept for the missed-blocks log and older bundles.
 // lateBlocks: the missing blocks each worker had not finished; more than one worker can be late for a block.
 const stats={lead,workers:ranges.length,blocks:0,missingBlocks:0,silentBlocks:0},lateBlocks=ranges.map(()=>0);
 // The longest time between two calls of sid_render since the last report (whole ms: an AudioWorklet has only Date).
 let lastCallAt=null,callGapMaxMs=0;
 const sums=new Int32Array(BUS_COUNT*THREAD_BLOCK_FRAMES);
 const link=ring??messageLink(ports,{onError});
 for(let b=0;b<lead;b++)link.request(b,[]);
 const op=(...args)=>{pending.push(...args)};
 const view=(Type,ptr,length)=>new Type(local.memory.buffer,ptr,length);
 return {
  threaded:true,
  memory:local.memory,
  sid_init(model,rate){const ok=local.sid_init(model,rate);if(ok)op(OP.init,model,rate);return ok},
  sid_init_stage:()=>local.sid_init_stage?.(),
  sid_init_error:()=>local.sid_init_error?.(),
  sid_write(register,value){if(register>=0)op(OP.write,register,value)},
  sid_set_chip_model(chip,model){const ok=local.sid_set_chip_model(chip,model);if(ok)op(OP.chipModel,chip,model);return ok},
  sid_set_pan(chip,pan){local.sid_set_pan(chip,pan);op(OP.pan,chip,pan)},
  sid_set_chip_gain(chip,db){local.sid_set_chip_gain(chip,db);op(OP.gain,chip,db)},
  sid_set_chip_mute(chip,muted){local.sid_set_chip_mute(chip,muted);op(OP.mute,chip,muted)},
  sid_set_chip_level(chip,permille){local.sid_set_chip_level?.(chip,permille);op(OP.level,chip,permille)},
  sid_reset(){local.sid_reset();op(OP.reset)},
  // Reduced-chip diagnostics stay on the single-thread path.
  sid_set_diagnostic_chip_count:count=>count===THREAD_CHIP_COUNT?count:0,
  sid_pcm_ptr:()=>local.sid_pcm_ptr(),
  sid_keys_pcm_ptr:()=>local.sid_keys_pcm_ptr(),
  sid_drums_pcm_ptr:()=>local.sid_drums_pcm_ptr(),
  sid_chip_peaks_ptr:()=>local.sid_chip_peaks_ptr(),
  sid_render(frames){
   if(closed||frames!==THREAD_BLOCK_FRAMES)return 0;
   const calledAt=now();
   if(lastCallAt!==null)callGapMaxMs=Math.max(callGapMaxMs,calledAt-lastCallAt);
   lastCallAt=calledAt;
   let ready=true;
   for(let worker=0;worker<ranges.length;worker++)if(!link.has(worker,next)){ready=false;lateBlocks[worker]++}
   sums.fill(0);
   const peaks=view(Float32Array,local.sid_chip_peaks_ptr(),THREAD_CHIP_COUNT);
   if(ready){
    // What did not fit goes first in the next block.
    pending=link.request(next+lead,pending);
    ranges.forEach(([first,count],index)=>{
     const result=link.result(index,next);
     for(let i=0;i<sums.length;i++)sums[i]+=result.acc[i];
     for(let c=0;c<count;c++)peaks[first+c]=result.peaks[c];
    });
   }else{
    stats.missingBlocks++;stats.silentBlocks++;
    for(let c=0;c<THREAD_CHIP_COUNT;c++)peaks[c]*=0.85;
   }
   mixBusAccumulators(sums,frames,view(Int16Array,local.sid_pcm_ptr(),frames*2),
    view(Float32Array,local.sid_keys_pcm_ptr(),frames*2),view(Float32Array,local.sid_drums_pcm_ptr(),frames*2));
   if(ready)next++;
   stats.blocks++;
   return frames;
  },
  /** Totals since the start; slowestMs (each worker's longest block) and callGapMaxMs are since the last call. */
  threadStats(){
   const report={...stats,workerErrors:link.failures(),lateBlocks:[...lateBlocks],
    slowestMs:ranges.map((_,worker)=>link.takeSlowestMs(worker)),callGapMaxMs};
   callGapMaxMs=0;
   return report;
  },
  close(){closed=true;link.close()},
 };
}

globalThis.project6581ThreadMix={createThreadedExports,DEFAULT_THREAD_RANGES,DEFAULT_THREAD_LEAD_BLOCKS};
