// Audio sample rate (Prefs → Audio engine → Sample rate).
// Pure helpers. The rate can only be set when the AudioContext is created, so a
// change restarts the engine. 'device' (the default) passes no sampleRate, which
// is today's behaviour. Saved per machine in localStorage, never in patches.

export const AUDIO_SAMPLE_RATE_KEY='project6581.audio-sample-rate';
/** 'device' = the audio device's own rate; numbers are Hz. The SID engine accepts 8–96 kHz. */
export const AUDIO_SAMPLE_RATE_CHOICES=Object.freeze(['device',44100,48000,96000]);

export function normalizeAudioSampleRate(value){
 const number=Number(value);
 return AUDIO_SAMPLE_RATE_CHOICES.includes(number)?number:'device';
}

export function readAudioSampleRate(storage=globalThis.localStorage){
 try{return normalizeAudioSampleRate(storage?.getItem(AUDIO_SAMPLE_RATE_KEY))}
 catch{return 'device'}
}

export function writeAudioSampleRate(storage=globalThis.localStorage,value='device'){
 const choice=normalizeAudioSampleRate(value);
 try{
  if(choice==='device')storage?.removeItem(AUDIO_SAMPLE_RATE_KEY);
  else storage?.setItem(AUDIO_SAMPLE_RATE_KEY,String(choice));
 }catch{}
 return choice;
}

/** The rate to request in `new AudioContext({sampleRate})`, or null for the device's own. */
export function requestedSampleRate(choice){
 const value=normalizeAudioSampleRate(choice);
 return value==='device'?null:value;
}

/** 44100 → "44.1 kHz", 48000 → "48 kHz". */
export function formatSampleRate(hz){
 const khz=Number(hz)/1000;
 return (Number.isInteger(khz)?String(khz):khz.toFixed(1))+' kHz';
}

export function sampleRateOptionLabel(choice){
 const value=normalizeAudioSampleRate(choice);
 return value==='device'?'Device default':formatSampleRate(value);
}
