// Side-chain tap after the master FX bus. numberOfOutputs is 0, so connecting
// it does not add a second path to the speakers. WAV capture uses this tap so
// the file matches the compressed mix. `channels` in record-start: 1 averages
// the two sides, 2 writes left, right, left, right. Frames are counted, not samples.

const toInt16=sample=>Math.round(Math.max(-1,Math.min(1,sample))*32767);

class FxTapProcessor extends AudioWorkletProcessor{
 constructor(){
  super();
  this.recording=false;
  this.recordSamples=new Int16Array(4096);
  this.recordLength=0;
  this.recordFrames=0;
  this.recordMaxFrames=0;
  this.recordChannels=1;
  this.port.onmessage=event=>{
   const type=event.data?.type;
   if(type==='record-start'){
    this.recording=true;
    this.recordFrames=0;
    this.recordLength=0;
    this.recordMaxFrames=Math.floor(sampleRate*event.data.maxSeconds);
    this.recordChannels=event.data.channels===2?2:1;
   }else if(type==='record-stop'){
    this.recording=false;
    this.flush();
    this.port.postMessage({type:'record-stopped'});
   }
  };
 }
 flush(){
  if(this.recordLength===0)return;
  const samples=this.recordSamples.subarray(0,this.recordLength).slice();
  this.recordLength=0;
  this.port.postMessage({type:'record-chunk',samples},[samples.buffer]);
 }
 process(inputs){
  const channels=inputs[0];
  const left=channels?.[0];
  if(!left||!this.recording)return true;
  const right=channels[1]||left;
  const frames=left.length;
  const allowed=Math.min(frames,Math.max(0,this.recordMaxFrames-this.recordFrames));
  let consumed=0;
  while(consumed<allowed){
   const room=(this.recordSamples.length-this.recordLength)/this.recordChannels;
   const copy=Math.min(allowed-consumed,room);
   for(let i=0;i<copy;i++){
    const frame=consumed+i;
    if(this.recordChannels===2){
     this.recordSamples[this.recordLength++]=toInt16(left[frame]);
     this.recordSamples[this.recordLength++]=toInt16(right[frame]);
    }else this.recordSamples[this.recordLength++]=toInt16((left[frame]+right[frame])/2);
   }
   consumed+=copy;
   if(this.recordLength===this.recordSamples.length)this.flush();
  }
  this.recordFrames+=allowed;
  if(this.recordFrames>=this.recordMaxFrames){
   this.recording=false;
   this.flush();
   this.port.postMessage({type:'record-limit'});
  }
  return true;
 }
}

registerProcessor('fx-tap-processor',FxTapProcessor);

