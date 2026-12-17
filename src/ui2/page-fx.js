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
import {onFxLevels,formatReduction} from '../fx-levels.js?v=__BUILD_ID__';
import {FX_CHAINS,compactValue,fxChainSections,fxDelayText} from './fx-logic.js?v=__BUILD_ID__';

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
  // Five slots in every lane, so the Master's two buttons are as wide as the others.
  const sections=fxChainSections(chain);
  for(let i=0;i<5;i++){
   const section=sections[i];
   if(i){const a=arrow(doc);if(!section)a.classList.add('is-none');order.append(a)}
   if(!section){order.append(el(doc,'span','ss-fx-chip ss-fx-chip--none'));continue}
   const box=$(chain.prefix+section.enabledId);
   if(!box)continue;
   const holder=el(doc,'span','ss-fx-chipslot');
   order.append(holder);
   const chip=doc.createElement('input');
   // A second switch on the same setting as the band's On: it mirrors #box both ways.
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
  }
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
  side.append(el(doc,'span','ss-fx-band__title',chain.title),el(doc,'span','ss-fx-band__sub',chain.sub),delay);
  const note=el(doc,'span','ss-fx-band__note','Not used with split outputs');
  note.hidden=true;
  if(chain.key==='master')side.append(note);
  const row=el(doc,'div','ss-fx-band__row');
  band.append(side,row);
  bands.append(band);
  const part=parts[chain.key]={band,delay,note,sections:{}};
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
