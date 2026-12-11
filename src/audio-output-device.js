// Audio output device choice (Prefs → Audio engine → Output device).
// Pure helpers: which outputs to list, what to save, and which device a saved
// choice resolves to. Saved per machine in localStorage, never in patches.

export const AUDIO_OUTPUT_STORAGE_KEY='project6581.audio-output';

// Chrome's own aliases for "whatever the system uses"; we show them as System default.
const PSEUDO_DEVICE_IDS=new Set(['','default','communications']);

export function audioOutputSupported(AudioContextCtor=globalThis.AudioContext,mediaDevices=globalThis.navigator?.mediaDevices){
 return typeof AudioContextCtor==='function'
  &&typeof AudioContextCtor.prototype?.setSinkId==='function'
  &&typeof mediaDevices?.enumerateDevices==='function';
}

/** Real audio outputs from enumerateDevices(), without Chrome's aliases or duplicates. */
export function listAudioOutputs(devices=[]){
 const seen=new Set(),outputs=[];
 for(const device of devices??[]){
  if(device?.kind!=='audiooutput')continue;
  const deviceId=String(device.deviceId??'');
  if(PSEUDO_DEVICE_IDS.has(deviceId)||seen.has(deviceId))continue;
  seen.add(deviceId);
  outputs.push({deviceId,label:String(device.label??'')});
 }
 return outputs;
}

export function readSavedAudioOutput(storage=globalThis.localStorage){
 try{
  const value=JSON.parse(storage?.getItem(AUDIO_OUTPUT_STORAGE_KEY)??'null');
  if(value&&typeof value.deviceId==='string'&&value.deviceId&&!PSEUDO_DEVICE_IDS.has(value.deviceId)){
   return {deviceId:value.deviceId,label:typeof value.label==='string'?value.label:''};
  }
 }catch{}
 return null;
}

/** Save a choice; null or an alias means System default. */
export function writeSavedAudioOutput(storage=globalThis.localStorage,choice=null){
 try{
  if(!choice?.deviceId||PSEUDO_DEVICE_IDS.has(choice.deviceId))storage?.removeItem(AUDIO_OUTPUT_STORAGE_KEY);
  else storage?.setItem(AUDIO_OUTPUT_STORAGE_KEY,JSON.stringify({deviceId:choice.deviceId,label:String(choice.label??'')}));
 }catch{}
}

/**
 * Which device to play through.
 * match: 'default' (nothing saved), 'id', 'label' (device ID changed, same name),
 * or 'missing' (saved device not listed; play through the default, keep the choice).
 */
export function resolveAudioOutput(saved,outputs=[]){
 if(!saved)return {deviceId:'',label:'',match:'default'};
 const byId=outputs.find(output=>output.deviceId===saved.deviceId);
 if(byId)return {deviceId:byId.deviceId,label:byId.label||saved.label,match:'id'};
 if(saved.label){
  const byLabel=outputs.find(output=>output.label===saved.label);
  if(byLabel)return {deviceId:byLabel.deviceId,label:byLabel.label,match:'label'};
 }
 return {deviceId:'',label:saved.label,match:'missing'};
}

/** AudioContext.sinkId is '' for the default, a string, or an object for silent output. */
export function currentSinkId(context){
 const sinkId=context?.sinkId;
 return typeof sinkId==='string'?sinkId:'';
}
