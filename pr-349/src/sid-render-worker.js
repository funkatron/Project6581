// Opt-in threaded SID render worker (see sid-thread-mix.js). Clocks one range
// of the six native chips per numbered block requested by the AudioWorklet and
// returns that range's int32 bus accumulators and chip peaks.
import {applyThreadOps,readBusAccumulators,THREAD_BLOCK_FRAMES,THREAD_CHIP_COUNT} from './sid-thread-mix.js?v=0.105.1+20261212T123642685Z';

const wasi={fd_write:()=>0,fd_close:()=>0,fd_seek:()=>0,proc_exit:()=>0,environ_sizes_get:()=>0,environ_get:()=>0,args_sizes_get:()=>0,args_get:()=>0};
let started=false;
self.onmessage=async({data})=>{
 if(data?.type!=='init'||started)return;
 started=true;
 const {bytes,model,sampleRate,first,count,port}=data;
 try{
  const {instance}=await WebAssembly.instantiate(bytes,{wasi_snapshot_preview1:wasi,env:{}});
  const e=instance.exports;
  if(typeof e.sid_render_range!=='function'||typeof e.sid_bus_acc_ptr!=='function')throw Error('SID engine lacks threaded render exports');
  e._initialize?.();
  if(!e.sid_init(model,sampleRate))throw Error('SID initialization failed in render worker');
  port.onmessage=({data:request})=>{
   try{
    applyThreadOps(e,request.ops??[]);
    if(e.sid_render_range(first,count,THREAD_BLOCK_FRAMES)!==THREAD_BLOCK_FRAMES)throw Error('Render worker block failed');
    const acc=readBusAccumulators(e,THREAD_BLOCK_FRAMES);
    const peaks=new Float32Array(new Float32Array(e.memory.buffer,e.sid_chip_peaks_ptr(),THREAD_CHIP_COUNT).subarray(first,first+count));
    port.postMessage({b:request.b,acc,peaks},[acc.buffer,peaks.buffer]);
   }catch(error){port.postMessage({type:'error',message:String(error?.message??error)})}
  };
  self.postMessage({type:'ready'});
 }catch(error){self.postMessage({type:'error',message:String(error?.message??error)})}
};
