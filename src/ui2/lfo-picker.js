// UI v2 LFO target picker (board `Picker`): a popover beside an LFO's target
// readout with an Engines row (All, SID 1–3) and the target parameters grouped
// as Oscillators · Envelope · Filter · Mix · Voices. It writes the LFO's native
// Engines and Target selects through setControlValue (one `change` each), so
// sid-studio's LFO listeners run exactly as with the v1 panel.
// It is the shared pop-up (popup.js) with its own look and its own place: beside the readout.
// Opening reads layout once; nothing here runs on the audio path.
import {createPopup} from './popup.js?v=__BUILD_ID__';
import {setControlValue} from '../ui-control.js?v=__BUILD_ID__';
import {LFO_TARGET_GROUPS,LFO_ENGINE_CHOICES,LFO_TARGET_LABELS_LONG,showPulseTargets,lfoEngineTint} from './synth-logic.js?v=__BUILD_ID__';


function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}

/** Popover position: right of the anchor, bottoms aligned, kept inside the viewport. */
export function pickerPlacement(anchor,size,viewport,{gap=16,margin=8}={}){
 let left=anchor.right+gap;
 if(left+size.width>viewport.width-margin)left=Math.max(margin,anchor.left-gap-size.width);
 let top=anchor.bottom-size.height;
 top=Math.max(margin,Math.min(top,viewport.height-margin-size.height));
 return {left:Math.round(left),top:Math.round(top)};
}

/**
 * @param {object} options index (0-based LFO), targetSelect, enginesSelect,
 *   anchor (the readout button), waves() → wave per SID 1–3, onClose
 */
export function createLfoPicker({index,targetSelect,enginesSelect,anchor,waves=()=>[],onClose=()=>{},
 doc=globalThis.document,win=globalThis.window}){
 const name='LFO '+(index+1);
 const current=el(doc,'span','ss-picker__current');
 const enginesRow=el(doc,'div','ss-picker__row');
 const enginesLab=el(doc,'div','ss-picker__lab','Engines');
 const enginesGrid=el(doc,'div','ss-picker__grid');
 enginesGrid.setAttribute('role','group');
 enginesGrid.setAttribute('aria-label',name+' engines');
 enginesRow.append(enginesLab,enginesGrid);
 const rule=el(doc,'div','ss-picker__rule');
 const targets=el(doc,'div','ss-picker__targets');
 const popup=createPopup({anchor,title:name+' · Target',label:name+' target',closeName:'Close '+name+' target',
  classes:{root:'ss-picker',head:'ss-picker__head',title:'ss-picker__title',body:'ss-picker__body',arrow:'ss-picker__arrow'},
  extras:[el(doc,'span','ss-picker__spacer'),current],arrow:true,place,
  focus:()=>engineButtons.find(b=>b.getAttribute('aria-pressed')==='true')??engineButtons[0],
  onOpen:()=>render(),onClose,doc,win});
 const dialog=popup.element,arrow=popup.arrow;
 popup.holder.append(enginesRow,rule,targets);

 const engineButtons=LFO_ENGINE_CHOICES.map(([value,text])=>{
  const button=el(doc,'button','ss-picker__btn',text);
  button.type='button';
  button.dataset.value=value;
  button.style.setProperty('--tint','var(--'+lfoEngineTint(value)+')');
  button.addEventListener('click',()=>{
   setControlValue(enginesSelect,value);
   render();
  });
  enginesGrid.append(button);
  return button;
 });
 const groups=LFO_TARGET_GROUPS.map(group=>{
  const row=el(doc,'div','ss-picker__row');
  const lab=el(doc,'div','ss-picker__lab',group.label);
  const grid=el(doc,'div','ss-picker__grid');
  grid.setAttribute('role','group');
  grid.setAttribute('aria-label',group.label);
  const buttons=group.targets.map(([value,text])=>{
   const button=el(doc,'button','ss-picker__btn',text);
   button.type='button';
   button.dataset.value=value;
   button.addEventListener('click',()=>{
    setControlValue(targetSelect,value);
    api.close();
   });
   grid.append(button);
   return button;
  });
  row.append(lab,grid);
  targets.append(row);
  return {group,row,buttons};
 });

 function render(){
  const target=targetSelect.value,engines=enginesSelect.value;
  for(const button of engineButtons)button.setAttribute('aria-pressed',String(button.dataset.value===engines));
  const pulse=showPulseTargets({engines,waves:waves(),target});
  for(const {group,row,buttons} of groups){
   row.hidden=Boolean(group.pulseOnly&&!pulse);
   for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.value===target));
  }
  const engineText=LFO_ENGINE_CHOICES.find(([v])=>v===engines)?.[1]??'All';
  current.textContent=(LFO_TARGET_LABELS_LONG[target]??target)+' · '+engineText;
 }

 // Right of the readout with bottoms level, or left of it when there is no room; the arrow
 // points at the readout.
 function place(){
  const a=anchor.getBoundingClientRect?.()??{left:0,right:0,top:0,bottom:0};
  const size={width:dialog.offsetWidth||0,height:dialog.offsetHeight||0};
  const view={width:win?.innerWidth??1366,height:win?.innerHeight??1024};
  const {left,top}=pickerPlacement(a,size,view);
  dialog.style.setProperty('left',left+'px');
  dialog.style.setProperty('top',top+'px');
  dialog.classList.toggle('is-flipped',left<a.left);
  arrow.style.setProperty('top',Math.max(12,Math.min(size.height-28,(a.top+a.bottom)/2-top-8))+'px');
 }

 const api={
  element:dialog,
  get isOpen(){return popup.isOpen},
  open(){popup.open()},
  close(options){popup.close(options)},
  render
 };
 return api;
}
