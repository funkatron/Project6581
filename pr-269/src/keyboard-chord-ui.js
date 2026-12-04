import {setControlValue} from './ui-control.js?v=0.62.1+20261204T170628882Z';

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
 // The keyboard drawer clips its contents. A native popover renders above it
 // and dismisses on Escape or an outside tap, without moving the drawer.
 options.addEventListener('click',()=>{
  if(panel.matches(':popover-open')){panel.hidePopover();return}
  panel.showPopover();
  const anchor=options.getBoundingClientRect();
  const {width,height}=panel.getBoundingClientRect();
  panel.style.left=Math.max(8,Math.min(anchor.right-width,window.innerWidth-width-8))+'px';
  panel.style.top=Math.max(8,anchor.top-height-6)+'px';
 });
 panel.addEventListener('toggle',()=>options.setAttribute('aria-expanded',String(panel.matches(':popover-open'))));
 $('keyboardToggle').addEventListener('click',()=>{if(panel.matches(':popover-open'))panel.hidePopover()});
 return function render(settings,{status,detail,gameOn}){
  toggle.setAttribute('aria-pressed',String(settings.enabled));
  setControlValue(shape,settings.shape,{emitChange:false});
  setControlValue(inversion,settings.inversion,{emitChange:false});
  readout.textContent=status;
  readout.title=detail;
  $('chordDetail').textContent=detail;
  $('chordStopGame').hidden=!gameOn;
 };
}
