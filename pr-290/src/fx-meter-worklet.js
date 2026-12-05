// FX meters (E7): an AudioWorklet module (loaded with addModule) that takes one
// stereo input per post-effect tap and posts peaks at UI rate. FxMeterCore is
// exported for tests; nothing here touches the audio path (no outputs).
/**
 * FX meters (E7): stereo peaks after each effect. One input per tap point.
 * Peaks are held in a preallocated array and posted at most `postsPerSecond`
 * times a second; nothing is allocated per audio block.
 */
export class FxMeterCore{
 constructor(taps,rate,postsPerSecond=30){
  this.taps=taps;
  this.peaks=new Float32Array(taps*2);
  this.interval=Math.max(128,Math.round(rate/postsPerSecond));
  this.frames=0;
 }
 /** Returns a copy of the peaks when it is time to post, else null. */
 process(inputs){
  const peaks=this.peaks;
  let frames=0;
  for(let t=0;t<this.taps;t++){
   const channels=inputs[t];
   const left=channels?.[0];
   if(!left)continue;
   const right=channels[1]||left;
   frames=Math.max(frames,left.length);
   let l=peaks[t*2],r=peaks[t*2+1];
   for(let i=0;i<left.length;i++){
    const a=Math.abs(left[i]),b=Math.abs(right[i]);
    if(a>l)l=a;
    if(b>r)r=b;
   }
   peaks[t*2]=l;peaks[t*2+1]=r;
  }
  this.frames+=frames||128;
  if(this.frames<this.interval)return null;
  this.frames=0;
  const out=peaks.slice();
  peaks.fill(0);
  return out;
 }
}

const Base=globalThis.AudioWorkletProcessor??class{};
class FxMeterProcessor extends Base{
 constructor(options){
  super();
  this.core=new FxMeterCore(options?.numberOfInputs??5,globalThis.sampleRate??48000);
 }
 process(inputs){
  const peaks=this.core.process(inputs);
  if(peaks)this.port.postMessage({type:'fx-peaks',peaks},[peaks.buffer]);
  return true;
 }
}

if(typeof registerProcessor==='function')registerProcessor('fx-meter-processor',FxMeterProcessor);
