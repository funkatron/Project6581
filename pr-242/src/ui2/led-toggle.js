// UI v2 LED toggle (`ss-led`): a light button with an LED, over an existing checkbox.
// The button (aria-pressed) is the accessible control; the checkbox stays in the
// DOM, hidden, keeping its id, and is written through ui-control.js so its
// `change` listeners run as in v1.
import {setControlChecked} from '../ui-control.js?v=0.41.0+20261202T171203777Z';

export function mountLedToggle(checkbox,{label='',name=label,doc=globalThis.document}={}){
 const button=doc.createElement('button');
 button.type='button';
 button.className='ss-led';
 button.textContent=label;
 if(name!==label)button.setAttribute('aria-label',name);
 const render=()=>{
  button.setAttribute('aria-pressed',checkbox.checked?'true':'false');
  button.disabled=checkbox.disabled;
 };
 button.addEventListener('click',()=>{
  if(checkbox.disabled)return;
  setControlChecked(checkbox,!checkbox.checked);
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
