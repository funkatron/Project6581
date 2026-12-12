// Prefs → Audio engine → Buffer size: the select and its status line.
// The engine asks latencyHint() when it creates its AudioContext and calls
// engineStarted(context) once it is ready; this module then records what the
// browser reports for that choice and lists, per choice, what it asks for and what this computer gave.
import {
 AUDIO_BUFFER_CHOICES,FALLBACK_SAMPLE_RATE,normalizeAudioBuffer,readAudioBuffer,writeAudioBuffer,
 latencyHintFor,readMeasuredBuffers,writeMeasuredBuffers,measureContextLatency,bufferOptionLabel,bufferMeasuredSummary,
} from './audio-buffer-pref.js?v=0.105.1+20261212T123642685Z';

// outputLatency reads 0 until audio has actually run for a moment.
const REMEASURE_DELAYS_MS=[1500,5000];

export function mountAudioBufferPref($,{
 storage=globalThis.localStorage,
 createOption=()=>globalThis.document.createElement('option'),
 setTimer=(fn,delay)=>globalThis.setTimeout(fn,delay),
 canRestart=()=>true,
 engineRunning=()=>false,
 restart=()=>{},
 onChange=()=>{},
}={}){
 const select=$('audioBufferSize'),status=$('audioBufferStatus'),summary=$('audioBufferMeasured');
 let choice=readAudioBuffer(storage),measured=readMeasuredBuffers(storage);
 // The choice the current (or next) context was created with; measurements belong to it.
 let appliedChoice=choice,context=null,blocked='';

 const rate=()=>measured.sampleRate??FALLBACK_SAMPLE_RATE;
 function render(){
  if(summary)summary.textContent=bufferMeasuredSummary({sampleRate:rate(),results:measured.results});
  if(!select)return;
  select.replaceChildren(...AUDIO_BUFFER_CHOICES.map(value=>{
   const option=createOption();
   option.value=String(value);
   option.textContent=bufferOptionLabel(value);
   return option;
  }));
  select.value=String(choice);
 }
 function renderStatus(){
  if(!status)return;
  if(blocked){status.dataset.state='blocked';status.textContent=blocked;return}
  const result=context&&appliedChoice===choice?measured.results[choice]:null;
  if(!result){
   status.dataset.state='saved';
   status.textContent=context?'Saved. It applies when the audio engine restarts.':'It applies when audio starts.';
   return;
  }
  status.dataset.state='active';
  status.textContent='Running at '+(result.baseMs+result.outputMs).toFixed(1)+' ms: buffer '+result.baseMs.toFixed(1)+' ms'
   +(result.outputMs>0?' + output '+result.outputMs.toFixed(1)+' ms (the browser’s estimate).':'; the output estimate appears once audio plays.');
 }
 function snapshot(){
  const result=measured.results[appliedChoice]??null;
  return {
   choice,appliedChoice:context?appliedChoice:null,
   latencyHint:latencyHintFor(choice,rate()),
   sampleRate:measured.sampleRate,
   baseMs:context?result?.baseMs??null:null,
   outputMs:context?result?.outputMs??null:null,
  };
 }
 function measure(target){
  if(target!==context||target.state==='closed')return;
  const result=measureContextLatency(target);
  if(!result)return;
  const previous=measured.results[appliedChoice];
  // Keep an earlier output estimate if the browser reports 0 again (suspended context).
  if(result.outputMs===0&&previous?.outputMs>0&&previous.baseMs===result.baseMs)return;
  measured={sampleRate:Number(target.sampleRate)||measured.sampleRate,results:{...measured.results,[appliedChoice]:result}};
  writeMeasuredBuffers(storage,measured);
  render();renderStatus();
  onChange(snapshot());
 }
 function scheduleMeasure(target){
  for(const delay of REMEASURE_DELAYS_MS)setTimer(()=>measure(target),delay);
 }

 render();renderStatus();
 select?.addEventListener('change',()=>{
  const next=normalizeAudioBuffer(select.value);
  if(next===choice)return;
  if(!canRestart()){
   // Changing the buffer restarts the engine, which would cut a recording short.
   select.value=String(choice);
   blocked='Stop recording and wait for the engine to be ready, then choose again.';
   renderStatus();
   return;
  }
  blocked='';
  choice=writeAudioBuffer(storage,next);
  render();renderStatus();
  onChange(snapshot());
  if(engineRunning())restart();
 });

 return {
  /**
   * Hint for `new AudioContext({latencyHint})`. Call it right before creating the context.
   * Pass the sample rate being requested, if one is; otherwise the last rate the engine ran at is used.
   */
  latencyHint(requestedRate=null){appliedChoice=choice;return latencyHintFor(choice,Number(requestedRate)>0?Number(requestedRate):rate())},
  /** Call when the engine is ready on `nextContext`. */
  engineStarted(nextContext){
   context=nextContext;blocked='';
   const sampleRate=Number(nextContext?.sampleRate);
   if(Number.isFinite(sampleRate)&&sampleRate>=8000&&sampleRate!==measured.sampleRate){
    measured={...measured,sampleRate};
    writeMeasuredBuffers(storage,measured);
   }
   render();
   measure(nextContext);
   renderStatus();
   scheduleMeasure(nextContext);
   nextContext?.addEventListener?.('statechange',()=>{
    if(nextContext===context&&nextContext.state==='running')scheduleMeasure(nextContext);
   });
  },
  snapshot,
 };
}
