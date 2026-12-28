export function mountPreferencesDialog($){
 const dialog=$('preferencesDialog');
 // The boot mounts it too when the studio fails to start, so Prefs still opens; once only.
 if(!dialog||dialog.dataset.mounted)return;
 dialog.dataset.mounted='1';
 $('preferencesOpen')?.addEventListener('click',()=>dialog.showModal());
 $('preferencesClose')?.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
}
export const WORKLET_NOTES_KEY='project6581.worklet-note-controller';
/**
 * Step G2: whether the worklet note controller is requested (off by default; no
 * Prefs control until G3). `?workletNotes=1` turns it on and `?workletNotes=0`
 * off, and the choice is kept in this browser.
 */
export function workletNotesRequested({search=globalThis.location?.search??'',storage=globalThis.localStorage}={}){
 const param=new URLSearchParams(search).get('workletNotes');
 try{
  if(param==='1')storage?.setItem(WORKLET_NOTES_KEY,'on');
  else if(param==='0')storage?.removeItem(WORKLET_NOTES_KEY);
 }catch{/* private mode: this load only */}
 if(param==='1'||param==='0')return param==='1';
 try{return storage?.getItem(WORKLET_NOTES_KEY)==='on'}catch{return false}
}
export const WORKLET_DRUM_TIMING_KEY='project6581.worklet-drum-timing';

/** Whether the loaded worklet modules can play drums (bundle API v6+, self-test passed). */
export function workletDrumsSupported(support){
 return support?.available===true&&support.selfTest?.ok===true&&Number(support.version)>=6;
}

/** Status line under the "Worklet drum timing" checkbox. */
export function workletDrumTimingStatus(enabled,support){
 if(!support)return enabled?'On: waiting for the audio engine to start.':'Off: the browser’s page timer triggers the drums.';
 if(!workletDrumsSupported(support)){
  const why=!support.available?'sequencer modules did not load':
   support.selfTest?.ok!==true?'self-test failed':'modules too old (v'+support.version+')';
  return 'Unavailable ('+why+'): the browser’s page timer triggers the drums.';
 }
 return enabled?'On: the audio engine triggers the drums, within 3 ms of each step.':'Off: the browser’s page timer triggers the drums.';
}

/**
 * Prefs → "Worklet drum timing" (on by default since 3c-3; an explicit choice is
 * saved in this browser, so a browser that turned it off stays off).
 * onChange(enabled) runs after the user toggles it. getSupport() returns the
 * worklet's sequencer-support report, or null before the engine starts.
 */
export function mountWorkletDrumTimingPref($,{storage=globalThis.localStorage,getSupport=()=>null,onChange=()=>{}}={}){
 const input=$('workletDrumTiming');
 let enabled=true;
 try{enabled=storage?.getItem(WORKLET_DRUM_TIMING_KEY)!=='off'}catch{enabled=true}
 const refresh=()=>{
  const status=$('workletDrumTimingStatus');
  if(status)status.textContent=workletDrumTimingStatus(enabled,getSupport());
 };
 if(input){
  input.checked=enabled;
  input.addEventListener('change',()=>{
   enabled=input.checked===true;
   try{storage?.setItem(WORKLET_DRUM_TIMING_KEY,enabled?'on':'off')}catch{/* private mode: keep for this session */}
   refresh();
   onChange(enabled);
  });
 }
 refresh();
 return {
  get enabled(){return enabled},
  /** True when the worklet should play the drums now. */
  active(){return enabled&&workletDrumsSupported(getSupport())},
  refresh
 };
}

export const WORKLET_GAME_ARP_TIMING_KEY='project6581.worklet-game-arp-timing';

/** Whether the loaded worklet modules can play the Game Arp (bundle API v9+, self-test passed). */
export function workletGeneratorsSupported(support){
 return support?.available===true&&support.selfTest?.ok===true&&Number(support.version)>=9;
}

/** Status line under the "Worklet Game Arp timing" checkbox. */
export function workletGameArpTimingStatus(enabled,support){
 if(!enabled)return 'Off: the browser’s page timer steps the Game Arp.';
 if(!support)return 'On: waiting for the audio engine to start.';
 if(!workletGeneratorsSupported(support)){
  const why=!support.available?'sequencer modules did not load':
   support.selfTest?.ok!==true?'self-test failed':'modules too old (v'+support.version+')';
  return 'Unavailable ('+why+'): the browser’s page timer steps the Game Arp.';
 }
 return 'On: the audio engine steps the Game Arp and plays every note.';
}

/**
 * Prefs → "Audio-thread Game Arp clock" (on by default since G5a; an explicit choice is
 * saved in this browser, so a browser that turned it off stays off).
 * While it is on, the worklet also writes the notes (G2 note controller).
 */
export function mountWorkletGameArpTimingPref($,{storage=globalThis.localStorage,getSupport=()=>null,onChange=()=>{}}={}){
 const input=$('workletGameArpTiming');
 let enabled=true;
 try{enabled=storage?.getItem(WORKLET_GAME_ARP_TIMING_KEY)!=='off'}catch{enabled=true}
 const refresh=()=>{
  const status=$('workletGameArpTimingStatus');
  if(status)status.textContent=workletGameArpTimingStatus(enabled,getSupport());
 };
 if(input){
  input.checked=enabled;
  input.addEventListener('change',()=>{
   enabled=input.checked===true;
   try{storage?.setItem(WORKLET_GAME_ARP_TIMING_KEY,enabled?'on':'off')}catch{/* private mode: keep for this session */}
   refresh();
   onChange(enabled);
  });
 }
 refresh();
 return {
  get enabled(){return enabled},
  /** True when the worklet modules can play the Game Arp and the setting is on. */
  supported(){return enabled&&workletGeneratorsSupported(getSupport())},
  refresh
 };
}

export const FX_ALIGN_KEY='project6581.fx-align';

export function fxAlignStatus(enabled){
 return enabled?'On: the chain with less effect delay waits for the other, so synth and drums stay in time. Playing keys can feel up to 15 ms later.':'Off: each chain plays as soon as its own effects allow. Drums and synth can be a few ms apart when their effects differ.';
}

/** Prefs: Align chains (off by default). */
export function mountFxAlignPref($,{storage=globalThis.localStorage,onChange=()=>{}}={}){
 const input=$('fxAlign');
 let enabled=false;
 try{enabled=storage?.getItem(FX_ALIGN_KEY)==='on'}catch{enabled=false}
 const refresh=()=>{
  const status=$('fxAlignStatus');
  if(status)status.textContent=fxAlignStatus(enabled);
 };
 if(input){
  input.checked=enabled;
  input.addEventListener('change',()=>{
   enabled=input.checked===true;
   try{storage?.setItem(FX_ALIGN_KEY,enabled?'on':'off')}catch{/* private mode: keep for this session */}
   refresh();
   onChange(enabled);
  });
 }
 refresh();
 return {get enabled(){return enabled},refresh};
}

export const FX_DC_BLOCK_KEY='project6581.fx-dc-block';

export function fxDcBlockStatus(enabled){
 return enabled?'On: 20 Hz high-pass on the master bus, effects on or bypassed. No DC offset in the output or recordings.':'Off: no high-pass. DC offset from the chips can reach the output and recordings.';
}

/**
 * Prefs: the DC blocker (20 Hz low cut) at the end of the master effects chain.
 * On by default; a device setting, not saved in patches.
 */
export function mountFxDcBlockPref($,{storage=globalThis.localStorage,onChange=()=>{}}={}){
 const input=$('fxDcBlock');
 let enabled=true;
 try{enabled=storage?.getItem(FX_DC_BLOCK_KEY)!=='off'}catch{enabled=true}
 const refresh=()=>{
  const status=$('fxDcBlockStatus');
  if(status)status.textContent=fxDcBlockStatus(enabled);
 };
 if(input){
  input.checked=enabled;
  input.addEventListener('change',()=>{
   enabled=input.checked===true;
   try{storage?.setItem(FX_DC_BLOCK_KEY,enabled?'on':'off')}catch{/* private mode: keep for this session */}
   refresh();
   onChange(enabled);
  });
 }
 refresh();
 return {get enabled(){return enabled},refresh};
}

export const FORCE_8580_KEY='project6581.force-8580';
export function force8580Status(enabled){
 return enabled
  ?'On: every SID runs as an 8580 (about 25% less CPU per chip). Patches keep their saved chip model.'
  :'Off: each SID uses the chip model saved in its patch.';
}
/**
 * Prefs: run every SID as an 8580 (lighter on slow CPUs; changes the sound).
 * Off by default; a device setting, never saved in patches.
 */
export function mountForce8580Pref($,{storage=globalThis.localStorage,onChange=()=>{}}={}){
 const input=$('force8580');
 let enabled=false;
 try{enabled=storage?.getItem(FORCE_8580_KEY)==='on'}catch{enabled=false}
 const refresh=()=>{
  const status=$('force8580Status');
  if(status)status.textContent=force8580Status(enabled);
 };
 if(input){
  input.checked=enabled;
  input.addEventListener('change',()=>{
   enabled=input.checked===true;
   try{storage?.setItem(FORCE_8580_KEY,enabled?'on':'off')}catch{/* private mode: keep for this session */}
   refresh();
   onChange(enabled);
  });
 }
 refresh();
 return {get enabled(){return enabled},get model(){return enabled?8580:null},refresh};
}

export const RELEASE_SILENCE_KEY='project6581.release-silence';
export function releaseSilenceStatus(enabled){
 return enabled
  ?'On: each voice’s waveform is cleared once its release stage ends, as in C64 music players.'
  :'Off: voices keep the authentic faint SID leakage after release; effects can bring it up.';
}
/**
 * Prefs: silence voices after release (clear waveform bits once the SR release
 * time has run out). On by default; a device setting, never saved in patches.
 */
export function mountReleaseSilencePref($,{storage=globalThis.localStorage,onChange=()=>{}}={}){
 const input=$('releaseSilence');
 let enabled=true;
 try{enabled=storage?.getItem(RELEASE_SILENCE_KEY)!=='off'}catch{enabled=true}
 const refresh=()=>{const status=$('releaseSilenceStatus');if(status)status.textContent=releaseSilenceStatus(enabled)};
 if(input){
  input.checked=enabled;
  input.addEventListener('change',()=>{
   enabled=input.checked===true;
   try{storage?.setItem(RELEASE_SILENCE_KEY,enabled?'on':'off')}catch{/* private mode: keep for this session */}
   refresh();onChange(enabled);
  });
 }
 refresh();
 return {get enabled(){return enabled},refresh};
}
