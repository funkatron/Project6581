// Hands a JSON file to the person: an export of presets, kits, grooves or sequences, or a diagnostics report.
//
// Safari on the iPad loses a file it is given as a blob: address ("WebKitBlobResource error 1", Edward,
// 2026-12-28). There the file goes to the share sheet, where people choose Save to Files, and the visible
// link carries the file's contents itself. Everywhere else a blob: address is clicked, as before.

const TEXT=Object.freeze({
 link:'Download JSON',
 ready:'File ready · tap Download JSON if it did not download',
 shared:'File ready · choose Save to Files, or tap Download JSON',
 shareFailed:'The share sheet did not open · tap Download JSON'
});
const JSON_TYPE='application/json';
/** For the link: a type that Safari has no viewer for, so it saves the file instead of showing it. */
const SAVE_TYPE='application/octet-stream';
const BASE64_PIECE=32768;

/** Safari, or another browser on its engine, on an iPad or iPhone. The iPad app saves in its own way (platform/ipad-save.js). */
export function touchSafari({nav=globalThis.navigator,capacitor=globalThis.Capacitor}={}){
 const agent=nav?.userAgent??'';
 return !capacitor?.isNativePlatform?.()&&(nav?.maxTouchPoints??0)>1&&/AppleWebKit/.test(agent)&&!/Chrome|Chromium|Edg\/|Android/.test(agent);
}

function dataAddress(text){
 const bytes=new TextEncoder().encode(text);
 let binary='';
 for(let start=0;start<bytes.length;start+=BASE64_PIECE)binary+=String.fromCharCode(...bytes.subarray(start,start+BASE64_PIECE));
 return 'data:'+SAVE_TYPE+';base64,'+btoa(binary);
}

/**
 * Call it straight from a tap: the share sheet opens only then. `anchor` is the link that stays on screen
 * as the second way to the file; its last blob: address is given back. `say` shows a status line.
 */
export function exportJsonFile({text,filename,anchor,say=()=>{},nav=globalThis.navigator,capacitor=globalThis.Capacitor}){
 if(anchor.href?.startsWith?.('blob:'))URL.revokeObjectURL(anchor.href);
 const onTouchSafari=touchSafari({nav,capacitor});
 anchor.href=onTouchSafari?dataAddress(text):URL.createObjectURL(new Blob([text],{type:JSON_TYPE}));
 anchor.download=filename;anchor.textContent=TEXT.link;anchor.hidden=false;
 if(onTouchSafari){
  const share={files:[new File([text],filename,{type:JSON_TYPE})]};
  if(nav.canShare?.(share)){
   say(TEXT.shared);
   // Closing the sheet without choosing is not a failure.
   nav.share(share).catch(error=>{if(error?.name!=='AbortError')say(TEXT.shareFailed)});
   return;
  }
 }
 anchor.click();
 say(TEXT.ready);
}
