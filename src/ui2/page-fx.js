// UI v2 FX page (U8, boards `EffectsPage`, `EffectsBypass`): Input, then
// Distortion → Phaser → Delay → Compressor → Limiter, joined by orange arrows.
// Adopts the #fxPanel controls (same nodes, ids and listeners).
// - Input: Keys and Drums are #fxInputKeys / #fxInputDrums (E5). Bypass is lit
//   when both are off; tapping it turns both off, and again restores them.
// - A section body is hatched while its On is off or while bypassed.
// - Post meters and the compressor and limiter Reduction readouts are live
//   (E7): levels arrive through fx-levels.js at UI rate.
// Everything stays inside #fxPanel.
import {openHelp} from '../ui-help-dialog.js?v=__BUILD_ID__';
import {setControlChecked} from '../ui-control.js?v=__BUILD_ID__';
import {setLayoutInert} from '../ui-layout.js?v=__BUILD_ID__';
import {onPresetState} from '../preset-library-ui.js?v=__BUILD_ID__';
import {MASTER_FX_RANGE_FORMATS} from '../master-fx-format.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {mountReadout} from './readout.js?v=__BUILD_ID__';
import {mountLedToggle} from './led-toggle.js?v=__BUILD_ID__';
import {createModule} from './module.js?v=__BUILD_ID__';
import {createMeter} from './meter.js?v=__BUILD_ID__';
import {meterDisplayFraction} from '../sid-meter-display.js?v=__BUILD_ID__';
import {onFxLevels,formatReduction,formatSplitReduction} from '../fx-levels.js?v=__BUILD_ID__';
import {fxBypassState,FX_SECTIONS} from './fx-logic.js?v=__BUILD_ID__';

const SVG_NS='http://www.w3.org/2000/svg';

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}
function button(doc,className,text,label){
 const b=el(doc,'button',className,text);
 b.type='button';
 if(label)b.setAttribute('aria-label',label);
 return b;
}
function svg(doc,tag){
 return doc.createElementNS?doc.createElementNS(SVG_NS,tag):doc.createElement(tag);
}
function line(doc,x1,y1,x2,y2){
 const l=svg(doc,'line');
 for(const [k,v] of Object.entries({x1,y1,x2,y2}))l.setAttribute(k,String(v));
 return l;
}
function poly(doc,tag,points){
 const p=svg(doc,tag);
 p.setAttribute('points',points);
 return p;
}
/** Decorative orange arrow between sections (board: 24 × 20, 3 px line, filled head). */
function arrow(doc){
 const s=svg(doc,'svg');
 s.setAttribute('class','ss-fx-arrow');
 s.setAttribute('viewBox','0 0 24 20');
 s.setAttribute('aria-hidden','true');
 s.append(line(doc,0,10,20,10),poly(doc,'polygon','14,2 24,10 14,18'));
 return s;
}
/**
 * Decorative join from the Keys and Drums centres (±60 from the row centre)
 * into the chain, then the arrow head (board: the 24 px gap after Input).
 */
function join(doc){
 const s=svg(doc,'svg');
 s.setAttribute('class','ss-fx-join');
 s.setAttribute('viewBox','0 0 24 136');
 s.setAttribute('aria-hidden','true');
 s.append(poly(doc,'polyline','0,8 8,8 12,68'),poly(doc,'polyline','0,128 8,128 12,68'),
  line(doc,12,68,20,68),poly(doc,'polygon','14,60 24,68 14,76'));
 return s;
}
// One stereo meter in stereo. With split outputs a second one appears: synth left, drums right.
function postMeter(doc,title){
 const box=el(doc,'div','ss-fx-post');
 box.append(el(doc,'span','ss-fx-post__lab','Post'));
 const pair=el(doc,'div','ss-fx-post__pair');
 const meter=createMeter({cells:24,channels:2,label:title+' output level, left and right',doc});
 const drums=createMeter({cells:24,channels:2,label:title+' drums output level, left and right',doc});
 drums.element.hidden=true;
 pair.append(meter.element,drums.element);
 const lr=el(doc,'div','ss-fx-lr');
 lr.setAttribute('aria-hidden','true');
 const captions=['L','R'].map(text=>el(doc,'span','',text));
 lr.append(...captions);
 box.append(pair,lr);
 let split=false;
 const setSplit=on=>{
  if(on===split)return;
  split=on;
  drums.element.hidden=!on;
  box.classList.toggle('is-split',on);
  captions[0].textContent=on?'Syn':'L';
  captions[1].textContent=on?'Drm':'R';
  meter.element.setAttribute('aria-label',title+(on?' synth':'')+' output level, left and right');
  if(!on)drums.set(0,0);
 };
 return {element:box,meter,drums,setSplit};
}

export function mountFxPage(doc=globalThis.document,{win=globalThis.window,onHelp=openHelp}={}){
 const $=id=>doc.getElementById(id);
 const panel=$('fxPanel');
 if(!panel||panel.querySelector('.ss-fx'))return null;
 const page=el(doc,'div','ss-panel ss-fx');
 const sections={};
 const meters={},reductions={};
 // Every adopted skin: preset loads write the native controls without events.
 const skins=[];
 const keep=skin=>{skins.push(skin);return skin};

 // ── Input ──
 const input=createModule({title:'Input',helpKey:'fx-input',onHelp,doc});
 input.element.classList.add('ss-fx-input');
 const inputs=el(doc,'div','ss-fx-inputs');
 const busButtons=[];
 for(const [id,label,sub,name] of [['fxInputKeys','Keys','SID 1–3','Keys, SID 1 to 3, through the effects'],['fxInputDrums','Drums','SID 4–6','Drums, SID 4 to 6, through the effects']]){
  const box=$(id);
  if(!box)continue;
  const led=keep(mountLedToggle(box,{label,name,doc}));
  led.element.classList.add('ss-fx-bus');
  led.element.append(el(doc,'span','ss-fx-bus__sub',sub));
  inputs.append(led.element);
  busButtons.push(led);
 }
 const bypass=button(doc,'ss-led ss-fx-bypass','Bypass','Bypass all effects');
 let remembered=null;
 bypass.addEventListener('click',()=>{
  const {next}=fxBypassState(readInput(),remembered);
  remembered=next.remember;
  const keys=$('fxInputKeys'),drums=$('fxInputDrums');
  setControlChecked(keys,next.input.keys,{emitChange:false});
  // One change event: the studio reads both inputs together.
  if(!setControlChecked(drums,next.input.drums,{emitChange:true}))drums?.dispatchEvent(new Event('change',{bubbles:true}));
  refresh();
 });
 // Keys and Drums sit on the row centre (±60) so the join meets them; Bypass hangs below.
 const bypassBox=el(doc,'div','ss-fx-bypassbox');
 bypassBox.append(bypass);
 inputs.append(bypassBox);
 input.body.append(inputs);
 page.append(input.element);

 // ── Effect sections ──
 FX_SECTIONS.forEach((spec,index)=>{
  page.append(index===0?join(doc):arrow(doc));
  const module=createModule({title:spec.title,helpKey:'fx-'+spec.key,onHelp,doc});
  module.element.classList.add('ss-fx-sec','ss-fx-sec--'+spec.key);
  page.append(module.element);
  if(spec.later){
   module.element.classList.add('is-later');
   module.head.querySelector('.ss-module__title')?.append(el(doc,'span','ss-fx-soon',' · Coming soon'));
  }
  const top=el(doc,'div','ss-fx-top');
  const faders=el(doc,'div','ss-fx-faders');
  const body=el(doc,'div','ss-fx-body');
  const post=postMeter(doc,spec.title);
  body.append(faders,post.element);
  meters[spec.key]=post;
  module.body.append(top,body);
  // On, toggles, selects.
  for(const item of spec.top){
   if(item.kind==='led'){
    const box=$(item.id);
    if(box)top.append(keep(mountLedToggle(box,{label:item.label,name:item.name,doc})).element);
   }else if(item.kind==='readout'){
    const select=$(item.id);
    if(!select)continue;
    const slot=el(doc,'div','ss-fx-ro');
    const r=keep(mountReadout(select,{label:item.label,name:item.name,vertical:true,doc,win}));
    slot.append(r.element);
    top.append(slot);
    if(item.id==='fxDelayDivision')sections.divisionSlot=slot;
   }else if(item.kind==='later-led'){
    const b=button(doc,'ss-led',item.label,item.name+', not available yet');
    b.disabled=true;
    top.append(b);
   }else if(item.kind==='reduction'){
    const slot=el(doc,'div','ss-fx-ro');
    const ro=el(doc,'div','ss-readout ss-readout--v ss-fx-reduction');
    ro.setAttribute('role','img');
    ro.setAttribute('aria-label',item.name);
    const lcd=el(doc,'span','ss-readout__lcd','0.0 dB');
    ro.append(el(doc,'span','ss-readout__lab',item.label),lcd);
    slot.append(ro);
    top.append(slot);
    reductions[spec.key]=lcd;
   }
  }
  for(const f of spec.faders){
   if(f.later){
    // Drawn disabled until the engine has it (owner: show disabled).
    const dummy=doc.createElement('input');
    dummy.type='range';
    dummy.min=String(f.min);dummy.max=String(f.max);dummy.step=String(f.step??1);dummy.value=String(f.value);
    dummy.disabled=true;
    dummy.setAttribute('aria-label',f.name+', not available yet');
    const fader=mountFader(dummy,{label:f.label,color:'accent',format:f.format,doc});
    fader.element.classList.add('is-disabled');
    fader.element.setAttribute('inert','');
    faders.append(fader.element);
    continue;
   }
   const range=$(f.id);
   if(!range)continue;
   const fader=keep(mountFader(range,{label:f.label,color:'accent',format:MASTER_FX_RANGE_FORMATS[f.id],curve:f.curve??'linear',doc}));
   if(f.id==='fxDelayTime')sections.timeFader=fader.element;
   faders.append(fader.element);
  }
  if(spec.later)module.element.setAttribute('inert','');
  sections[spec.key]={module,spec};
 });
 // The value outputs the studio still writes stay in the hidden #fxNatives holder.
 panel.prepend(page);

 function readInput(){
  return {keys:$('fxInputKeys')?.checked===true,drums:$('fxInputDrums')?.checked===true};
 }
 function refresh(){
  const state=readInput();
  const bypassed=!state.keys&&!state.drums;
  bypass.setAttribute('aria-pressed',String(bypassed));
  for(const skin of skins)skin.refresh?.();
  for(const spec of FX_SECTIONS){
   const on=spec.enabledId?$(spec.enabledId)?.checked===true:false;
   sections[spec.key]?.module.setHatched(spec.later||bypassed||!on);
  }
  const sync=$('fxDelaySync')?.checked!==false;
  if(sections.divisionSlot)setLayoutInert(sections.divisionSlot,!sync);
  if(sections.timeFader)setLayoutInert(sections.timeFader,sync);
 }
 // Preset loads write these without events: refresh on panel changes and next frame.
 const later=fn=>(win?.requestAnimationFrame??(f=>setTimeout(f,16)))(fn);
 const soon=()=>{refresh();later(refresh)};
 panel.addEventListener('change',event=>{
  if(event.target?.id==='fxInputKeys'||event.target?.id==='fxInputDrums'){if(event.target.checked)remembered=null}
  soon();
 });
 panel.addEventListener('click',soon);
 $('ui2FxToggle')?.addEventListener('click',soon);
 onPresetState(soon);
 // Live levels (E7): post meters and gain reduction, at the worklet's UI rate.
 onFxLevels(levels=>{
  const drums=levels.drums;
  for(const [key,post] of Object.entries(meters)){
   const [l,r]=levels.post[key]??[0,0];
   post.meter.set(meterDisplayFraction(l),meterDisplayFraction(r));
   post.setSplit(Boolean(drums));
   if(drums){
    const [dl,dr]=drums.post[key]??[0,0];
    post.drums.set(meterDisplayFraction(dl),meterDisplayFraction(dr));
   }
  }
  for(const [key,lcd] of Object.entries(reductions)){
   const text=drums?formatSplitReduction(levels.reduction[key],drums.reduction[key]):formatReduction(levels.reduction[key]);
   if(lcd.textContent!==text)lcd.textContent=text;
  }
 });
 refresh();
 return {element:page,refresh};
}
