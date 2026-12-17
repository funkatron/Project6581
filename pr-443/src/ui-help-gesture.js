import {openHelp} from './ui-help-dialog.js?v=0.159.0+20261217T222312306Z';

export function bindHelpGesture(element,{helpId,label=null,onTap=null,longMs=550,moveTolerance=10,$=id=>document.getElementById(id)}={}){
 if(!element||!helpId)return;
 let timer=null;
 let startX=0;
 let startY=0;
 let longFired=false;
 const clear=()=>{if(timer){clearTimeout(timer);timer=null}};
 element.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  longFired=false;
  startX=event.clientX;
  startY=event.clientY;
  clear();
  timer=setTimeout(()=>{
   longFired=true;
   const name=label||element.getAttribute('aria-label')||element.textContent?.trim()||'control';
   openHelp(helpId,{leadIn:'You long-pressed '+name+'.',$});
  },longMs);
 });
 element.addEventListener('pointermove',event=>{
  if(!timer)return;
  if(Math.hypot(event.clientX-startX,event.clientY-startY)>moveTolerance)clear();
 });
 element.addEventListener('pointerup',event=>{
  clear();
  if(longFired){event.preventDefault();return}
  if(onTap)onTap(event);
 });
 element.addEventListener('pointercancel',clear);
 // The release after a long press still produces a click; keep it from running the control's action.
 element.addEventListener('click',event=>{
  if(!longFired)return;
  longFired=false;
  event.preventDefault();
  event.stopImmediatePropagation();
 },true);
 element.addEventListener('keydown',()=>{longFired=false});
 // Keyboard activation and programmatic clicks (MIDI buttons) have no pointer: detail 0.
 if(onTap)element.addEventListener('click',event=>{if(event.detail===0)onTap(event)});
 element.addEventListener('contextmenu',event=>{
  event.preventDefault();
  openHelp(helpId,{leadIn:'Help',$});
 });
}
