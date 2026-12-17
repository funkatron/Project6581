// UI v2 picker field (`ss-readout`): a light button with a chevron over an
// existing <select>; tapping opens a popover list of its options. The select
// stays in the DOM, hidden, keeping its id; a choice is written through
// ui-control.js, so its `change` listeners run as in v1. Esc or a tap outside
// closes the list and focus returns to the field.
import {setControlValue} from '../ui-control.js?v=0.159.0+20261217T222312306Z';

/** Where to put the popover: under the field, or above it when there is no room below. */
export function popoverPlacement(field,{height,viewportHeight,gap=4,margin=8}){
 const below=field.bottom+gap;
 const roomBelow=viewportHeight-margin-below,roomAbove=field.top-gap-margin;
 if(height<=roomBelow)return {left:field.left,top:below,above:false,maxHeight:null};
 if(height<=roomAbove)return {left:field.left,top:field.top-gap-height,above:true,maxHeight:null};
 // Too tall for either side: use the roomier one and scroll the list (never past the bottom).
 if(roomBelow>=roomAbove)return {left:field.left,top:below,above:false,maxHeight:Math.max(0,roomBelow)};
 return {left:field.left,top:margin,above:true,maxHeight:Math.max(0,roomAbove)};
}

/** Option index reached by a key in the list, or -1. */
export function listTarget(key,index,count){
 if(key==='ArrowDown')return Math.min(count-1,index+1);
 if(key==='ArrowUp')return Math.max(0,index-1);
 if(key==='Home')return 0;
 if(key==='End')return count-1;
 return -1;
}

/**
 * @param {object} options label, name, vertical; host puts the field elsewhere
 *   (the select stays where it is); hideNative:false leaves the select visible
 *   where it is (a page not yet rebuilt still shows it); display(option) → the
 *   field's short text (the list and the spoken name keep the option text).
 */
export function mountReadout(select,{label='',name=label,vertical=false,host=null,hideNative=true,
 display=option=>option.textContent,doc=globalThis.document,win=globalThis.window}={}){
 const button=doc.createElement('button');
 button.type='button';
 button.className='ss-readout'+(vertical?' ss-readout--v':'');
 button.setAttribute('aria-haspopup','listbox');
 button.setAttribute('aria-expanded','false');
 const lab=doc.createElement('span');
 lab.className='ss-readout__lab';
 lab.textContent=label;
 lab.setAttribute('aria-hidden','true');
 const lcd=doc.createElement('span');
 lcd.className='ss-readout__lcd';
 lcd.setAttribute('aria-hidden','true');
 button.append(lab,lcd);

 const selected=()=>[...select.options].find(o=>o.value===select.value)??null;
 const render=()=>{
  const option=selected();
  lcd.textContent=option?display(option):'';
  button.setAttribute('aria-label',name+', '+(option?option.textContent:''));
  button.disabled=select.disabled;
 };

 let list=null,items=[],removeOutside=null;
 const close=({focus=true}={})=>{
  if(!list)return;
  list.remove();
  list=null;items=[];
  removeOutside?.();removeOutside=null;
  button.setAttribute('aria-expanded','false');
  if(focus)button.focus();
 };
 const choose=index=>{
  if(select.options[index]?.disabled)return;
  setControlValue(select,select.options[index].value);
  render();
  close();
 };
 const open=()=>{
  if(list||select.disabled)return;
  list=doc.createElement('div');
  list.className='ss-popover';
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label',name);
  items=[...select.options].map((option,index)=>{
   const item=doc.createElement('div');
   item.className='ss-popover__item';
   item.setAttribute('role','option');
   item.tabIndex=-1;
   item.textContent=option.textContent;
   item.setAttribute('aria-selected',option.value===select.value?'true':'false');
   if(option.disabled)item.setAttribute('aria-disabled','true');
   item.addEventListener('click',()=>choose(index));
   item.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' '){event.preventDefault?.();choose(index);return}
    if(event.key==='Escape'||event.key==='Tab'){event.preventDefault?.();close();return}
    const next=listTarget(event.key,index,items.length);
    if(next>=0){event.preventDefault?.();items[next].focus()}
   });
   return item;
  });
  // An <optgroup>'s label shows as a header before its first option; headers are not
  // options, so the keys above (which step through `items`) never land on them.
  let group=null;
  [...select.options].forEach((option,index)=>{
   const parent=option.parentNode;
   const inGroup=parent?.tagName==='OPTGROUP'?parent:null;
   if(inGroup&&inGroup!==group){
    const header=doc.createElement('div');
    header.className='ss-popover__group';
    header.setAttribute('role','presentation');
    header.textContent=inGroup.label??inGroup.getAttribute?.('label')??'';
    list.append(header);
   }
   group=inGroup;
   list.append(items[index]);
  });
  doc.body.append(list);
  // Layout reads happen on open only, never while audio-critical gestures run.
  const field=button.getBoundingClientRect();
  const height=list.getBoundingClientRect().height;
  const place=popoverPlacement(field,{height,viewportHeight:win?.innerHeight??Infinity});
  list.style.left=place.left+'px';
  list.style.top=place.top+'px';
  if(place.maxHeight!=null)list.style.maxHeight=place.maxHeight+'px';
  list.style.minWidth=field.width+'px';
  button.setAttribute('aria-expanded','true');
  const outside=event=>{if(list&&!list.contains(event.target)&&!button.contains(event.target))close({focus:false})};
  doc.addEventListener('pointerdown',outside,true);
  removeOutside=()=>doc.removeEventListener('pointerdown',outside,true);
  (items[select.selectedIndex]??items[0])?.focus();
 };
 button.addEventListener('click',()=>list?close():open());

 if(host)host.append(button);
 else if(select.parentNode)select.parentNode.insertBefore(button,select);
 if(hideNative){
  select.classList.add('ss-native-hidden');
  select.setAttribute('aria-hidden','true');
  select.tabIndex=-1;
 }
 select.addEventListener('change',render);
 render();
 return {element:button,select,open,close,refresh:render,get isOpen(){return list!==null}};
}
