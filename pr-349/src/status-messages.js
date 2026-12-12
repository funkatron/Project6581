// Short messages for the status footer under the keyboard (UI v2, src/ui2/status-footer.js).
// Any module can post one; the footer shows the latest for a few seconds. Posting
// is an event on the document, so modules need no reference to the footer and
// nothing breaks when there is none (tests, the v1 layout).

export const STATUS_EVENT='ss-status';

/** Show `text` in the status footer. `ms`: how long (0 keeps it until the next message). */
export function announceStatus(text,{ms,doc=globalThis.document}={}){
 const message=String(text??'').trim();
 if(!message||!doc?.dispatchEvent||typeof CustomEvent!=='function')return false;
 doc.dispatchEvent(new CustomEvent(STATUS_EVENT,{detail:{text:message,ms}}));
 return true;
}
