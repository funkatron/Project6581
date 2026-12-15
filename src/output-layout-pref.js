// Prefs → Audio engine → Outputs: the stereo mix, or the synth on channels 1–2
// and the drums on 3–4 (agents/separate-outputs-plan.md). Saved per machine in
// localStorage, never in patches. The engine falls back to the stereo mix while
// the split can't be used; the saved choice is kept and applied when it can.
import {normalizeOutputLayout} from './output-layout.js?v=__BUILD_ID__';

export const OUTPUT_LAYOUT_STORAGE_KEY='project6581.output-layout';

export function readSavedOutputLayout(storage=globalThis.localStorage){
 try{return normalizeOutputLayout(storage?.getItem(OUTPUT_LAYOUT_STORAGE_KEY))}
 catch{return 'stereo'}
}

export function writeSavedOutputLayout(storage=globalThis.localStorage,layout='stereo'){
 try{
  if(normalizeOutputLayout(layout)==='split')storage?.setItem(OUTPUT_LAYOUT_STORAGE_KEY,'split');
  else storage?.removeItem(OUTPUT_LAYOUT_STORAGE_KEY);
 }catch{}
}

/** The status line under the setting. `state` is the engine's {wanted, active, reason, maxChannels}, or null before it starts. */
export function outputLayoutStatus(wanted,state){
 if(wanted!=='split'){
  if(!state)return 'Stereo mix.';
  if(state.reason==='channels')return 'Stereo mix. Separate outputs need an output device with 4 or more channels; this one has '+state.maxChannels+'.';
  if(state.reason==='stems'||state.reason==='engine')return 'Stereo mix. Separate outputs aren’t available with this audio engine.';
  return 'Stereo mix. This output device has '+state.maxChannels+' channels, so separate outputs can be used.';
 }
 if(!state)return 'Separate outputs are chosen and start with the audio engine.';
 if(state.active==='split')return 'Synth on channels 1–2, drums on 3–4. Each has its own effects, so the compressor and limiter react to each alone.';
 if(state.reason==='channels')return 'Separate outputs are chosen, but this output device has '+state.maxChannels+' channels, so the stereo mix plays. They’re used again with a device that has 4 or more.';
 if(state.reason==='diagnostic')return 'Separate outputs are chosen; the stereo mix plays while the limiter comparison in Diagnostics runs.';
 return 'Separate outputs are chosen but aren’t available with this audio engine, so the stereo mix plays.';
}

/**
 * @param {(id:string)=>any} $
 * @param {object} [options]
 * @param {()=>object|null} [options.getEngine] the running audio object (setOutputLayout, refreshOutputLayout), or null
 * @param {(snapshot:object)=>void} [options.onChange]
 */
export function mountOutputLayoutPref($,{storage=globalThis.localStorage,getEngine=()=>null,onChange=()=>{}}={}){
 const select=$('outputLayout'),status=$('outputLayoutStatus');
 let wanted=readSavedOutputLayout(storage),state=null;
 function render(){
  if(select){
   select.value=wanted;
   // The split can be chosen when it would work now, and stays shown while it is the saved choice.
   const split=[...(select.options??[])].find(option=>option.value==='split');
   if(split)split.disabled=wanted!=='split'&&state?.reason!=null;
  }
  if(status){
   status.dataset.state=wanted==='split'?(state?.active==='split'?'active':state?'fallback':'pending'):'stereo';
   status.textContent=outputLayoutStatus(wanted,state);
  }
 }
 function snapshot(){
  return {wanted,active:state?.active??null,reason:state?.reason??null,maxChannels:state?.maxChannels??null};
 }
 /** Sends the choice to the engine (after it starts, and after the output device changed). */
 function apply(){
  const engine=getEngine();
  let next=null;
  try{next=typeof engine?.setOutputLayout==='function'?engine.setOutputLayout(wanted):null}
  catch{next=null}
  const changed=JSON.stringify(next)!==JSON.stringify(state);
  state=next;
  render();
  if(changed)onChange(snapshot());
  return snapshot();
 }
 select?.addEventListener('change',()=>{
  wanted=normalizeOutputLayout(select.value);
  writeSavedOutputLayout(storage,wanted);
  apply();
 });
 render();
 return {apply,snapshot,get wanted(){return wanted}};
}
