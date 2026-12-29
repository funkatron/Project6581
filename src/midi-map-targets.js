// MIDI map mode targets: which on-screen controls a controller can be mapped to,
// a stable key for each (so a mapping survives patch loads and UI v2 moving
// controls), and how a mapped control change drives one.
//
// Sliders: every visible range input. Key: its id, else its SID and parameter
// (`sid1.filter.cutoff`, from data-engine), else its accessible name (`@LFO 1 Depth`).
// Buttons: LED toggles, SID mute/solo, and the action buttons listed below. A
// press clicks them, which is what a tap does.
// Drum pads (PADS): key `pad:<lane>`; a mapped note plays the lane at its velocity.

/** Action buttons that can be mapped, by id. Page tabs, Prefs and Help stay out (map mode needs them). */
export const MAPPABLE_BUTTON_IDS=Object.freeze([
 'genLedDrum','genLedRoot','genLedGame','genLedLatch','recordToggle','panic','presetPrev','presetNext',
 'seqRun','seqStop','drumSeqRun','drumSeqStop','arpClear','ui2FxToggle','octaveDown','octaveUp','chordToggle'
]);
/** Button classes that can be mapped: LED toggles, SID on/off, SID mute and solo. */
const MAPPABLE_BUTTON_SELECTOR='.ss-led,.ss-synth-on,.ss-synth-ms__btn';
/** The on-screen drum pads (PADS): one per drum lane. */
const DRUM_PAD_SELECTOR='.ss-pad[data-lane]';
const isDrumPad=element=>Boolean(element?.dataset?.lane)&&element.classList?.contains?.('ss-pad');

const SID_PARAM=/^\d+$/;

function cssString(text){return '"'+String(text).replace(/["\\]/g,'\\$&')+'"'}

/** The stable key for a mappable control, or '' if it has none. */
export function controlKey(element){
 if(!element)return '';
 if(element.id)return '#'+element.id;
 if(isDrumPad(element))return 'pad:'+element.dataset.lane;
 const engine=element.dataset?.engine;
 if(element.type==='range'&&SID_PARAM.test(engine??'')){
  const chip='sid'+(Number(engine)+1);
  if(element.dataset.filter)return chip+'.filter.'+element.dataset.filter;
  if(element.dataset.prop)return chip+'.'+element.dataset.prop;
 }
 const name=element.getAttribute?.('aria-label');
 return name?'@'+name:'';
}

/** Whether a control (or its UI v2 skin) is on screen and outside dialogs and retired v1 containers. */
function visibleControl(element,visual){
 if(element.closest?.('dialog,.ss-retired,[hidden]'))return false;
 return (visual.getClientRects?.().length??0)>0;
}

/** What the user sees and taps for a control: a slider's fader skin, else the control. */
export function visualFor(element){
 return element.type==='range'?(element.closest?.('.ss-fader')??element):element;
}

/** A spoken-style name for a control, for the map banner and the saved mapping. */
export function controlLabel(element){
 if(isDrumPad(element)){
  const lane=element.querySelector?.('.ss-pad__name')?.textContent?.trim()||element.dataset.lane;
  return lane+' pad';
 }
 const name=element?.getAttribute?.('aria-label')||element?.textContent?.trim()||'';
 // Gen LED labels carry state ("Latch, off. Tap to toggle."): keep the name only.
 return name.replace(/,\s*(on|off|running|stopped)\.\s*Tap to toggle\.$/i,'').slice(0,120);
}

/** Visible mappable controls: [{key, kind, element, visual, label}], in document order. */
export function mappableTargets(doc){
 const out=[];
 const seen=new Set();
 const add=(element,kind)=>{
  const key=controlKey(element);
  if(!key||seen.has(key))return;
  const visual=visualFor(element);
  if(!visibleControl(element,visual))return;
  seen.add(key);
  out.push({key,kind,element,visual,label:controlLabel(element)});
 };
 for(const element of doc.querySelectorAll('input[type="range"]'))add(element,'slider');
 for(const element of doc.querySelectorAll(MAPPABLE_BUTTON_SELECTOR+','+MAPPABLE_BUTTON_IDS.map(id=>'#'+id).join(',')))
  if(element.tagName==='BUTTON')add(element,'button');
 for(const element of doc.querySelectorAll(DRUM_PAD_SELECTOR))add(element,'button');
 return out;
}

/** The control for a key, if it is in the document now. */
export function findControl(doc,key){
 if(!key)return null;
 if(key[0]==='#')return doc.getElementById(key.slice(1));
 if(key[0]==='@'){
  const label=cssString(key.slice(1));
  return doc.querySelector('input[type="range"][aria-label='+label+']')
   ??doc.querySelector('button[aria-label='+label+']');
 }
 const pad=/^pad:([a-z]+)$/.exec(key);
 if(pad)return doc.querySelector('.ss-pad[data-lane="'+pad[1]+'"]');
 const sid=/^sid([1-3])\.(?:filter\.)?([a-zA-Z]+)$/.exec(key);
 if(sid){
  const attr=key.includes('.filter.')?'data-filter':'data-prop';
  return doc.querySelector('input[type="range"]['+attr+'="'+sid[2]+'"][data-engine="'+(Number(sid[1])-1)+'"]');
 }
 return null;
}

/**
 * Drive a mapped control (`value` 0–127: a CC value, or a note's velocity with
 * 0 for note-off). Sliders follow the controller with pickup and
 * smoothing (`knobs.moveSlider`); buttons click once each time the value
 * rises through 64 (a press), so a knob mapped to a button does not repeat.
 * `last` is a Map of previous values per control change.
 */
export function applyMapping(mapping,value,{doc,knobs,last}){
 const control=findControl(doc,mapping.key);
 const id=(mapping.msg??'cc')+':'+mapping.channel+':'+mapping.cc;
 const before=last.get(id)??0;
 last.set(id,value);
 // The controls of an effect that is out of its chain wait in #fxParked (ui2/page-fx.js): turning one
 // would change a kept setting that nobody sees.
 if(!control||control.closest?.('#fxParked'))return 'missing';
 if(mapping.kind==='slider'||control.type==='range'){
  return knobs.moveSlider('map:'+mapping.key,control,value);
 }
 if(value>=64&&before<64&&!control.disabled){control.click();return 'pressed'}
 return 'ignored';
}
