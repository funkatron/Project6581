// Prefs → Audio engine → Output device: the select, the Show all outputs button
// and the status line. Applies the choice to the running AudioContext with
// setSinkId(), follows devicechange, and falls back to the system default when
// the chosen device is unplugged (keeping the choice for when it returns).
import {
 audioOutputSupported,listAudioOutputs,readSavedAudioOutput,writeSavedAudioOutput,
 resolveAudioOutput,currentSinkId,
} from './audio-output-device.js?v=0.105.1+20261212T123642685Z';

function outputName(output,index){
 return output.label||('Output '+(index+1));
}

export function mountAudioOutputPref($,{
 storage=globalThis.localStorage,
 mediaDevices=globalThis.navigator?.mediaDevices,
 permissions=globalThis.navigator?.permissions,
 AudioContextCtor=globalThis.AudioContext,
 createOption=()=>globalThis.document.createElement('option'),
 onChange=()=>{},
}={}){
 const select=$('audioOutputDevice'),button=$('audioOutputShowAll'),status=$('audioOutputStatus');
 const supported=audioOutputSupported(AudioContextCtor,mediaDevices);
 let outputs=[],saved=readSavedAudioOutput(storage),context=null;
 let permission='unknown',lastError='',target=resolveAudioOutput(saved,outputs);
 let refreshing=null,noMicrophone=false,justListed=false;

 function setStatus(state,text){
  if(!status)return;
  status.dataset.state=state;
  status.textContent=text;
 }
 function render(){
  if(!select)return;
  const options=[];
  const system=createOption();
  system.value='';system.textContent='System default';
  options.push(system);
  outputs.forEach((output,index)=>{
   const option=createOption();
   option.value=output.deviceId;option.textContent=outputName(output,index);
   options.push(option);
  });
  if(target.match==='missing'){
   // Keep the saved device visible so it's clear what is chosen and why it's silent there.
   const option=createOption();
   option.value='saved:'+saved.deviceId;
   option.textContent=(saved.label||'Saved output')+' (not available)';
   option.disabled=true;
   options.push(option);
  }
  select.replaceChildren(...options);
  select.value=target.deviceId;
 }
 function renderStatus(){
  if(!supported){
   setStatus('unsupported','This browser can’t choose an output, so sound goes to the system default. Desktop Chrome and Edge can.');
   return;
  }
  if(lastError){setStatus('error',lastError);return}
  if(target.match==='missing'){
   if(permission!=='granted'){
    setStatus('needs-permission',(saved.label||'The saved output')+' is chosen. Select Show all outputs to use it; until then sound goes to the system default.');
   }else{
    setStatus('missing',(saved.label||'The saved output')+' isn’t connected, so sound goes to the system default. It’s used again when it’s back.');
   }
   return;
  }
  if(target.match==='default'&&noMicrophone&&permission!=='granted'){
   // Raiden 2026-12-11: no input device, so Chrome refused without ever showing a prompt.
   setStatus('no-microphone','System default. This computer has no microphone, so the browser can’t ask for access; allow Microphone for this site in the browser’s site settings to list other outputs.');
   return;
  }
  if(target.match==='default'&&justListed&&permission==='granted'){
   // Raiden 2026-12-11: allowing gave no feedback; say what was found.
   const count=outputs.length;
   setStatus('listed',count===1?'1 output found. Choose it in Output device.':count+' outputs found. Choose one in Output device.');
   return;
  }
  if(target.match==='default'){
   setStatus(permission==='denied'?'denied':'default',permission==='denied'
    ?'System default. Microphone access is blocked for this site, so other outputs can’t be listed; allow it in the browser’s site settings to list them.'
    :'System default output.');
   return;
  }
  setStatus('active','Playing through '+(target.label||'the chosen output')+'.');
 }
 function renderButton(){
  if(!button)return;
  button.disabled=!supported||permission==='granted'||permission==='denied'||(noMicrophone&&!pickerSupported());
  // Once allowed the button has nothing left to do: its label says so.
  button.textContent=permission==='granted'?'All outputs shown':'Show all outputs';
 }
 function snapshot(){
  return {
   supported,permission,
   chosen:saved?{label:saved.label}:null,
   match:target.match,
   playingThrough:target.match==='id'||target.match==='label'?target.label||'chosen output':'system default',
   contextSinkIsDefault:context?currentSinkId(context)==='':null,
   outputsListed:outputs.length,
   error:lastError||null,
  };
 }
 async function applyToContext(){
  if(!supported||!context||context.state==='closed')return;
  if(currentSinkId(context)===target.deviceId)return;
  const wanted=target;
  try{
   await context.setSinkId(wanted.deviceId);
   lastError='';
  }catch(error){
   lastError='Couldn’t switch to '+(wanted.label||'that output')+' ('+(error?.name||'error')+'); still playing through the previous output.';
  }
  renderStatus();
 }
 async function refresh(){
  if(!supported)return;
  if(refreshing)return refreshing;
  refreshing=(async()=>{
   try{outputs=listAudioOutputs(await mediaDevices.enumerateDevices())}
   catch{outputs=[]}
   target=resolveAudioOutput(saved,outputs);
   render();renderStatus();renderButton();
   await applyToContext();
   onChange(snapshot());
  })().finally(()=>{refreshing=null});
  return refreshing;
 }
 async function choose(deviceId){
  justListed=false;
  const output=outputs.find(item=>item.deviceId===deviceId);
  saved=output?{deviceId:output.deviceId,label:output.label}:null;
  writeSavedAudioOutput(storage,saved);
  lastError='';
  target=resolveAudioOutput(saved,outputs);
  render();renderStatus();
  await applyToContext();
  onChange(snapshot());
 }
 function pickerSupported(){
  return typeof mediaDevices?.selectAudioOutput==='function';
 }
 async function queryPermission(){
  if(typeof permissions?.query!=='function')return null;
  try{return (await permissions.query({name:'microphone'})).state}
  catch{return null}
 }
 async function showAll(){
  if(!supported)return;
  if(pickerSupported()){
   // The browser's own output picker: no microphone needed.
   let picked=null;
   try{picked=await mediaDevices.selectAudioOutput()}
   catch{picked=null} // cancelled
   if(picked?.deviceId){
    await refresh();
    if(!outputs.some(item=>item.deviceId===picked.deviceId))outputs.push({deviceId:picked.deviceId,label:picked.label||''});
    await choose(picked.deviceId);
   }
   return;
  }
  if(typeof mediaDevices?.getUserMedia!=='function')return;
  try{
   // Only to unlock the output list: the stream is stopped at once and never used.
   const stream=await mediaDevices.getUserMedia({audio:true});
   for(const track of stream.getTracks?.()??[])track.stop();
   permission='granted';
   noMicrophone=false;
   justListed=true;
  }catch(error){
   if(error?.name==='NotAllowedError'||error?.name==='SecurityError'){
    // Blocked, or the prompt was dismissed: the permission state tells which.
    permission=(await queryPermission())??'denied';
   }else{
    // NotFoundError and friends: no input device, so no prompt was ever shown.
    noMicrophone=true;
   }
  }
  renderButton();
  await refresh();
  if(justListed&&outputs.length){
   select?.focus?.();
   try{select?.showPicker?.()}catch{} // opens the list where the browser allows it
  }
 }

 if(!supported){
  if(select){select.disabled=true;render()}
  renderButton();renderStatus();
 }else{
  render();renderButton();renderStatus();
  select?.addEventListener('change',()=>{choose(select.value)});
  button?.addEventListener('click',()=>{showAll()});
  mediaDevices.addEventListener?.('devicechange',()=>{refresh()});
  if(typeof permissions?.query==='function'){
   Promise.resolve().then(()=>permissions.query({name:'microphone'})).then(result=>{
    permission=result.state;
    result.onchange=()=>{permission=result.state;renderButton();refresh()};
    renderButton();refresh();
   },()=>{refresh()});
  }else refresh();
 }

 return {
  /** Call right after creating the engine's AudioContext. */
  attach(nextContext){context=nextContext;return applyToContext()},
  refresh,snapshot,
 };
}
