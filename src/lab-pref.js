// Prefs, Experimental: Lab (alpha). Off by default; a device setting, never saved in patches.
// The Lab tab and its panel are added to the page by scripts/sid-lab-stage-preview.mjs, with the tab hidden.

export const LAB_KEY='project6581.lab';

export function readLabEnabled(storage){
 try{return storage?.getItem(LAB_KEY)==='on'}catch{return false}
}

/**
 * Shows or hides the Lab tab as the setting says. A build without Lab has no tab: its section in Prefs stays
 * hidden. Turning Lab off while it is open goes to SYNTH, which also stops what Lab plays (lab/lab.js).
 */
export function mountLabPref($,{win=globalThis.window}={}){
 const tab=$('tabLab'),input=$('labEnabled'),section=$('experimentalPrefs');
 if(!tab||!input||!section)return null;
 // Read here: reading localStorage throws where storage is blocked.
 const storage=()=>{try{return win.localStorage}catch{return null}};
 const show=enabled=>{
  if(!enabled&&tab.getAttribute('aria-selected')==='true')$('tabVoice').click();
  tab.hidden=!enabled;
 };
 section.hidden=false;
 input.checked=readLabEnabled(storage());
 input.addEventListener('change',()=>{
  try{storage()?.setItem(LAB_KEY,input.checked?'on':'off')}catch{/* private mode: keep for this session */}
  show(input.checked);
 });
 show(input.checked);
 return {get enabled(){return input.checked}};
}
