// UI v2 FX page (plan X4b, art board option D).
// - Top: a lane per chain (Synth, Drums, Master), tinted like the drum lanes: a level bar
//   holding the chain's name, mute, solo, then the chain's effects in order as on/off buttons.
//   In Synth and Drums each has a chevron, which opens the list of effects for that slot, as
//   tap and hold on the button does (agents/fx-slot-picker-plan.md, P3).
// - Below: a band per chain in the same colour with every effect in view: its lists and
//   switches and vertical faders, and one level meter, after the master limiter. Master is at the right. The lane
//   buttons are the only on/off switches; a switched-off effect's controls are dimmed.
// Adopts the #fxNatives controls (same nodes, ids and listeners). The level and the compressor and
// limiter Reduction values arrive through fx-levels.js at UI rate.
import {openHelp} from '../ui-help-dialog.js?v=__BUILD_ID__';
import {onPresetState} from '../preset-library-ui.js?v=__BUILD_ID__';
import {MASTER_FX_RANGE_FORMATS,formatSignedDb} from '../master-fx-format.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {mountReadout,openOptionList} from './readout.js?v=__BUILD_ID__';
import {mountLedToggle} from './led-toggle.js?v=__BUILD_ID__';
import {createModule,tintBackground} from './module.js?v=__BUILD_ID__';
import {createMeter} from './meter.js?v=__BUILD_ID__';
import {meterDisplayFraction} from '../sid-meter-display.js?v=__BUILD_ID__';
import {createReductionHold,onFxLevels,formatReduction} from '../fx-levels.js?v=__BUILD_ID__';
import {createInputGroup} from './fx-input.js?v=__BUILD_ID__';
import {createEqListen,mountEqSection} from './fx-eq-view.js?v=__BUILD_ID__';
import {createEqSpectrum} from './fx-eq-spectrum.js?v=__BUILD_ID__';
import {FX_CHAINS,compactValue,fxChainSections,fxDelayText,fxHasMeter,fxSectionFor,fxSpokenTitle} from './fx-logic.js?v=__BUILD_ID__';
import {FX_EFFECTS,fxSlotChoices,pickFxEffect,placeFxEffect} from '../fx-chains.js?v=__BUILD_ID__';
import {FX_ORDER_ID,FX_TRIM_ID,fxCopyId,readFxChainsDom,readFxOrderDom} from '../fx-chains-dom.js?v=__BUILD_ID__';
import {setControlChecked} from '../ui-control.js?v=__BUILD_ID__';

/** What the slot lists say. `slot` counts from 1. */
const TEXT=Object.freeze({
 choose:(chain,slot,effect)=>chain+' slot '+slot+', '+effect+': choose the effect',
 list:(chain,slot)=>chain+' slot '+slot+', effect',
 chosen:(chain,slot,effect)=>chain+': slot '+slot+' is now '+effect
});
/** How long an effect button is held before its list opens, in ms, and how far a press may move before it is a drag, in px. */
const HOLD_MS=450,DRAG_PX=8;
/** With more faders than this in a band (two of the big effects) the faders' names are written smaller. */
const COMMON_FADERS=22;
/** Holds the sections of the effects that are out of their chain. midi-map-targets.js looks for it. */
const PARKED_ID='fxParked';

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}
/** Dims a control in place and takes it out of touch and focus order. */
function setDimmed(node,dimmed){
 node.classList.toggle('is-disabled',dimmed);
 if(dimmed)node.setAttribute('inert','');else node.removeAttribute('inert');
}
/**
 * Lets a lane button be dragged sideways to another place in its lane (plan X5). A tap still
 * switches the effect; a drag of more than a few pixels moves it and is not a tap. Alt+← and
 * Alt+→ move it from the keyboard. `place(index)` gets the new position (0 = first).
 * A press held still for HOLD_MS calls `hold()` and is neither a tap nor a drag.
 */
function dragToReorder(button,holder,row,{place,hold}){
 const slots=()=>[...row.querySelectorAll('.ss-fx-chipslot')];
 let drag=null,dragged=false,holding=null;
 const endHold=()=>{clearTimeout(holding);holding=null};
 const nearest=x=>{
  let best=0,distance=Infinity;
  slots().forEach((slot,i)=>{
   // The dragged slot is measured where it rests, not where the finger has taken it.
   const box=slot.getBoundingClientRect(),shift=slot===holder?drag.dx:0;
   const d=Math.abs(x-(box.left-shift+box.width/2));
   if(d<distance){distance=d;best=i}
  });
  return best;
 };
 const mark=index=>slots().forEach((slot,i)=>slot.classList.toggle('is-target',i===index&&slot!==holder));
 button.addEventListener('pointerdown',e=>{
  if(e.button)return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,moving:false};
  endHold();
  holding=setTimeout(()=>{
   holding=null;drag=null;
   // The click of this press may come long after it: it is ignored until the next press.
   dragged=true;
   hold();
  },HOLD_MS);
 });
 holder.addEventListener('pointerdown',()=>{dragged=false},true);
 // A long press must not bring up the browser's own menu.
 button.addEventListener('contextmenu',e=>e.preventDefault());
 button.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x;
  if(!drag.moving){
   if(Math.hypot(dx,e.clientY-drag.y)>=DRAG_PX)endHold();
   if(Math.abs(dx)<DRAG_PX)return;
   drag.moving=true;
   button.setPointerCapture?.(e.pointerId);
   holder.classList.add('is-dragging');
  }
  drag.dx=dx;
  holder.style.transform='translateX('+dx+'px)';
  mark(nearest(e.clientX));
 });
 const end=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  endHold();
  const moving=drag.moving,to=moving?nearest(e.clientX):-1;
  drag=null;
  holder.style.transform='';
  holder.classList.remove('is-dragging');
  mark(-1);
  if(!moving)return;
  // The click that follows a drag must not switch the effect.
  dragged=true;
  setTimeout(()=>{dragged=false},0);
  if(e.type==='pointerup')place(to);
 };
 // A mouse can be let go outside the button, which then hears no pointerup.
 button.addEventListener('pointerleave',endHold);
 button.addEventListener('pointerup',end);
 button.addEventListener('pointercancel',end);
 holder.addEventListener('click',e=>{
  // A click from the keyboard or a MIDI map has no press before it (detail 0).
  if(!dragged||e.detail===0)return;
  dragged=false;
  e.stopPropagation();
  e.preventDefault();
 },true);
 button.addEventListener('keydown',e=>{
  if(!e.altKey||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'))return;
  e.preventDefault();
  place(slots().indexOf(holder)+(e.key==='ArrowLeft'?-1:1));
 });
}
function arrow(doc){
 const a=el(doc,'span','ss-fx-arrow','▶');
 a.setAttribute('aria-hidden','true');
 return a;
}

export function mountFxPage(doc=globalThis.document,{win=globalThis.window,onHelp=openHelp}={}){
 const $=id=>doc.getElementById(id);
 const panel=$('fxPanel');
 if(!panel||panel.querySelector('.ss-fx'))return null;
 const page=el(doc,'div','ss-panel ss-fx');
 // Every adopted skin: preset loads write the native controls without events.
 const skins=[];
 const keep=skin=>{skins.push(skin);return skin};
 // Per chain: {band, delay, sections:{effect:{module, meter, reduction, divisionSlot, timeFader}}}
 const parts={};
 // Per chain: the lane's row of effect buttons ({order, holders, chevrons}), and the order it shows.
 const laneRows={};
 const parked=el(doc,'div');
 parked.id=PARKED_ID;
 parked.hidden=true;
 /** The open list of a slot, or null. */
 let slotList=null;
 const said=el(doc,'span','ss-fx-said');
 said.setAttribute('role','status');
 /** The chain's effects in the order they run (the master stage's is fixed). */
 const orderOf=chain=>FX_ORDER_ID[chain.key]?readFxOrderDom($,chain.key):chain.effects;
 function writeOrder(chain,order){
  const input=$(FX_ORDER_ID[chain.key]);
  input.value=order.join(',');
  input.dispatchEvent(new Event('change',{bubbles:true}));
  refresh();
 }
 function moveEffect(chain,section,to){
  const before=readFxOrderDom($,chain.key),next=placeFxEffect(before,section.key,to);
  if(next.join()===before.join())return;
  writeOrder(chain,next);
  said.textContent=chain.title+': '+section.title+' is now effect '+(next.indexOf(section.key)+1)+' of '+next.length;
 }
 /** Opens the list of effects for the slot that holds `name`, under its button. */
 function openSlotList(chain,name){
  const {holders,chevrons}=laneRows[chain.key],index=orderOf(chain).indexOf(name);
  // A sound loaded during the hold may have taken the effect out.
  if(index<0)return;
  const choices=fxSlotChoices(readFxChainsDom($)[chain.key],index);
  let chosen=null;
  slotList?.close({focus:false});
  slotList=openOptionList({anchor:chevrons[name],field:holders[name],name:TEXT.list(chain.title,index+1),doc,win,
   options:choices.map(choice=>({label:fxSectionFor(choice.name).title,disabled:choice.disabled})),
   selected:choices.findIndex(choice=>choice.current),
   onChoose:at=>{chosen=choices[at]},
   // After the list has closed: the change redraws the lane, which closes an open list.
   onClose:()=>{slotList=null;if(chosen&&!chosen.current)chooseEffect(chain,index,chosen.name)}});
 }
 /** Puts an effect in a slot, switched on. One `change`, so one edit and one rewire. */
 function chooseEffect(chain,index,name){
  const section=fxSectionFor(name);
  setControlChecked($(chain.prefix+section.enabledId),true,{emitChange:false});
  writeOrder(chain,pickFxEffect(readFxOrderDom($,chain.key),index,name));
  laneRows[chain.key].chevrons[name].focus();
  said.textContent=TEXT.chosen(chain.title,index+1,section.title);
 }
 /**
  * Puts a lane's buttons and its band's boxes in the chain's order; focus stays where it was. A second
  * copy's are made the first time it is in the chain; the boxes of effects that are out wait in #fxParked.
  */
 function showOrder(chain){
  const lane=laneRows[chain.key],keys=orderOf(chain),text=keys.join();
  if(lane.shown===text)return;
  lane.shown=text;
  // Its rows and its slot are those of the old order.
  slotList?.close({focus:false});
  for(const key of keys)if(!parts[chain.key].sections[key]){
   addEffectButton(chain,fxSectionFor(key));
   addSection(chain,fxSectionFor(key));
  }
  const focused=doc.activeElement;
  const nodes=[];
  for(let i=0;i<FX_EFFECTS.length;i++){
   const holder=lane.holders[keys[i]];
   if(i){const a=arrow(doc);if(!holder)a.classList.add('is-none');nodes.push(a)}
   nodes.push(holder??el(doc,'span','ss-fx-chip ss-fx-chip--none'));
  }
  lane.order.replaceChildren(...nodes);
  const part=parts[chain.key];
  part.row.append(...keys.map(key=>part.sections[key].module.element));
  for(const [key,state] of Object.entries(part.sections)){
   if(keys.includes(key)||state.module.element.parentNode===parked)continue;
   state.eq?.park();
   parked.append(state.module.element);
  }
  part.band.classList.toggle('is-wide',keys.reduce((total,key)=>total+part.sections[key].spec.faders.length,0)>COMMON_FADERS);
  keys.forEach((key,i)=>lane.chevrons[key]?.setAttribute('aria-label',TEXT.choose(chain.title,i+1,fxSectionFor(key).title)));
  if(focused&&focused!==doc.activeElement&&page.contains(focused))focused.focus?.();
 }

 /** Adds an effect's button to its lane's `holders`; showOrder() places it. */
 function addEffectButton(chain,section){
  const box=$(chain.prefix+section.enabledId);
  if(!box)return;
  const {order,holders,chevrons}=laneRows[chain.key];
  const holder=holders[section.key]=el(doc,'span','ss-fx-chipslot');
  const chip=doc.createElement('input');
  // A proxy for the effect's own switch in #fxNatives: it mirrors #box both ways.
  chip.type='checkbox';chip.checked=box.checked;
  holder.append(chip);
  const skin=keep(mountLedToggle(chip,{label:section.short,name:chain.title+' '+fxSpokenTitle(section)+' on',className:'ss-led ss-fx-chip',doc}));
  chip.addEventListener('change',()=>{
   if(box.checked===chip.checked)return;
   box.checked=chip.checked;
   box.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const mirror=()=>{chip.checked=box.checked;skin.refresh()};
  box.addEventListener('change',mirror);
  skins.push({refresh:mirror});
  if(!FX_ORDER_ID[chain.key])return;
  holder.classList.add('is-movable');
  skin.element.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');
  const chevron=chevrons[section.key]=el(doc,'button','ss-fx-chev');
  chevron.type='button';
  chevron.setAttribute('aria-haspopup','listbox');
  chevron.setAttribute('aria-expanded','false');
  const openList=()=>openSlotList(chain,section.key);
  chevron.addEventListener('click',()=>{
   if(chevron.getAttribute('aria-expanded')==='true')slotList.close();else openList();
  });
  holder.append(chevron);
  dragToReorder(skin.element,holder,order,{place:to=>moveEffect(chain,section,to),hold:openList});
 }

 // ── Lanes ──
 const lanes=el(doc,'div','ss-fx-lanes');
 lanes.setAttribute('role','group');
 lanes.setAttribute('aria-label','Chains');
 for(const chain of FX_CHAINS){
  const lane=el(doc,'div','ss-fx-lane ss-fx-lane--'+chain.key);
  lane.style.setProperty('background',tintBackground(chain.tint,{lane:true}));
  const name=el(doc,'div','ss-fx-lane__name');
  const level=$('fx'+chain.title+'Level');
  if(level){
   name.append(level);
   keep(mountFader(level,{orientation:'bar',label:chain.title,color:chain.tint,defaultValue:0,format:v=>formatSignedDb(Number(v)),doc}));
  }
  lane.append(name);
  const ms=el(doc,'div','ss-fx-lane__ms');
  for(const [kind,letter] of [['Mute','M'],['Solo','S']]){
   const box=$('fx'+chain.title+kind);
   if(!box){ms.append(el(doc,'span','ss-fx-ms ss-fx-ms--none'));continue}
   ms.append(box);
   keep(mountLedToggle(box,{label:letter,name:chain.title+' '+kind.toLowerCase(),className:'ss-fx-ms ss-fx-ms--'+kind.toLowerCase(),doc}));
  }
  lane.append(ms);
  const order=el(doc,'div','ss-fx-lane__order');
  // The effect buttons; showOrder() places them, in six slots in every lane, so the Master's
  // two buttons are as wide as the others.
  laneRows[chain.key]={order,holders:{},chevrons:{},shown:''};
  for(const section of fxChainSections(chain))addEffectButton(chain,section);
  lane.append(order);
  if(chain.key==='master'){
   const help=el(doc,'button','ss-module__help ss-fx-help','?');
   help.type='button';
   help.setAttribute('aria-label','Help: effect chains');
   help.addEventListener('click',()=>onHelp('fx-chains'));
   lane.append(help);
  }
  lanes.append(lane);
 }
 lanes.append(said);
 page.append(lanes);

 // ── Bands ──
 const bands=el(doc,'div','ss-fx-bands');
 const spectrum=createEqSpectrum({$,doc,win});
 const listen=createEqListen({$,doc,win});
 /** Builds an effect's box at the end of its band; showOrder() puts it in its place. */
 function addSection(chain,spec){
  const part=parts[chain.key];
  const module=createModule({title:spec.title,helpKey:'fx-'+spec.effect,onHelp,doc});
  module.element.setAttribute('aria-label',chain.title+' '+fxSpokenTitle(spec));
  if(spec.heading)module.head.querySelector('.ss-module__title').textContent=spec.heading;
  module.element.classList.add('ss-fx-sec','ss-fx-sec--'+spec.effect);
  // pages.css sizes the section from these, so every fader in a band is the same width.
  module.element.style.setProperty('--fx-faders',String(spec.faders.length));
  part.row.append(module.element);
  const state=part.sections[spec.key]={module,spec};
  const top=el(doc,'div','ss-fx-top');
  const faders=el(doc,'div','ss-fx-faders');
  const body=el(doc,'div','ss-fx-body');
  body.append(faders);
  if(fxHasMeter(chain,spec)){
   const meter=createMeter({cells:16,channels:2,label:chain.title+' '+fxSpokenTitle(spec)+' output level, left and right',doc});
   meter.element.classList.add('ss-fx-post');
   body.append(meter.element);
   state.meter=meter;
  }
  module.body.append(top,body);
  for(const item of spec.top){
   if(item.kind==='led'){
    const box=$(chain.prefix+item.id);
    if(!box)continue;
    top.append(box);
    keep(mountLedToggle(box,{label:item.label,name:chain.title+' '+item.name,doc}));
   }else if(item.kind==='readout'){
    const select=$(chain.prefix+item.id);
    if(!select)continue;
    const slot=el(doc,'div','ss-fx-ro');
    slot.append(select);
    const skin=keep(mountReadout(select,{label:item.label,name:chain.title+' '+item.name,vertical:true,doc,win}));
    top.append(slot);
    if(item.format==='DelayDivision')state.division=skin.element??slot;
   }else if(item.kind==='reduction'){
    const slot=el(doc,'div','ss-fx-ro');
    const ro=el(doc,'div','ss-readout ss-readout--v ss-fx-reduction');
    ro.setAttribute('role','img');
    ro.setAttribute('aria-label',chain.title+' '+item.name);
    const lcd=el(doc,'span','ss-fx-reduction__val','0.0 dB');
    ro.append(el(doc,'span','ss-readout__lab',item.label),lcd);
    slot.append(ro);
    top.append(slot);
    state.reduction=lcd;
   }
  }
  const gains={};
  for(const f of spec.faders){
   const range=$(chain.prefix+f.id);
   if(!range)continue;
   faders.append(range);
   const fader=keep(mountFader(range,{label:f.label,color:chain.tint,format:v=>compactValue(MASTER_FX_RANGE_FORMATS['fx'+f.format](v)),spoken:MASTER_FX_RANGE_FORMATS['fx'+f.format],curve:f.curve??'linear',defaultValue:f.defaultValue??null,doc}));
   if(f.format==='DelayTime')state.timeFader=fader.element;
   if(f.band)gains[f.band]=fader;
  }
  if(spec.effect==='eq')state.eq=mountEqSection({chain,name:spec.key,module,$,top,spectrum,listen,gains,onHelp,doc,win,keep});
 }
 for(const chain of FX_CHAINS){
  const band=el(doc,'section','ss-fx-band ss-fx-band--'+chain.key);
  band.setAttribute('aria-label',chain.title+' effects');
  band.style.setProperty('--fx-tint','var(--drum-'+chain.tint+')');
  const side=el(doc,'div','ss-fx-band__side');
  const delay=el(doc,'span','ss-fx-band__delay');
  delay.setAttribute('role','img');
  const name=[el(doc,'span','ss-fx-band__title',chain.title),el(doc,'span','ss-fx-band__sub',chain.sub),delay];
  const note=el(doc,'span','ss-fx-band__note','Not used with split outputs');
  note.hidden=true;
  const trimRange=FX_TRIM_ID[chain.key]?$(FX_TRIM_ID[chain.key]):null;
  let input=null;
  if(trimRange){
   // Input trim (agents/fx-input-trim-plan.md): under the name, lined up row for row with the
   // effect faders. Its PRE-FX meter is in the Drums trim pop-up on DRUMS only.
   side.classList.add('ss-fx-band__side--input');
   const head=el(doc,'div','ss-fx-band__head');
   head.append(...name);
   input=createInputGroup({chain,range:trimRange,doc,keep,meter:false});
   side.append(head,input.element);
  }else{
   side.append(...name);
   if(chain.key==='master'){
    // The output guard follows the master stage and has no controls, so its help sits here.
    const help=el(doc,'button','ss-module__help ss-fx-band__help','?');
    help.type='button';
    help.setAttribute('aria-label','Help: output guard');
    help.addEventListener('click',()=>onHelp('output-guard'));
    side.append(note,help);
   }
  }
  const row=el(doc,'div','ss-fx-band__row');
  band.append(side,row);
  bands.append(band);
  parts[chain.key]={band,delay,note,row,input,sections:{}};
  for(const spec of fxChainSections(chain))addSection(chain,spec);
 }
 page.append(bands);
 panel.prepend(page);
 panel.append(parked);

 let split=false;
 function refresh(){
  const bypassed=$('fxBypass')?.checked===true;
  page.classList.toggle('is-bypassed',bypassed);
  for(const skin of skins)skin.refresh?.();
  for(const chain of FX_CHAINS){
   showOrder(chain);
   const part=parts[chain.key],enabled={};
   const skipped=chain.key==='master'&&split;
   for(const [key,state] of Object.entries(part.sections)){
    const on=$(chain.prefix+state.spec.enabledId)?.checked===true;
    enabled[key]=on;
    state.module.element.classList.toggle('is-off',!on);
    state.module.setHatched(bypassed||skipped);
    if(state.spec.effect!=='delay')continue;
    // Dimmed in place, as an unused fader is on SYNTH: nothing moves when Sync changes.
    const sync=$(chain.prefix+fxCopyId('DelaySync',key))?.checked!==false;
    if(state.division)setDimmed(state.division,!sync);
    if(state.timeFader)setDimmed(state.timeFader,sync);
   }
   const text=fxDelayText(chain,bypassed||skipped?{}:enabled,orderOf(chain));
   if(part.delay.textContent!==text){
    part.delay.textContent=text;
    part.delay.setAttribute('aria-label',chain.title+' effects add '+text+' of delay');
   }
   part.note.hidden=!skipped;
  }
 }
 // Preset loads write these without events: refresh on panel changes and next frame.
 const later=fn=>(win?.requestAnimationFrame??(f=>setTimeout(f,16)))(fn);
 const soon=()=>{refresh();later(refresh)};
 panel.addEventListener('change',soon);
 panel.addEventListener('click',soon);
 $('fxBypass')?.addEventListener('change',soon);
 onPresetState(soon);
 const reductions=createReductionHold(),outputMeter=parts.master.sections.limiter.meter;
 onFxLevels(levels=>{
  if(levels.split!==split){split=levels.split;refresh()}
  outputMeter.set(...levels.output.map(meterDisplayFraction));
  const deepest=reductions.push(levels);
  if(!deepest)return;
  for(const chain of FX_CHAINS){
   for(const [key,state] of Object.entries(parts[chain.key].sections)){
    if(!state.reduction)continue;
    const text=formatReduction(deepest[chain.key][key]);
    if(state.reduction.textContent!==text)state.reduction.textContent=text;
   }
  }
 });
 refresh();
 return {element:page,refresh};
}
