// Prefs → Audio engine → Sample rate: the select and its status line.
// The engine asks requested() when it creates its AudioContext, calls rejected(rate)
// if the browser refuses that rate (it then starts at the device's rate), and calls
// engineStarted(context) once it is ready so the status can show the real rate.
import {
 AUDIO_SAMPLE_RATE_CHOICES,normalizeAudioSampleRate,readAudioSampleRate,writeAudioSampleRate,
 requestedSampleRate,formatSampleRate,sampleRateOptionLabel,
} from './audio-sample-rate-pref.js?v=0.105.1+20261212T123642685Z';

export function mountAudioSampleRatePref($,{
 storage=globalThis.localStorage,
 createOption=()=>globalThis.document.createElement('option'),
 canRestart=()=>true,
 engineRunning=()=>false,
 restart=()=>{},
 onChange=()=>{},
}={}){
 const select=$('audioSampleRate'),status=$('audioSampleRateStatus');
 let choice=readAudioSampleRate(storage);
 // What the current (or next) context was asked for, what it runs at, and a refused rate.
 let appliedChoice=choice,actual=null,refused=null,blocked='';

 function render(){
  if(!select)return;
  select.replaceChildren(...AUDIO_SAMPLE_RATE_CHOICES.map(value=>{
   const option=createOption();
   option.value=String(value);
   option.textContent=sampleRateOptionLabel(value);
   return option;
  }));
  select.value=String(choice);
 }
 function renderStatus(){
  if(!status)return;
  const set=(state,text)=>{status.dataset.state=state;status.textContent=text};
  if(blocked)return set('blocked',blocked);
  if(actual===null)return set('saved','It applies when audio starts.');
  if(appliedChoice!==choice)return set('saved','Saved. It applies when the audio engine restarts. Now running at '+formatSampleRate(actual)+'.');
  if(refused!==null)return set('fallback','This browser refused '+formatSampleRate(refused)+', so the engine runs at the device’s '+formatSampleRate(actual)+'.');
  if(choice==='device')return set('default','Running at the device’s rate, '+formatSampleRate(actual)+'.');
  if(actual!==choice)return set('fallback','Asked for '+formatSampleRate(choice)+'; the engine runs at '+formatSampleRate(actual)+'.');
  return set('active','Running at '+formatSampleRate(actual)+'.');
 }
 function snapshot(){
  return {choice,appliedChoice:actual===null?null:appliedChoice,requested:requestedSampleRate(choice),actual,refused};
 }

 render();renderStatus();
 select?.addEventListener('change',()=>{
  const next=normalizeAudioSampleRate(select.value);
  if(next===choice)return;
  if(!canRestart()){
   // Changing the rate restarts the engine, which would cut a recording short.
   select.value=String(choice);
   blocked='Stop recording and wait for the engine to be ready, then choose again.';
   renderStatus();
   return;
  }
  blocked='';
  choice=writeAudioSampleRate(storage,next);
  render();renderStatus();
  onChange(snapshot());
  if(engineRunning())restart();
 });

 return {
  /** Rate for `new AudioContext({sampleRate})`, or null to leave it out. Call right before creating the context. */
  requested(){appliedChoice=choice;refused=null;return requestedSampleRate(choice)},
  /** The browser threw for this rate; the engine is starting at the device's rate instead. */
  rejected(rate){refused=Number(rate)||null},
  /** Call when the engine is ready on `context`. */
  engineStarted(context){
   const rate=Number(context?.sampleRate);
   actual=Number.isFinite(rate)&&rate>0?rate:null;
   blocked='';
   renderStatus();
   onChange(snapshot());
  },
  snapshot,
 };
}
