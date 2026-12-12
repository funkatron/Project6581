// UI v2 Switch (`ss-switch`): 2–4 stacked positions over an existing <select>.
// The buttons are the accessible control (radiogroup, roving tabindex, arrow
// keys). The select stays in the DOM, hidden, keeping its id; every choice is
// written to it through ui-control.js, so its `change` listeners run as in v1.
import {setControlValue} from '../ui-control.js?v=0.105.1+20261212T123642685Z';

/** Index reached by an arrow key in a vertical radiogroup (wraps), or -1. */
export function arrowTarget(key,index,count){
 if(count<1)return -1;
 if(key==='ArrowDown'||key==='ArrowRight')return (index+1)%count;
 if(key==='ArrowUp'||key==='ArrowLeft')return (index-1+count)%count;
 if(key==='Home')return 0;
 if(key==='End')return count-1;
 return -1;
}

const SVG_NS='http://www.w3.org/2000/svg';

/** Stroke icon (24 × 12) for a switch position, as on the SYNTH board's Wave switch. */
function waveIcon(doc,d){
 const make=tag=>doc.createElementNS?doc.createElementNS(SVG_NS,tag):doc.createElement(tag);
 const svg=make('svg');
 svg.setAttribute('viewBox','0 0 24 12');
 svg.setAttribute('class','ss-switch__icon');
 svg.setAttribute('aria-hidden','true');
 const path=make('path');
 path.setAttribute('d',d);
 svg.append(path);
 return svg;
}

/**
 * @param {HTMLSelectElement} select existing select (moved into the skin, hidden)
 * @param {object} options label, labels (value → short text, defaults to option text), name for ARIA,
 *   icons (value → SVG path in a 24 × 12 box; the option text becomes the button's name)
 */
export function mountSwitch(select,{label='',labels={},icons={},name=label,inset=false,doc=globalThis.document}={}){
 const root=doc.createElement('div');
 root.className='ss-switch'+(inset?' ss-switch--inset':'');
 const lab=doc.createElement('span');
 lab.className='ss-switch__lab';
 lab.textContent=label;
 lab.setAttribute('aria-hidden','true');
 const group=doc.createElement('div');
 group.className='ss-switch__opts';
 group.setAttribute('role','radiogroup');
 group.setAttribute('aria-label',name);

 const options=[...select.options];
 const buttons=options.map((option,index)=>{
  const button=doc.createElement('button');
  button.type='button';
  button.setAttribute('role','radio');
  if(icons[option.value]){
   button.append(waveIcon(doc,icons[option.value]));
   button.setAttribute('aria-label',option.textContent);
   button.title=option.textContent;
  }else{
   button.textContent=labels[option.value]??option.textContent;
   if(labels[option.value]&&labels[option.value]!==option.textContent)button.setAttribute('aria-label',option.textContent);
  }
  button.dataset.value=option.value;
  button.addEventListener('click',()=>choose(index));
  button.addEventListener('keydown',event=>{
   const next=arrowTarget(event.key,index,buttons.length);
   if(next<0)return;
   event.preventDefault?.();
   choose(next);
   buttons[next].focus();
  });
  return button;
 });

 function choose(index){
  if(select.disabled)return;
  setControlValue(select,options[index].value);
  render();
 }
 function render(){
  for(const button of buttons){
   const on=button.dataset.value===select.value;
   button.setAttribute('aria-checked',on?'true':'false');
   button.tabIndex=on?0:-1;
   button.disabled=select.disabled;
  }
 }

 if(select.parentNode)select.parentNode.insertBefore(root,select);
 select.classList.add('ss-native-hidden');
 select.setAttribute('aria-hidden','true');
 select.tabIndex=-1;
 group.append(...buttons);
 root.append(lab,group,select);
 select.addEventListener('change',render);
 render();
 return {element:root,select,buttons,refresh:render};
}
