// The Distortion's Gate: an AudioWorklet module (loaded with addModule), in front of the clipper.
// It closes when the sound going into the Distortion stays under a level, so that what is left
// (hum, hiss, the end of a tail) is not raised by the Drive. GateCore is exported for tests.

const OPEN_SECONDS=0.001,CLOSE_SECONDS=0.08;
/** Kept open this long after the last loud sample: longer than the gap between two peaks of the lowest notes. */
const HOLD_SECONDS=0.06;
/** Once open, the sound has to fall this much further before the gate closes, so it does not flutter. */
const CLOSE_BELOW_DB=6;
/** The SID rests at a steady level that is not zero. It is neither measured nor gated. */
const OFFSET_HZ=2;

/** One gate for both channels, so the stereo picture does not move. */
export class GateCore{
 constructor(rate){
  this.openStep=1/(OPEN_SECONDS*rate);
  this.closeStep=1/(CLOSE_SECONDS*rate);
  this.holdFrames=Math.round(HOLD_SECONDS*rate);
  this.offsetFollow=1-Math.exp(-2*Math.PI*OFFSET_HZ/rate);
  this.closeRatio=10**(-CLOSE_BELOW_DB/20);
  this.offset=null;
  // Starts open: switching the gate on during a note changes nothing.
  this.gain=1;this.held=this.holdFrames;
 }
 /** `threshold` is linear. `output` channels are filled from `input` channels. */
 process(input,output,threshold){
  const frames=output[0].length,channels=output.length;
  if(this.offset===null)this.offset=Array.from({length:channels},(_,c)=>input[c]?.[0]??0);
  for(let i=0;i<frames;i++){
   let level=0;
   for(let c=0;c<channels;c++){
    const sample=input[c]?.[i]??0;
    this.offset[c]+=(sample-this.offset[c])*this.offsetFollow;
    level=Math.max(level,Math.abs(sample-this.offset[c]));
   }
   if(level>=(this.held>0?threshold*this.closeRatio:threshold))this.held=this.holdFrames;
   else if(this.held>0)this.held--;
   this.gain=this.held>0?Math.min(1,this.gain+this.openStep):Math.max(0,this.gain-this.closeStep);
   for(let c=0;c<channels;c++){
    const sample=input[c]?.[i]??0;
    output[c][i]=this.gain===1?sample:this.offset[c]+(sample-this.offset[c])*this.gain;
   }
  }
 }
}

const Base=globalThis.AudioWorkletProcessor??class{port={}};
/** Runs until its node's port gets a message: the Distortion it belongs to has left the chain. */
export class FxGateProcessor extends Base{
 static get parameterDescriptors(){
  return [{name:'threshold',defaultValue:0,minValue:0,maxValue:1,automationRate:'k-rate'}];
 }
 constructor(){
  super();
  this.core=new GateCore(globalThis.sampleRate??48000);
  this.ended=false;
  this.port.onmessage=()=>{this.ended=true};
 }
 process(inputs,outputs,parameters){
  this.core.process(inputs[0],outputs[0],parameters.threshold[0]);
  return !this.ended;
 }
}
if(typeof registerProcessor==='function')registerProcessor('fx-gate-processor',FxGateProcessor);
