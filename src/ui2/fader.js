// UI v2 Fader (`ss-fader`): a skin around an existing <input type=range>.
// The native range keeps its id, listeners and ARIA, stays the keyboard and
// VoiceOver target (laid invisibly over the slot), and receives the same
// `input` (while dragging) and `change` (on release) events as a v1 slider.
// Touch is relative drag; a second finger or Shift gives fine adjust (¼);
// double-tap resets to `defaultValue` when the consumer provides one.
// orientation 'bar' is the design system's level bar (drum lane levels): a horizontal
// fader drawn as a fill behind its label and value, the whole bar being the touch area.
import {setControlValue} from '../ui-control.js?v=__BUILD_ID__';
import {valueToPos,snapValue,createRelativeDrag} from './fader-math.js?v=__BUILD_ID__';

export const DOUBLE_TAP_MS=300;
export const TAP_SLOP_PX=6;

function make(doc,tag,className){
 const el=doc.createElement(tag);
 if(className)el.className=className;
 return el;
}

/** min/max/step of a native range, as numbers (`step="any"` → no snapping). */
export function rangeOf(input,{curve='linear',step}={}){
 const min=input.min===''||input.min==null?0:Number(input.min);
 const max=input.max===''||input.max==null?100:Number(input.max);
 let s=step;
 if(s==null)s=input.step==='any'?0:input.step===''||input.step==null?1:Number(input.step);
 return {min,max,step:s,curve};
}

/**
 * @param {HTMLInputElement} input existing range input (moved into the skin)
 * @param {object} options label, color (sid1|sid2|sid3|global|kick|snare|hat),
 *   curve (linear|log|db), step (override), defaultValue, format(value) → text,
 *   spoken(value) → the text a screen reader gets when `format` is abbreviated,
 *   track (px, lengthens the slot), orientation (vertical|horizontal|bar: a horizontal
 *   fader drags left-right and reads its travel from the ticks' width; a bar is a
 *   horizontal fader whose whole box is the touch area), now() for tests
 */
export function mountFader(input,{label='',color='global',curve='linear',step,defaultValue=null,
 format=value=>String(value),spoken=null,track=null,orientation='vertical',doc=globalThis.document,now=()=>performance.now()}={}){
 const bar=orientation==='bar';
 const horizontal=bar||orientation==='horizontal';
 const range=rangeOf(input,{curve,step});
 const root=make(doc,'div','ss-fader ss-fader--'+color+(horizontal?' ss-fader--h':'')+(bar?' ss-fader--bar':''));
 const lab=make(doc,'span','ss-fader__lab');
 lab.textContent=label;
 lab.setAttribute('aria-hidden','true');
 const slot=make(doc,'div','ss-fader__slot');
 const ticks=make(doc,'div','ss-fader__ticks');
 ticks.setAttribute('aria-hidden','true');
 for(let i=0;i<5;i++)ticks.append(make(doc,'i'));
 const band=make(doc,'div','ss-fader__band');
 band.setAttribute('aria-hidden','true');
 band.hidden=true;
 const cap=make(doc,'div','ss-fader__cap');
 cap.setAttribute('aria-hidden','true');
 const val=make(doc,'span','ss-fader__val');
 val.setAttribute('aria-hidden','true');
 if(track!=null)root.style.setProperty('--fader-track','calc('+Number(track)+' * var(--u))');

 if(input.parentNode)input.parentNode.insertBefore(root,input);
 input.classList.add('ss-fader__native');
 // MIDI knobs (midi-knob-control.js) follow the same travel as a drag.
 if(curve!=='linear')input.dataset.curve=curve;
 slot.append(ticks,band,cap,input);
 root.append(lab,slot,val);

 const render=()=>{
  const value=Number(input.value);
  root.style.setProperty('--pos',valueToPos(value,range).toFixed(4));
  const text=format(value);
  val.textContent=text;
  input.setAttribute('aria-valuetext',spoken?spoken(value):text);
 };

 const commit=(value,{change=false}={})=>{
  const changed=setControlValue(input,value,{emitChange:false});
  if(changed)input.dispatchEvent(new Event('input',{bubbles:true}));
  if(change)input.dispatchEvent(new Event('change',{bubbles:true}));
  render();
  return changed;
 };

 const reset=()=>{
  if(defaultValue==null||input.disabled)return false;
  const target=snapValue(defaultValue,range);
  if(String(target)===input.value)return false;
  return commit(target,{change:true});
 };

 // Drag state: the first pointer drags; any further pointer only switches fine mode.
 // startY holds the start coordinate on the drag axis (clientX when horizontal).
 let drag=null,primary=null,startY=0,startValue='',startTime=0,moved=0,shift=false,lastTapAt=-Infinity;
 const extra=new Set();
 const syncFine=()=>drag?.setFine(shift||extra.size>0);

 slot.addEventListener('pointerdown',event=>{
  if(input.disabled)return;
  event.preventDefault?.();
  if(primary!=null){
   extra.add(event.pointerId);
   syncFine();
   return;
  }
  primary=event.pointerId;
  slot.setPointerCapture?.(event.pointerId);
  // The only layout read of the gesture: the ticks span exactly the cap's travel.
  const box=ticks.getBoundingClientRect();
  const travel=horizontal?box.width:box.height;
  startY=horizontal?event.clientX:event.clientY;startValue=input.value;startTime=now();moved=0;shift=Boolean(event.shiftKey);
  drag=createRelativeDrag({value:Number(input.value),travel,range});
  syncFine();
  root.classList.add('is-active');
 });

 slot.addEventListener('pointermove',event=>{
  if(event.pointerId!==primary||!drag)return;
  if(Boolean(event.shiftKey)!==shift){shift=Boolean(event.shiftKey);syncFine()}
  // Up and right both raise the value: createRelativeDrag takes down-positive movement.
  const dy=horizontal?startY-event.clientX:event.clientY-startY;
  moved=Math.max(moved,Math.abs(dy));
  commit(drag.move(dy));
 });

 const release=event=>{
  if(extra.delete(event.pointerId)){syncFine();return}
  if(event.pointerId!==primary)return;
  slot.releasePointerCapture?.(event.pointerId);
  primary=null;drag=null;extra.clear();
  root.classList.remove('is-active');
  if(input.value!==startValue)input.dispatchEvent(new Event('change',{bubbles:true}));
  if(event.type!=='pointerup')return;
  const at=now();
  const tap=moved<TAP_SLOP_PX&&at-startTime<DOUBLE_TAP_MS;
  if(!tap){lastTapAt=-Infinity;return}
  if(at-lastTapAt<=DOUBLE_TAP_MS){lastTapAt=-Infinity;reset();return}
  lastTapAt=at;
 };
 slot.addEventListener('pointerup',release);
 slot.addEventListener('pointercancel',release);

 // Keyboard, VoiceOver and programmatic writes through ui-control all fire events.
 input.addEventListener('input',render);
 input.addEventListener('change',render);
 render();

 return {
  element:root,input,range,reset,slot,
  /** The name's element, for a caller that puts a control of its own in its place (the EQ's Listen buttons). */
  label:lab,
  /** Redraw after a write that fired no event. */
  refresh:render,
  /** LFO modulation range in value units; null hides the band. */
  setBand(from,to){
   if(from==null||to==null){band.hidden=true;return}
   const a=valueToPos(from,range),b=valueToPos(to,range);
   root.style.setProperty('--band-lo',Math.min(a,b).toFixed(4));
   root.style.setProperty('--band-hi',Math.max(a,b).toFixed(4));
   band.hidden=false;
  },
  setDisabled(disabled){
   input.disabled=Boolean(disabled);
   root.classList.toggle('is-disabled',Boolean(disabled));
   if(disabled)root.setAttribute('inert','');else root.removeAttribute('inert');
  },
  /** Marks the playing step (accent label). */
  setCurrent(current){root.classList.toggle('is-current',Boolean(current))}
 };
}
