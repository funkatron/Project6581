// UI v2 FX page (plan X4b, art board option D).
// - Top: a lane per chain (Synth, Drums, Master), tinted like the drum lanes: a level bar
//   holding the chain's name, mute, solo, then the chain's effects in order as on/off buttons.
// - Below: a band per chain in the same colour with every effect in view: its lists and
//   switches, vertical faders and a meter after the effect. Master is at the right. The lane
//   buttons are the only on/off switches; a switched-off effect's controls are dimmed.
// Adopts the #fxNatives controls (same nodes, ids and listeners). Levels and the compressor and
// limiter Reduction values arrive through fx-levels.js at UI rate.
import {openHelp} from '../ui-help-dialog.js?v=__BUILD_ID__';
import {onPresetState} from '../preset-library-ui.js?v=__BUILD_ID__';
import {MASTER_FX_RANGE_FORMATS,formatSignedDb} from '../master-fx-format.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {mountReadout} from './readout.js?v=__BUILD_ID__';
import {mountLedToggle} from './led-toggle.js?v=__BUILD_ID__';
import {createModule,tintBackground} from './module.js?v=__BUILD_ID__';
import {createMeter} from './meter.js?v=__BUILD_ID__';
import {meterDisplayFraction} from '../sid-meter-display.js?v=__BUILD_ID__';
import {onFxLevels,formatReduction,formatPreFxDb,preFxCells,preFxDb,PRE_FX_CELLS,PRE_FX_CELL_DB} from '../fx-levels.js?v=__BUILD_ID__';
import {FX_CHAINS,compactValue,fxChainSections,fxDelayText} from './fx-logic.js?v=__BUILD_ID__';
import {placeFxEffect} from '../fx-chains.js?v=__BUILD_ID__';
import {FX_ORDER_ID,FX_TRIM_ID,readFxOrderDom} from '../fx-chains-dom.js?v=__BUILD_ID__';

/** The factory headroom target (test/factory-headroom.test.js): the PRE-FX peak turns red above it. */
const PRE_FX_TARGET_DB=-6;
const PRE_FX_HOLD_MS=1500;

/**
 * The INPUT group of a chain tab: the Trim fader and the PRE-FX meter with its 0 to −48 dB
 * scale and held peak. `set(l,r)` takes the chain input's linear peaks (fx-levels `input`).
 */
function createInputGroup({chain,range,doc,keep}){
 const group=el(doc,'div','ss-fx-input');
 group.setAttribute('role','group');
 group.setAttribute('aria-label',chain.title+' input');
 group.append(el(doc,'span','ss-fx-input__label','Input'));
 const body=el(doc,'div','ss-fx-input__body');
 const faders=el(doc,'div','ss-fx-faders ss-fx-input__trim');
 faders.append(range);
 keep(mountFader(range,{label:'Trim',color:chain.tint,defaultValue:0,format:v=>formatSignedDb(Number(v)),spoken:v=>formatSignedDb(Number(v)),doc}));
 const pre=el(doc,'div','ss-fx-input__pre');
 const meter=createMeter({cells:PRE_FX_CELLS,channels:2,label:chain.title+' level before effects, left and right',doc});
 meter.element.classList.add('ss-fx-input__meter');
 const scale=el(doc,'div','ss-fx-scale');
 scale.setAttribute('aria-hidden','true');
 const marks=PRE_FX_CELLS*PRE_FX_CELL_DB/6;
 for(let i=0;i<=marks;i++){
  const mark=el(doc,'span','ss-fx-scale__mark',i===0?'0 dB':'−'+(i*6));
  mark.style.top=(i/marks*100)+'%';
  scale.append(mark);
 }
 const slot=el(doc,'div','ss-fx-input__slot');
 slot.append(meter.element,scale);
 const peak=el(doc,'span','ss-fx-input__peak',formatPreFxDb(-Infinity));
 pre.append(el(doc,'span','ss-fx-input__lab','Pre-FX'),slot,peak);
 body.append(faders,pre);
 group.append(body);
 let held=-Infinity,heldAt=0;
 return {element:group,set(left,right,now=performance.now()){
  const l=preFxDb(left),r=preFxDb(right);
  meter.set(preFxCells(l)/PRE_FX_CELLS,preFxCells(r)/PRE_FX_CELLS);
  const top=Math.max(l,r);
  if(top>=held||now-heldAt>PRE_FX_HOLD_MS){held=top;heldAt=now}
  const text=formatPreFxDb(held);
  if(peak.textContent!==text)peak.textContent=text;
  peak.classList.toggle('ss-fx-input__peak--over',held>PRE_FX_TARGET_DB);
 }};
}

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
 */
function dragToReorder(button,holder,row,place){
 const slots=()=>[...row.querySelectorAll('.ss-fx-chipslot')];
 let drag=null,dragged=false;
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
  drag={id:e.pointerId,x:e.clientX,dx:0,moving:false};
 });
 button.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x;
  if(!drag.moving){
   if(Math.abs(dx)<8)return;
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
 button.addEventListener('pointerup',end);
 button.addEventListener('pointercancel',end);
 holder.addEventListener('click',e=>{
  if(!dragged)return;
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
 // Per chain: the lane's row of effect buttons, and the order it shows.
 const laneRows={};
 const said=el(doc,'span','ss-fx-said');
 said.setAttribute('role','status');
 /** The chain's effects in the order they run (the master stage's is fixed). */
 const orderOf=chain=>FX_ORDER_ID[chain.key]?readFxOrderDom($,chain.key):chain.effects;
 function moveEffect(chain,section,to){
  const input=$(FX_ORDER_ID[chain.key]),before=readFxOrderDom($,chain.key),next=placeFxEffect(before,section.key,to);
  if(next.join()===before.join())return;
  input.value=next.join(',');
  input.dispatchEvent(new Event('change',{bubbles:true}));
  refresh();
  said.textContent=chain.title+': '+section.title+' is now effect '+(next.indexOf(section.key)+1)+' of '+next.length;
 }
 /** Puts a lane's buttons and its band's boxes in the chain's order; focus stays where it was. */
 function showOrder(chain){
  const lane=laneRows[chain.key],keys=orderOf(chain),text=keys.join();
  if(lane.shown===text)return;
  lane.shown=text;
  const focused=doc.activeElement;
  const nodes=[];
  for(let i=0;i<5;i++){
   const holder=lane.holders[keys[i]];
   if(i){const a=arrow(doc);if(!holder)a.classList.add('is-none');nodes.push(a)}
   nodes.push(holder??el(doc,'span','ss-fx-chip ss-fx-chip--none'));
  }
  lane.order.replaceChildren(...nodes);
  const part=parts[chain.key];
  part.row.append(...keys.map(key=>part.sections[key]?.module.element).filter(Boolean));
  if(focused&&focused!==doc.activeElement&&page.contains(focused))focused.focus?.();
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
  // The effect buttons; showOrder() places them, in five slots in every lane, so the Master's
  // two buttons are as wide as the others.
  const holders={};
  for(const section of fxChainSections(chain)){
   const box=$(chain.prefix+section.enabledId);
   if(!box)continue;
   const holder=holders[section.key]=el(doc,'span','ss-fx-chipslot');
   const chip=doc.createElement('input');
   // A proxy for the effect's own switch in #fxNatives: it mirrors #box both ways.
   chip.type='checkbox';chip.checked=box.checked;
   holder.append(chip);
   const skin=keep(mountLedToggle(chip,{label:section.short,name:chain.title+' '+section.title.toLowerCase()+' on',className:'ss-led ss-fx-chip',doc}));
   chip.addEventListener('change',()=>{
    if(box.checked===chip.checked)return;
    box.checked=chip.checked;
    box.dispatchEvent(new Event('change',{bubbles:true}));
   });
   const mirror=()=>{chip.checked=box.checked;skin.refresh()};
   box.addEventListener('change',mirror);
   skins.push({refresh:mirror});
   if(!FX_ORDER_ID[chain.key])continue;
   holder.classList.add('is-movable');
   skin.element.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');
   dragToReorder(skin.element,holder,order,to=>moveEffect(chain,section,to));
  }
  laneRows[chain.key]={order,holders,shown:''};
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
   // Input trim and PRE-FX meter (agents/fx-input-trim-plan.md): under the name, lined up
   // row for row with the effect faders.
   side.classList.add('ss-fx-band__side--input');
   const head=el(doc,'div','ss-fx-band__head');
   head.append(...name);
   input=createInputGroup({chain,range:trimRange,doc,keep});
   side.append(head,input.element);
  }else{
   side.append(...name);
   if(chain.key==='master')side.append(note);
  }
  const row=el(doc,'div','ss-fx-band__row');
  band.append(side,row);
  bands.append(band);
  const part=parts[chain.key]={band,delay,note,row,input,sections:{}};
  for(const spec of fxChainSections(chain)){
   const module=createModule({title:spec.title,helpKey:'fx-'+spec.key,onHelp,doc});
   module.element.setAttribute('aria-label',chain.title+' '+spec.title.toLowerCase());
   if(spec.heading)module.head.querySelector('.ss-module__title').textContent=spec.heading;
   module.element.classList.add('ss-fx-sec','ss-fx-sec--'+spec.key);
   module.element.style.setProperty('flex-grow',String(spec.faders.length+1));
   row.append(module.element);
   const state=part.sections[spec.key]={module,spec};
   const top=el(doc,'div','ss-fx-top');
   const faders=el(doc,'div','ss-fx-faders');
   const body=el(doc,'div','ss-fx-body');
   const meter=createMeter({cells:16,channels:2,label:chain.title+' '+spec.title.toLowerCase()+' output level, left and right',doc});
   meter.element.classList.add('ss-fx-post');
   body.append(faders,meter.element);
   state.meter=meter;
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
     if(item.id==='DelayDivision')state.division=skin.element??slot;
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
   for(const f of spec.faders){
    const range=$(chain.prefix+f.id);
    if(!range)continue;
    faders.append(range);
    const fader=keep(mountFader(range,{label:f.label,color:chain.tint,format:v=>compactValue(MASTER_FX_RANGE_FORMATS['fx'+f.id](v)),spoken:MASTER_FX_RANGE_FORMATS['fx'+f.id],curve:f.curve??'linear',doc}));
    if(f.id==='DelayTime')state.timeFader=fader.element;
   }
  }
 }
 page.append(bands);
 panel.prepend(page);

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
    const sync=$(chain.prefix+'DelaySync')?.checked!==false;
    // Dimmed in place, as an unused fader is on SYNTH: nothing moves when Sync changes.
    if(state.division)setDimmed(state.division,!sync);
    if(state.timeFader)setDimmed(state.timeFader,sync);
   }
   const text=fxDelayText(chain,bypassed||skipped?{}:enabled);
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
 onFxLevels(levels=>{
  if(levels.split!==split){split=levels.split;refresh()}
  for(const chain of FX_CHAINS){
   const source=levels[chain.key];
   const pre=levels.input?.[chain.key];
   if(parts[chain.key].input&&pre)parts[chain.key].input.set(pre[0],pre[1]);
   for(const [key,state] of Object.entries(parts[chain.key].sections)){
    const [l,r]=source.post[key]??[0,0];
    state.meter.set(meterDisplayFraction(l),meterDisplayFraction(r));
    if(!state.reduction)continue;
    const text=formatReduction(source.reduction[key]);
    if(state.reduction.textContent!==text)state.reduction.textContent=text;
   }
  }
 });
 refresh();
 return {element:page,refresh};
}
