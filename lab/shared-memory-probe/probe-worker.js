// Worker for lab/shared-memory-probe. One of three jobs, set by its first message.
self.onmessage=({data})=>{
 if(data.type==='hello'){self.postMessage({type:'ready'});return}
 if(data.type==='messages'){
  // Answer each numbered message from the worklet, on the port the two share.
  data.port.onmessage=event=>data.port.postMessage(event.data);
  self.postMessage({type:'ready'});
  return;
 }
 if(data.type==='shared'){
  // cells: [0] requests sent, [1] requests answered, [2] 1 = stop. at[0]: when the last one was answered.
  const cells=new Int32Array(data.buffer,0,4),at=new Float64Array(data.buffer,16,1);
  self.postMessage({type:'ready'});
  let seen=0;
  while(Atomics.load(cells,2)===0){
   Atomics.wait(cells,0,seen,1000);
   seen=Atomics.load(cells,0);
   at[0]=Date.now();
   Atomics.store(cells,1,seen);
  }
  self.postMessage({type:'stopped'});
 }
};
