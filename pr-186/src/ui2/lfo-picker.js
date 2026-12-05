// UI v2 LFO target picker (board `Picker`): a popover beside an LFO's target
// readout with an Engines row (All, SID 1–3) and the target parameters grouped
// as Oscillators · Envelope · Filter · Mix · Voices. It writes the LFO's native
// Engines and Target selects through setControlValue (one `change` each), so
// sid-studio's LFO listeners run exactly as with the v1 panel.
// Opening reads layout once; nothing here runs on the audio path.
import {setControlValue} from '../ui-control.js?v=0.63.10+20261205T190755142Z';
import {LFO_TARGET_GROUPS,LFO_ENGINE_CHOICES,LFO_TARGET_LABELS_LONG,showPulseTargets,lfoEngineTint} from './synth-logic.js?v=0.63.10+20261205T190755142Z';

const SVG_NS='http://www.w3.org/2000/svg';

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
 const dialog=el(doc,'div','ss-picker');
 dialog.setAttribute('role','dialog');
 dialog.setAttribute('aria-label',name+' target');
 dialog.tabIndex=-1;
 const head=el(doc,'div','ss-picker__head');
 const title=el(doc,'h2','ss-picker__title',name+' · Target');
 const current=el(doc,'span','ss-picker__current');
 const close=el(doc,'button','ss-picker__close');
 close.type='button';
 close.setAttribute('aria-label','Close');
 const x=doc.createElementNS?doc.createElementNS(SVG_NS,'svg'):doc.createElement('svg');
 x.setAttribute('viewBox','0 0 24 24');
 x.setAttribute('aria-hidden','true');
 const xp=doc.createElementNS?doc.createElementNS(SVG_NS,'path'):doc.createElement('path');
 xp.setAttribute('d','M5 5 L19 19 M19 5 L5 19');
 x.append(xp);
 close.append(x);
 head.append(title,el(doc,'span','ss-picker__spacer'),current,close);
 const enginesRow=el(doc,'div','ss-picker__row');
 const enginesLab=el(doc,'div','ss-picker__lab','Engines');
 const enginesGrid=el(doc,'div','ss-picker__grid');
 enginesGrid.setAttribute('role','group');
 enginesGrid.setAttribute('aria-label',name+' engines');
 enginesRow.append(enginesLab,enginesGrid);
 const rule=el(doc,'div','ss-picker__rule');
 const targets=el(doc,'div','ss-picker__targets');
 const arrow=el(doc,'div','ss-picker__arrow');
 arrow.setAttribute('aria-hidden','true');
 dialog.append(head,enginesRow,rule,targets,arrow);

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

 let open=false;
 const onKey=event=>{if(event.key==='Escape'){event.preventDefault();api.close()}};
 const onOutside=event=>{
  if(!open)return;
  const t=event.target;
  if(dialog.contains(t)||anchor.contains(t))return;
  api.close({restoreFocus:false});
 };
 close.addEventListener('click',()=>api.close());
 dialog.addEventListener('keydown',onKey);

 const api={
  element:dialog,
  get isOpen(){return open},
  open(){
   if(open)return;
   render();
   doc.body.append(dialog);
   open=true;
   anchor.setAttribute('aria-expanded','true');
   const a=anchor.getBoundingClientRect?.()??{left:0,right:0,top:0,bottom:0};
   const size={width:dialog.offsetWidth||0,height:dialog.offsetHeight||0};
   const view={width:win?.innerWidth??1366,height:win?.innerHeight??1024};
   const {left,top}=pickerPlacement(a,size,view);
   dialog.style.setProperty('left',left+'px');
   dialog.style.setProperty('top',top+'px');
   const flipped=left<a.left;
   dialog.classList.toggle('is-flipped',flipped);
   const arrowY=Math.max(12,Math.min(size.height-28,(a.top+a.bottom)/2-top-8));
   arrow.style.setProperty('top',arrowY+'px');
   doc.addEventListener('pointerdown',onOutside,true);
   (engineButtons.find(b=>b.getAttribute('aria-pressed')==='true')??engineButtons[0]).focus?.();
  },
  close({restoreFocus=true}={}){
   if(!open)return;
   open=false;
   dialog.remove();
   anchor.setAttribute('aria-expanded','false');
   doc.removeEventListener('pointerdown',onOutside,true);
   if(restoreFocus)anchor.focus?.();
   onClose();
  },
  render
 };
 return api;
}
