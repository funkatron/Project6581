/* global registerProcessor, AudioWorkletProcessor, currentFrame, sampleRate */
// Audio side of lab/shared-memory-probe. Each block it asks the worker for one answer, when the last
// one is in, and keeps the longest wait. Waits are wall-clock time (Date.now(), 1 ms steps), taken when
// the answer arrives: blocks come in bursts, so counting blocks would measure the burst, not the wait.
class ProbeProcessor extends AudioWorkletProcessor{
 constructor(options){
  super();
  const buffer=options.processorOptions?.buffer;
  // The memory arrives with the node (WebKit 237144: sent by message, Safari gave the worklet a copy).
  this.cells=buffer?new Int32Array(buffer,0,4):null;
  this.at=buffer?new Float64Array(buffer,16,1):null;
  this.mode='idle';this.port2=null;
  this.sent=0;this.answered=0;this.sentAt=0;this.answeredAt=0;this.longest=0;this.count=0;this.skipUntil=0;
  this.port.onmessage=({data})=>{
   if(data.type==='start'){
    this.mode=data.mode;this.sent=0;this.answered=0;this.longest=0;this.count=0;
    // The first half second is start-up, not the thing measured.
    this.skipUntil=currentFrame+sampleRate/2;
    if(data.port){this.port2=data.port;this.port2.onmessage=event=>{this.answered=event.data;this.answeredAt=Date.now()}}
   }
   if(data.type==='stop'){
    this.port.postMessage({type:'result',mode:this.mode,longestMs:this.longest,answers:this.count});
    this.mode='idle';
   }
  };
 }
 process(){
  if(this.mode==='idle')return true;
  if(this.mode==='shared'){this.answered=Atomics.load(this.cells,1);this.answeredAt=this.at[0]}
  if(this.sent>0&&this.answered<this.sent){
   // Still waiting: the wait so far counts, so an answer that never comes shows as a long wait.
   if(currentFrame>=this.skipUntil)this.longest=Math.max(this.longest,Date.now()-this.sentAt);
   return true;
  }
  if(this.sent>0){
   if(currentFrame>=this.skipUntil)this.longest=Math.max(this.longest,this.answeredAt-this.sentAt);
   this.count++;
  }
  this.sent++;this.sentAt=Date.now();
  if(this.mode==='shared'){Atomics.store(this.cells,0,this.sent);Atomics.notify(this.cells,0)}
  else this.port2.postMessage(this.sent);
  return true;
 }
}
registerProcessor('shared-memory-probe',ProbeProcessor);
