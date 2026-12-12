// UI v2 status footer: a short bar under the keyboard drawer for messages to the
// user. Left: the latest message posted with announceStatus() (patch loaded,
// saved…), cleared after a few seconds. Right: status the app keeps up to date
// itself (recording, download link, full screen), moved in from the old
// floating toast. One polite live region, so screen readers hear each message.
import {STATUS_EVENT} from '../status-messages.js?v=0.105.1+20261212T123642685Z';

export const FOOTER_MESSAGE_MS=6000;

export function createStatusFooter(doc,{setTimer=setTimeout,clearTimer=clearTimeout}={}){
 const footer=doc.createElement('div');
 footer.className='ss-status-footer';
 footer.id='ui2StatusFooter';
 footer.setAttribute('aria-live','polite');
 const message=doc.createElement('span');
 message.className='ss-status-footer__message';
 message.id='ui2StatusMessage';
 const persistent=doc.createElement('span');
 persistent.className='ss-status-footer__status';
 footer.append(message,persistent);
 let timer=null;
 function show(text,{ms=FOOTER_MESSAGE_MS}={}){
  if(timer!==null){clearTimer(timer);timer=null}
  message.textContent=String(text??'');
  if(ms>0&&message.textContent)timer=setTimer(()=>{timer=null;message.textContent=''},ms);
 }
 const onStatus=event=>show(event.detail?.text,{ms:event.detail?.ms??FOOTER_MESSAGE_MS});
 doc.addEventListener(STATUS_EVENT,onStatus);
 return {
  element:footer,
  show,
  /** Move a status element the app keeps current (recording, full screen) into the footer. */
  adopt(...nodes){for(const node of nodes)if(node)persistent.append(node)},
  destroy(){doc.removeEventListener(STATUS_EVENT,onStatus);if(timer!==null)clearTimer(timer);footer.remove()}
 };
}
