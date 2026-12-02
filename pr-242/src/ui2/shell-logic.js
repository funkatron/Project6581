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
 * Drawer FX toggle before the FX routing change (E5): lit while any insert is on.
 * Turning it off remembers which inserts were on; turning it on restores them.
 * With nothing on and nothing remembered there is nothing to restore.
 */
export function fxToggleState(enabled,remembered=[]){
 const on=Object.keys(enabled).filter(id=>enabled[id]);
 if(on.length)return {lit:true,available:true,next:{turnOff:on,remember:on}};
 const restore=remembered.filter(id=>id in enabled);
 return {lit:false,available:restore.length>0,next:{turnOn:restore,remember:[]}};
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
export function engineAlert({ledState,retryVisible,statusText=''}){
 if(retryVisible)return true;
 return ledState==='off'&&/fail|error|unavailable/i.test(statusText);
}
