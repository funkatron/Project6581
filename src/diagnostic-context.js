// Diagnostics bundle: what the effects are doing, every saved setting, and how much of this
// browser's storage the studio uses. Pure helpers; sid-studio.js passes the live values.
import {FX_EFFECTS,fxAlignDelaysMs,fxChainLatencyMs,validateDrumsFxChain,validateFxChain,validateFxMutes,validateMasterStage} from './fx-chains.js?v=__BUILD_ID__';

const PREFIX='project6581.';
// Stored values longer than this are libraries (patches, kits, grooves, drafts), not settings.
const SETTING_MAX_CHARS=200;

/**
 * Effects state for the bundle: for each chain the effects switched on (in the order they run),
 * the order, level, mute/solo and the delay it adds; the master stage; Align chains and the
 * extra delay it gives each chain; the FX bypass switch.
 */
export function fxDiagnostics(chains,mutes,{align=false,bypassed=false}={}){
 const synth=validateFxChain(chains?.synth),drums=validateDrumsFxChain(chains?.drums),master=validateMasterStage(chains?.master);
 const m=validateFxMutes(mutes);
 const chain=(c,mute)=>({on:c.order.filter(name=>c[name].enabled),order:[...c.order],level:c.level,mute:mute.mute,solo:mute.solo,latencyMs:fxChainLatencyMs(c)});
 return {
  bypassed:bypassed===true,
  synth:chain(synth,m.synth),drums:chain(drums,m.drums),
  master:{on:['compressor','limiter'].filter(name=>master[name].enabled),level:master.level,mute:m.master.mute},
  align:{enabled:align===true,delayMs:fxAlignDelaysMs(synth,drums,align===true)},
  effects:FX_EFFECTS
 };
}

/** Every short value the studio keeps in storage (its settings), by key without the prefix. */
export function storedSettings(storage){
 const out={};
 try{
  for(let i=0;i<storage.length;i++){
   const key=storage.key(i);
   if(!key?.startsWith(PREFIX))continue;
   const value=storage.getItem(key)??'';
   if(value.length<=SETTING_MAX_CHARS)out[key.slice(PREFIX.length)]=value;
  }
 }catch(error){return {error:String(error?.message??error)}}
 return Object.fromEntries(Object.entries(out).sort(([a],[b])=>a.localeCompare(b)));
}

/** Characters the studio keeps in storage, in total and for its five largest keys. */
export function storageUsage(storage){
 try{
  const sizes=[];
  for(let i=0;i<storage.length;i++){
   const key=storage.key(i);
   if(!key?.startsWith(PREFIX))continue;
   sizes.push([key.slice(PREFIX.length),key.length+(storage.getItem(key)??'').length]);
  }
  sizes.sort((a,b)=>b[1]-a[1]);
  return {keys:sizes.length,chars:sizes.reduce((sum,[,n])=>sum+n,0),largest:Object.fromEntries(sizes.slice(0,5))};
 }catch(error){return {error:String(error?.message??error)}}
}

/**
 * Logs a storage write that fails (storage full, private browsing) with the key and size, then
 * throws as before so the caller still shows its own message. Returns a function that undoes it.
 */
export function traceStorageFailures(proto,trace){
 const setItem=proto?.setItem;
 if(typeof setItem!=='function')return ()=>{};
 proto.setItem=function(key,value){
  try{return setItem.call(this,key,value)}
  catch(error){
   trace('storage-write-failed',{key:String(key),chars:String(value).length,error:String(error?.name??error)});
   throw error;
  }
 };
 return ()=>{proto.setItem=setItem};
}
