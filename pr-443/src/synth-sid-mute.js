// Mute and solo for the synth SIDs (SID 1–3). Live UI state like the drum lane
// mute/solo: not saved in presets or grooves, reset on reload. Solo is scoped to
// SID 1–3; the drum SIDs keep their own lane mute/solo.
export const SYNTH_SID_COUNT=3;

/** Which synth SIDs are silenced: muted, or not soloed while another is. */
export function silencedSynthSids({mute,solo}){
 const anySolo=solo.some(Boolean);
 return mute.map((muted,chip)=>Boolean(muted)||(anySolo&&!solo[chip]));
}

export function createSynthSidMuteState(){
 const state={mute:new Array(SYNTH_SID_COUNT).fill(false),solo:new Array(SYNTH_SID_COUNT).fill(false)};
 const listeners=new Set();
 const emit=()=>{const snapshot=get();for(const listener of listeners)listener(snapshot)};
 const get=()=>({mute:[...state.mute],solo:[...state.solo],silenced:silencedSynthSids(state)});
 const valid=chip=>Number.isInteger(chip)&&chip>=0&&chip<SYNTH_SID_COUNT;
 const set=(kind,chip,on)=>{
  if(!valid(chip)||(kind!=='mute'&&kind!=='solo'))return false;
  const next=Boolean(on);
  if(state[kind][chip]===next)return false;
  state[kind][chip]=next;
  emit();
  return true;
 };
 return {
  get,
  setMute:(chip,on)=>set('mute',chip,on),
  setSolo:(chip,on)=>set('solo',chip,on),
  toggleMute:chip=>valid(chip)&&set('mute',chip,!state.mute[chip]),
  toggleSolo:chip=>valid(chip)&&set('solo',chip,!state.solo[chip]),
  /** Listener gets {mute, solo, silenced}; returns an unsubscribe. */
  subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener)}
 };
}

/** The app's one instance (sid-studio applies it to the engine; UI v2 Mix toggles it). */
export const synthSidMute=createSynthSidMuteState();
