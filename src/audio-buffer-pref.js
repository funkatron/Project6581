// Audio buffer size (Prefs → Audio engine → Buffer size).
// Pure helpers. The browser only takes a latency *hint* when the AudioContext is
// created, so a change restarts the engine, and what we show is what the browser
// reports afterwards. Saved per machine in localStorage, never in patches.

export const AUDIO_BUFFER_KEY='project6581.audio-buffer';
export const AUDIO_BUFFER_MEASURED_KEY='project6581.audio-buffer-measured';
/** 'auto' = today's behaviour (latencyHint 'interactive'); numbers are samples. */
export const AUDIO_BUFFER_CHOICES=Object.freeze(['auto',128,256,512,1024]);
export const FALLBACK_SAMPLE_RATE=48000;

export function normalizeAudioBuffer(value){
 const number=Number(value);
 return AUDIO_BUFFER_CHOICES.includes(number)?number:'auto';
}

export function readAudioBuffer(storage=globalThis.localStorage){
 try{return normalizeAudioBuffer(storage?.getItem(AUDIO_BUFFER_KEY))}
 catch{return 'auto'}
}

export function writeAudioBuffer(storage=globalThis.localStorage,value='auto'){
 const choice=normalizeAudioBuffer(value);
 try{
  if(choice==='auto')storage?.removeItem(AUDIO_BUFFER_KEY);
  else storage?.setItem(AUDIO_BUFFER_KEY,String(choice));
 }catch{}
 return choice;
}

function validRate(sampleRate){
 const rate=Number(sampleRate);
 return Number.isFinite(rate)&&rate>=8000?rate:FALLBACK_SAMPLE_RATE;
}

/** What a fixed buffer asks for, in milliseconds. null for Auto. */
export function requestedBufferMs(choice,sampleRate=FALLBACK_SAMPLE_RATE){
 const samples=normalizeAudioBuffer(choice);
 return samples==='auto'?null:samples/validRate(sampleRate)*1000;
}

/** The AudioContext latencyHint for a choice: 'interactive' or seconds. */
export function latencyHintFor(choice,sampleRate=FALLBACK_SAMPLE_RATE){
 const ms=requestedBufferMs(choice,sampleRate);
 return ms===null?'interactive':ms/1000;
}

/**
 * Measured results per choice, plus the last sample rate the engine ran at
 * (needed to turn samples into a hint before the next context exists).
 * Shape: {sampleRate, results:{auto:{baseMs,outputMs}, 128:{…}, …}}
 */
export function readMeasuredBuffers(storage=globalThis.localStorage){
 const empty={sampleRate:null,results:{}};
 try{
  const value=JSON.parse(storage?.getItem(AUDIO_BUFFER_MEASURED_KEY)??'null');
  if(!value||typeof value!=='object')return empty;
  const results={};
  for(const choice of AUDIO_BUFFER_CHOICES){
   const entry=value.results?.[choice];
   if(entry&&Number.isFinite(entry.baseMs)&&entry.baseMs>=0){
    results[choice]={baseMs:entry.baseMs,outputMs:Number.isFinite(entry.outputMs)&&entry.outputMs>=0?entry.outputMs:0};
   }
  }
  const rate=Number(value.sampleRate);
  return {sampleRate:Number.isFinite(rate)&&rate>=8000?rate:null,results};
 }catch{return empty}
}

export function writeMeasuredBuffers(storage=globalThis.localStorage,measured={sampleRate:null,results:{}}){
 try{storage?.setItem(AUDIO_BUFFER_MEASURED_KEY,JSON.stringify(measured))}catch{}
}

/** Read the browser's reported latency from a context. null if it reports none. */
export function measureContextLatency(context){
 const base=Number(context?.baseLatency),output=Number(context?.outputLatency);
 if(!Number.isFinite(base)||base<0)return null;
 return {baseMs:base*1000,outputMs:Number.isFinite(output)&&output>0?output*1000:0};
}

const ms=value=>value.toFixed(1)+' ms';

/** Menu text for one choice. Kept short: the closed menu truncates long entries. */
export function bufferOptionLabel(choice){
 const value=normalizeAudioBuffer(choice);
 return value==='auto'?'Auto':value+' samples';
}

/** One line listing, per choice, what it asks for and what this computer gave. */
export function bufferMeasuredSummary({sampleRate=FALLBACK_SAMPLE_RATE,results={}}={}){
 const parts=AUDIO_BUFFER_CHOICES.map(choice=>{
  const measured=results[choice],got=measured?ms(measured.baseMs+measured.outputMs):null;
  if(choice==='auto')return 'Auto: '+(got??'not measured yet');
  return choice+': asked '+ms(requestedBufferMs(choice,sampleRate))+', '+(got?'got '+got:'not measured yet');
 });
 return 'On this computer (buffer + output): '+parts.join(' · ')+'.';
}
