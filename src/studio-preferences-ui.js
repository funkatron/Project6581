export function mountPreferencesDialog($){
 const dialog=$('preferencesDialog');
 // The boot mounts it too when the studio fails to start, so Prefs still opens; once only.
 if(!dialog||dialog.dataset.mounted)return;
 dialog.dataset.mounted='1';
 $('preferencesOpen')?.addEventListener('click',()=>dialog.showModal());
 $('preferencesClose')?.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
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
