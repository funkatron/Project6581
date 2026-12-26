// Threaded SID render as a device preference (Prefs and Diagnostics share it).
// Saved in localStorage so a slow computer starts threaded after every reload.
// Never saved in patches; off by default.

export const THREADED_RENDER_KEY='project6581.threaded-render';
export const THREADED_RENDER_DEFAULTS=Object.freeze({enabled:false,workers:3,leadBlocks:8});

const LEAD_MS={8:21,4:11};

/** Added latency in ms for a threaded-render state (its render-ahead). */
export function threadedLeadMs(state){return LEAD_MS[normalizeThreadedRender(state).leadBlocks]}

export function normalizeThreadedRender(value){
 const source=value&&typeof value==='object'?value:{};
 return {
  enabled:source.enabled===true,
  workers:source.workers===6?6:3,
  leadBlocks:source.leadBlocks===4?4:8
 };
}

export function readThreadedRender(storage=globalThis.localStorage){
 try{
  const raw=storage?.getItem(THREADED_RENDER_KEY);
  return normalizeThreadedRender(raw?JSON.parse(raw):null);
 }catch{return normalizeThreadedRender(null)}
}

/** True when threaded render has to use messages in Safari, which a busy page holds up. */
export function threadedRenderHeldUpByPage({isolated=globalThis.crossOriginIsolated===true,userAgent=globalThis.navigator?.userAgent??'',nativeApp=globalThis.Capacitor?.isNativePlatform?.()===true}={}){
 return !isolated&&!nativeApp&&/AppleWebKit/.test(userAgent)&&!/Chrome|Chromium|Edg|Android/.test(userAgent);
}

export function threadedRenderStatus(state,{heldUpByPage=false}={}){
 const s=normalizeThreadedRender(state);
 if(!s.enabled)return 'Off: all six SIDs render on the audio thread (lowest latency).';
 const layout=s.workers===6?'6 workers × 1 chip':'3 workers × 2 chips';
 return 'On: '+layout+', about '+LEAD_MS[s.leadBlocks]+' ms added latency. Saved in this browser.'+
  (heldUpByPage?' In Safari a busy page can cause pops here; app.project6581.com does not have this problem.':'');
}

/**
 * In-memory truth for the threaded-render setting. Views call set(); the
 * coordinator subscribes to restart the engine. Changes persist immediately.
 */
export function createThreadedRenderPref({storage=globalThis.localStorage}={}){
 let state=readThreadedRender(storage);
 const listeners=new Set();
 return {
  get state(){return {...state}},
  set(patch){
   const next=normalizeThreadedRender({...state,...patch});
   if(next.enabled===state.enabled&&next.workers===state.workers&&next.leadBlocks===state.leadBlocks)return false;
   const previous=state;state=next;
   try{storage?.setItem(THREADED_RENDER_KEY,JSON.stringify(state))}catch{/* private mode: keep for this session */}
   for(const fn of listeners)fn({...state},{...previous});
   return true;
  },
  subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}
 };
}
