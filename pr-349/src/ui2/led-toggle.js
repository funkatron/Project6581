// UI v2 LED toggle (`ss-led`): a light button with an LED, over an existing checkbox.
// The button (aria-pressed) is the accessible control; the checkbox stays in the
// DOM, hidden, keeping its id, and is written through ui-control.js so its
// `change` listeners run as in v1.
import {setControlChecked} from '../ui-control.js?v=0.105.1+20261212T123642685Z';

/**
 * @param {object} options label, name; className replaces the `ss-led` look;
 *   events: what a tap fires on the checkbox (a v1 click fires input then change,
 *   so pass ['input','change'] for a checkbox whose listener is on `input`).
 */
export function mountLedToggle(checkbox,{label='',name=label,className='ss-led',events=['change'],doc=globalThis.document}={}){
 const button=doc.createElement('button');
 button.type='button';
 button.className=className;
 button.textContent=label;
 if(name!==label)button.setAttribute('aria-label',name);
 const render=()=>{
  button.setAttribute('aria-pressed',checkbox.checked?'true':'false');
  button.disabled=checkbox.disabled;
 };
 button.addEventListener('click',()=>{
  if(checkbox.disabled)return;
  if(setControlChecked(checkbox,!checkbox.checked,{emitChange:false})){
   for(const type of events)checkbox.dispatchEvent(new Event(type,{bubbles:true}));
  }
  render();
 });
 if(checkbox.parentNode)checkbox.parentNode.insertBefore(button,checkbox);
 checkbox.classList.add('ss-native-hidden');
 checkbox.setAttribute('aria-hidden','true');
 checkbox.tabIndex=-1;
 checkbox.addEventListener('change',render);
 render();
 return {element:button,checkbox,refresh:render};
}

/** Display-only LED (lane audible, gate): not a control, so role=img with a spoken state. */
export function createLedIndicator({label='',onText='on',offText='off',doc=globalThis.document}={}){
 const el=doc.createElement('span');
 el.className='ss-led-indicator';
 el.setAttribute('role','img');
 let lit=false;
 const render=()=>{
  el.classList.toggle('is-lit',lit);
  el.setAttribute('aria-label',label+', '+(lit?onText:offText));
 };
 render();
 return {element:el,setLit(next){next=Boolean(next);if(next!==lit){lit=next;render()}},get lit(){return lit}};
}
