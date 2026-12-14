// UI v2 app shell: pure rules, kept apart from the DOM so they can be unit-tested.

/** Page switch labels in v2 (the tab ids and editor-tabs.js stay the same). */
export const PAGE_LABELS={tabVoice:'Synth',tabPlay:'Seq',tabDrum:'Drums',tabFx:'FX'};

/** Short scale name for the top-bar KEY readout ("Chromatic" → "Chrom", "Natural minor" → "Nat min"). */
export function scaleAbbrev(name){
 const words=String(name).trim().split(/\s+/).filter(Boolean);
 if(!words.length)return '';
 if(words.length===1)return words[0].length<=5?words[0]:words[0].slice(0,5);
 return words[0].slice(0,3)+' '+words.slice(1).map(w=>w.slice(0,3).toLowerCase()).join(' ');
}

export function keyReadout({keyName,scaleName,lock}){
 return {
  key:keyName,
  scale:scaleAbbrev(scaleName),
  label:'Key and scale: '+keyName+' '+String(scaleName).toLowerCase()+', scale lock '+(lock?'on':'off')
 };
}

/**
 * Drawer FX toggle (after E5 it mirrors the FX page Bypass): lit while Keys or
 * Drums goes through the effects. Turning it off (Bypass) remembers which were
 * on; turning it on restores them, or both when nothing was remembered.
 */
export function fxToggleState(input,remembered=null){
 const keys=input?.keys===true,drums=input?.drums===true;
 if(keys||drums)return {lit:true,available:true,next:{input:{keys:false,drums:false},remember:{keys,drums}}};
 const restore=remembered&&(remembered.keys||remembered.drums)?{keys:remembered.keys===true,drums:remembered.drums===true}:{keys:true,drums:true};
 return {lit:false,available:true,next:{input:restore,remember:null}};
}

/** Scale factor of the 1366 × 1024 design in this viewport (same rule as --u in tokens.css). */
export function designScale(width,height){
 const scale=Math.min(width/1366,height/1024);
 return Math.min(1.4,Math.max(0.5,scale));
}

/** Portrait note (owner, 2026-12-02): dismissible at scale ≥ 0.75, stays below that. */
export function portraitNote({width,height,dismissed=false}){
 if(width>=height)return {show:false,dismissible:false};
 // Rounded: a 1024-wide iPad in portrait is 0.7496, which the plan counts as 0.75.
 const dismissible=Math.round(designScale(width,height)*100)/100>=0.75;
 return {show:!(dismissible&&dismissed),dismissible};
}

/** Whether the Prefs button should show an engine problem. */
export function engineAlert({ledState,retryVisible,statusText='',partsFailed=false}){
 if(retryVisible||partsFailed)return true;
 return ledState==='off'&&/fail|error|unavailable/i.test(statusText);
}

/**
 * The app version from the build footer text ("Project6581 v0.58.0 · Built …").
 * An unstamped local copy still says __BUILD_VERSION__: that reads as 'dev'.
 */
export function buildVersion(text){
 const match=/\bv(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/.exec(String(text??''));
 if(match)return match[1];
 return /__BUILD_VERSION__/.test(String(text??''))?'dev':null;
}
