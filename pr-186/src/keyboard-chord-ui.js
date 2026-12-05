import {setControlValue} from './ui-control.js?v=0.63.10+20261205T190755142Z';

export function mountKeyboardChordUi($,{onChange,turnOffGame}){
 const toggle=$('chordToggle'),options=$('chordOptions'),panel=$('chordSettings');
 const shape=$('chordShape'),inversion=$('chordInversion'),readout=$('chordReadout');
 toggle.addEventListener('click',event=>{
  onChange({enabled:toggle.getAttribute('aria-pressed')!=='true'});
  if(event.detail)toggle.blur();
 });
 shape.addEventListener('change',()=>onChange({shape:shape.value}));
 inversion.addEventListener('change',()=>onChange({inversion:Number(inversion.value)}));
 $('chordStopGame').addEventListener('click',turnOffGame);
 // Picker buttons (LFO target picker style) write the native selects, which stay the source of truth.
 const SHAPE_LABELS={major:'Major',minor:'Minor',sus2:'Sus2',sus4:'Sus4',diminished:'Dim',augmented:'Aug','in-key':'In Key'};
 const INVERSION_LABELS=['Root','1st','2nd'];
 const pickButtons=(host,select,labels)=>[...select.options].map((option,i)=>{
  const button=document.createElement('button');
  button.type='button';
  button.className='ss-picker__btn';
  button.dataset.value=option.value;
  button.textContent=labels[option.value]??labels[i]??option.textContent;
  button.setAttribute('aria-label',option.textContent);
  button.addEventListener('click',()=>{if(select.value!==option.value){select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}))}});
  host?.append(button);
  return button;
 });
 const shapeButtons=pickButtons($('chordShapeButtons'),shape,SHAPE_LABELS);
 const inversionButtons=pickButtons($('chordInversionButtons'),inversion,INVERSION_LABELS);
 $('chordSettingsClose')?.addEventListener('click',()=>{panel.hidePopover();options.focus()});
 // The keyboard drawer clips its contents. A native popover renders above it
 // and dismisses on Escape or an outside tap, without moving the drawer.
 options.addEventListener('click',()=>{
  if(panel.matches(':popover-open')){panel.hidePopover();return}
  panel.showPopover();
  const anchor=options.getBoundingClientRect();
  const {width,height}=panel.getBoundingClientRect();
  // Above the ▾ button, arrow pointing down at it (the LFO picker's arrow, turned).
  const left=Math.max(8,Math.min(anchor.left+anchor.width/2-width/2,window.innerWidth-width-8));
  panel.style.left=left+'px';
  panel.style.top=Math.max(8,anchor.top-height-14)+'px';
  panel.style.setProperty('--arrow-x',Math.round(anchor.left+anchor.width/2-left)+'px');
 });
 panel.addEventListener('toggle',()=>options.setAttribute('aria-expanded',String(panel.matches(':popover-open'))));
 $('keyboardToggle').addEventListener('click',()=>{if(panel.matches(':popover-open'))panel.hidePopover()});
 return function render(settings,{status,detail,gameOn,checklist=[]}){
  const needs=$('chordNeeds');
  if(needs){
   needs.replaceChildren(...checklist.map(item=>{
    const li=document.createElement('li');
    li.className='is-'+item.state;
    li.textContent=item.text;
    return li;
   }));
  }
  toggle.setAttribute('aria-pressed',String(settings.enabled));
  setControlValue(shape,settings.shape,{emitChange:false});
  setControlValue(inversion,settings.inversion,{emitChange:false});
  for(const button of shapeButtons)button.setAttribute('aria-pressed',String(button.dataset.value===settings.shape));
  for(const button of inversionButtons)button.setAttribute('aria-pressed',String(Number(button.dataset.value)===settings.inversion));
  const current=$('chordPickerCurrent');
  if(current)current.textContent=status;
  readout.textContent=status;
  readout.title=detail;
  $('chordDetail').textContent=detail;
  $('chordStopGame').hidden=!gameOn;
 };
}
