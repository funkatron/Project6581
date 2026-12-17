// MIDI knobs → per-SID sliders (Launchkey knobs 1–8 and later MIDI Learn).
//
// Knobs move the focused SID: SID 1, 2, 3 or All, stepped by the controller's
// Track buttons. On the DRUMS page they move the drum SIDs instead: SID 4, 5, 6
// or All drums (cutoff, resonance, volume, and the bus card's envelope and pulse width). A knob writes its slider exactly as a drag does (value, then an
// `input` event, and `change` when it settles), so every view, the patch's
// unsaved mark and the audio follow the same path as the on-screen fader.
//
// Smoothing: a knob sends 128 steps, the SID filter has 2048. Each message sets
// a target and the slider glides to it over a few frames, so a cutoff sweep has
// no audible stairs.
// Pickup (soft takeover): a knob does nothing until it reaches or crosses the
// slider's position, so a patch change or a drag never makes the sound jump.
// Prefs can turn pickup off (`pickup` option): then a knob takes over at once.
// Knob position is matched in the fader's own travel (cutoff is logarithmic).
import {valueToPos,posToValue} from './ui2/fader-math.js?v=0.157.0+20261217T184938981Z';
import {rangeOf} from './ui2/fader.js?v=0.157.0+20261217T184938981Z';
import {setControlValue} from './ui-control.js?v=0.157.0+20261217T184938981Z';
import {KNOB_PARAMS} from './midi-controller-profiles.js?v=0.157.0+20261217T184938981Z';

/** Selector and fader curve for each knob parameter's slider on a melodic SID. */
export const KNOB_SLIDERS=Object.freeze({
 cutoff:{selector:'input[data-filter="cutoff"]',curve:'log',label:'Cutoff'},
 resonance:{selector:'input[data-filter="resonance"]',label:'Resonance'},
 pulse:{selector:'input[data-prop="pulse"]',label:'Pulse width'},
 attack:{selector:'input[data-prop="attack"]',label:'Attack'},
 decay:{selector:'input[data-prop="decay"]',label:'Decay'},
 sustain:{selector:'input[data-prop="sustain"]',label:'Sustain'},
 release:{selector:'input[data-prop="release"]',label:'Release'},
 volume:{selector:'input[data-filter="volume"]',label:'Volume'}
});

/**
 * Drum SIDs (4–6): the knob parameters their bus card has, as `data-drum-prop`
 * on the card's sliders (drum-slot-voice-ui.js; pulse width only for a pulse wave). Cutoff, resonance and volume
 * use the melodic selectors (the drum SID cards carry data-engine 3–5).
 */
export const DRUM_KNOB_PROPS=Object.freeze(['pulse','attack','decay','sustain','release']);

/** Focus steps for Track ◀ ▶: SID 1, SID 2, SID 3, All. */
export const FOCUS_STEPS=Object.freeze([
 Object.freeze({label:'SID 1',chips:Object.freeze([0])}),
 Object.freeze({label:'SID 2',chips:Object.freeze([1])}),
 Object.freeze({label:'SID 3',chips:Object.freeze([2])}),
 Object.freeze({label:'All',chips:Object.freeze([0,1,2])})
]);

/** Focus steps for Track ◀ ▶ on the DRUMS page: SID 4 (kick), SID 5 (snare), SID 6 (cymbals), All drums. */
export const DRUM_FOCUS_STEPS=Object.freeze([
 Object.freeze({label:'SID 4',chips:Object.freeze([3])}),
 Object.freeze({label:'SID 5',chips:Object.freeze([4])}),
 Object.freeze({label:'SID 6',chips:Object.freeze([5])}),
 Object.freeze({label:'All drums',chips:Object.freeze([3,4,5])})
]);
/** Focus step lists by set: `synth` (SID 1–3) everywhere but the DRUMS page, `drums` (SID 4–6) there. */
export const FOCUS_SETS=Object.freeze({synth:FOCUS_STEPS,drums:DRUM_FOCUS_STEPS});

/** A knob within 1.5 steps of the slider picks it up without crossing. */
export const PICKUP_TOLERANCE=1.5/127;
/** Share of the remaining distance covered each frame while gliding. */
export const GLIDE_FACTOR=0.5;
/** Within this travel, the glide lands on its target. */
const GLIDE_SNAP=0.002;

/** Whether a knob moving from `from` to `to` (0–1) reaches `slider`. */
export function knobReaches(from,to,slider){
 if(Math.abs(to-slider)<=PICKUP_TOLERANCE)return true;
 if(from==null)return false;
 return (from-slider)*(to-slider)<=0;
}

/**
 * The slider for one knob parameter on one SID: melodic sliders carry data-engine;
 * a drum SID's envelope sliders are on its bus card or its DRUMS page column (data-drum-bus 0–2 = SID 4–6).
 */
export function findKnobSlider(doc,chip,param){
 const spec=KNOB_SLIDERS[param];
 if(!spec||!doc?.querySelector)return null;
 if(chip>=3&&DRUM_KNOB_PROPS.includes(param))
  // The v1 bus card, or the DRUMS page column that adopted its faders (drum-sid-column.js).
  return doc.querySelector('[data-drum-bus="'+(chip-3)+'"] input[data-drum-prop="'+param+'"]');
 return doc.querySelector(spec.selector+'[data-engine="'+chip+'"]');
}

/**
 * @param {object} options
 * @param {(chip:number,param:string)=>HTMLInputElement|null} options.findInput
 * @param {(fn:()=>void)=>void} [options.schedule] next frame (requestAnimationFrame)
 * @param {()=>boolean} [options.pickup] whether knobs wait to reach a slider (Prefs; on by default)
 * @param {()=>('synth'|'drums')} [options.getFocusSet] which SIDs Track ◀ ▶ steps through (the DRUMS page: drums)
 * @param {(state:{focus:number,label:string,chips:number[],set:string})=>void} [options.onFocus]
 * @param {(key:string,input:HTMLInputElement,direction:'up'|'down')=>void} [options.onWaiting] a knob
 *   is not picked up yet: once per wait, with the way to turn it to reach the slider
 * @param {(key:string,input:HTMLInputElement)=>void} [options.onWrite] after each slider write
 *   (key "chip:param" for the focus-relative knobs, "map:…" for mapped sliders)
 */
export function createMidiKnobControl({findInput,schedule=fn=>setTimeout(fn,16),pickup=()=>true,getFocusSet=()=>'synth',onFocus=()=>{},onWrite=()=>{},onWaiting=()=>{}}={}){
 // One focus per set, so leaving the DRUMS page and coming back keeps each choice.
 const focusBySet={synth:0,drums:0};
 let lastSet=null;
 // Per chip:param — picked up, last knob position, value last written, glide.
 const states=new Map();
 const gliding=new Set();
 let frameQueued=false;
 const stateFor=key=>{
  let state=states.get(key);
  if(!state){state={key,picked:false,knob:null,written:null,pos:null,target:null,input:null,range:null};states.set(key,state)}
  return state;
 };
 // A slider changed by anything else (drag, patch load, a re-rendered card) must be picked up again.
 function checkOwnership(state,input){
  if(state.input!==input||(state.written!==null&&input.value!==state.written)){
   state.picked=false;state.written=null;state.pos=null;state.target=null;state.input=input;state.waitReported=null;
   return false;
  }
  return true;
 }
 function write(state,value){
  const input=state.input;
  // As a fader drag: the value, then `input`; `change` follows when the glide settles.
  if(setControlValue(input,value,{emitChange:false}))input.dispatchEvent(new Event('input',{bubbles:true}));
  state.written=input.value;
  // After the input event, so the fader's shown value (aria-valuetext) is current.
  onWrite(state.key,input);
 }
 function frame(){
  frameQueued=false;
  for(const key of [...gliding]){
   const state=states.get(key);
   if(!state?.input||!checkOwnership(state,state.input)){gliding.delete(key);continue}
   const left=state.target-state.pos;
   state.pos=Math.abs(left)<=GLIDE_SNAP?state.target:state.pos+left*GLIDE_FACTOR;
   write(state,posToValue(state.pos,state.range));
   if(state.pos===state.target){
    gliding.delete(key);
    // Settled, as a fader release: listeners that wait for `change` see it once.
    state.input.dispatchEvent(new Event('change',{bubbles:true}));
   }
  }
  if(gliding.size)queueFrame();
 }
 function queueFrame(){
  if(frameQueued)return;
  frameQueued=true;
  schedule(frame);
 }
 /**
  * Move one slider from a 0–127 controller value, with pickup and smoothing.
  * `key` names the slider's pickup state; `curve` is its fader travel.
  * Returns 'missing', 'waiting' (not picked up yet) or 'moving'.
  */
 function moveSlider(key,input,value,curve=input?.dataset?.curve??'linear'){
  if(!input||input.disabled)return 'missing';
  const knobPos=Math.max(0,Math.min(127,Number(value)||0))/127;
  const state=stateFor(key);
  checkOwnership(state,input);
  state.range=rangeOf(input,{curve});
  const sliderPos=valueToPos(Number(input.value),state.range);
  // Pickup off: the first message takes over (the glide still smooths the jump).
  if(!state.picked&&!pickup())state.picked=true;
  if(!state.picked){
   const from=state.knob;
   state.knob=knobPos;
   if(!knobReaches(from,knobPos,sliderPos)){
    // Once per wait, and again if the slider moved meanwhile (a patch load): the direction may change.
    if(state.waitReported!==input.value){state.waitReported=input.value;onWaiting(key,input,knobPos<sliderPos?'up':'down')}
    return 'waiting';
   }
   state.picked=true;
  }
  state.waitReported=null;
  state.knob=knobPos;
  if(state.pos===null)state.pos=sliderPos;
  state.target=knobPos;
  gliding.add(key);
  queueFrame();
  return 'moving';
 }
 /** A knob message: `param` from KNOB_PARAMS, `value` 0–127, on the focused SID(s). Returns what happened per chip. */
 function knob(param,value){
  const spec=KNOB_SLIDERS[param];
  if(!spec)return [];
  return current().chips.map(chip=>
   ({chip,result:moveSlider(chip+':'+param,findInput(chip,param),value,spec.curve??'linear')}));
 }
 // Each SID's knobs must be picked up again: the physical knobs moved while
 // another SID had focus, and a stale position could fake a crossing.
 // Only the focus-relative knobs: a mapped slider (moveSlider with its own key) keeps its pickup.
 function resetPickup(){
  for(const [key,state] of states)if(/^\d+:/.test(key)){state.picked=false;state.knob=null;state.waitReported=null}
 }
 function setName(){
  const name=getFocusSet();
  const set=FOCUS_SETS[name]?name:'synth';
  // The page changed: the knobs now move other SIDs.
  if(lastSet!==null&&set!==lastSet)resetPickup();
  lastSet=set;
  return set;
 }
 function current(){
  const set=setName();
  return FOCUS_SETS[set][focusBySet[set]];
 }
 function emitFocus(){
  const set=setName(),focus=focusBySet[set],step=FOCUS_SETS[set][focus];
  onFocus({focus,label:step.label,chips:[...step.chips],set});
 }
 /** Track ◀ (-1) / ▶ (+1): SID 1 → 2 → 3 → All (DRUMS page: SID 4 → 5 → 6 → All drums), stopping at either end. */
 function stepFocus(delta){
  const set=setName(),steps=FOCUS_SETS[set];
  const next=Math.max(0,Math.min(steps.length-1,focusBySet[set]+Math.sign(delta)));
  if(next===focusBySet[set])return false;
  focusBySet[set]=next;
  resetPickup();
  emitFocus();
  return true;
 }
 return {
  knob,moveSlider,stepFocus,
  get focus(){return focusBySet[setName()]},
  get focusSet(){return setName()},
  get focusLabel(){return current().label},
  get focusChips(){return [...current().chips]},
  refreshFocus:emitFocus
 };
}

/** Mod wheel 0–127 to extra vibrato depth in cents (0–100, the Vibrato depth fader's range). */
export function modWheelCents(value){
 return Math.round(Math.max(0,Math.min(127,Number(value)||0))/127*100);
}

/**
 * One mapped control change (see `controls` in midi-controller-profiles.js).
 * Buttons send 127 on press and 0 on release: they act on press only.
 */
export function handleMidiControl(control,value,{knobs,setModWheel=()=>{},buttons={}}){
 switch(control?.action){
  case 'knob':knobs.knob(control.param,value);return true;
  case 'mod-wheel':setModWheel(modWheelCents(value));return true;
  case 'focus-prev':if(value>0)knobs.stepFocus(-1);return true;
  case 'focus-next':if(value>0)knobs.stepFocus(1);return true;
  default:{
   const press=buttons[control?.action];
   if(typeof press!=='function')return false;
   if(value>0)press();
   return true;
  }
 }
}

/**
 * Marks the focused SID's groups on the Synth page (UI v2 `.ss-synth-group`) and
 * drum SID columns on the DRUMS page (`.ss-drums-sid`) with `is-midi-focus`;
 * `chips` empty clears the mark. An outline, so nothing reflows.
 */
export function paintMidiFocus(doc,chips){
 for(const group of doc?.querySelectorAll?.('.ss-synth-group[data-engine],.ss-drums-sid[data-engine]')??[]){
  group.classList.toggle('is-midi-focus',chips.includes(Number(group.dataset.engine)));
 }
}

/** Prefs status line for the knobs. */
export function knobStatusText(active,label){
 return active
  ?'Knobs 1–8 control '+label+': cutoff, resonance, pulse width, attack, decay, sustain, release, volume. Track ◀ ▶ selects the SID (on the DRUMS page, SID 4–6).'
  :'This controller has no built-in knob map.';
}

export {KNOB_PARAMS};
