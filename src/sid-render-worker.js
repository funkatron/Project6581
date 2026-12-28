// Opt-in threaded SID render worker (see sid-thread-mix.js). Clocks one range
// of the six native chips per numbered block requested by the AudioWorklet and
// returns that range's int32 bus accumulators and chip peaks, over shared
// memory (`ring` and `index` in the init message) or a MessagePort (`port`).
import {applyThreadOps,readBusAccumulators,BUS_COUNT,THREAD_BLOCK_FRAMES,THREAD_CHIP_COUNT} from './sid-thread-mix.js?v=__BUILD_ID__';
import {warmUpEngine} from './sid-engine-warmup.js?v=__BUILD_ID__';
import {ringForWorker} from './sid-shared-ring.js?v=__BUILD_ID__';

const wasi={fd_write:()=>0,fd_close:()=>0,fd_seek:()=>0,proc_exit:()=>0,environ_sizes_get:()=>0,environ_get:()=>0,args_sizes_get:()=>0,args_get:()=>0};
let started=false;
self.onmessage=async({data})=>{
 if(data?.type!=='init'||started)return;
 started=true;
 const {bytes,model,sampleRate,first,count,port,ring,index}=data;
 try{
  const imports={wasi_snapshot_preview1:wasi,env:{}};
  const {module,instance}=await WebAssembly.instantiate(bytes,imports);
  const start=engine=>{
   engine._initialize?.();
   if(!engine.sid_init(model,sampleRate))throw Error('SID initialization failed in render worker');
  };
  const e=instance.exports;
  if(typeof e.sid_render_range!=='function'||typeof e.sid_bus_acc_ptr!=='function')throw Error('SID engine lacks threaded render exports');
  const throwaway=(await WebAssembly.instantiate(module,imports)).exports;
  start(throwaway);
  warmUpEngine(throwaway,first,count);
  start(e);
  /** Renders one block and returns how long it took, in ms. */
  const renderBlock=ops=>{
   const startedAt=performance.now();
   applyThreadOps(e,ops);
   if(e.sid_render_range(first,count,THREAD_BLOCK_FRAMES)!==THREAD_BLOCK_FRAMES)throw Error('Render worker block failed');
   return performance.now()-startedAt;
  };
  const chipPeaks=()=>new Float32Array(e.memory.buffer,e.sid_chip_peaks_ptr(),THREAD_CHIP_COUNT).subarray(first,first+count);
  if(ring){
   const blocks=ringForWorker(ring,index);
   self.postMessage({type:'ready'});
   // This loop never returns to the event loop: after 'ready' the worker gets no more messages.
   try{
    const acc=new Int32Array(BUS_COUNT*THREAD_BLOCK_FRAMES);
    for(let block=blocks.next();block;block=blocks.next()){
     const tookMs=renderBlock(block.ops);
     blocks.finish(block.b,readBusAccumulators(e,THREAD_BLOCK_FRAMES,acc),chipPeaks(),tookMs);
    }
   }catch(error){blocks.fail();throw error}
   return;
  }
  port.onmessage=({data:request})=>{
   try{
    const tookMs=renderBlock(request.ops??[]);
    const acc=readBusAccumulators(e,THREAD_BLOCK_FRAMES);
    const peaks=new Float32Array(chipPeaks());
    port.postMessage({b:request.b,acc,peaks,tookMs},[acc.buffer,peaks.buffer]);
   }catch(error){port.postMessage({type:'error',message:String(error?.message??error)})}
  };
  self.postMessage({type:'ready'});
 }catch(error){self.postMessage({type:'error',message:String(error?.message??error)})}
};
