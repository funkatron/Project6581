// UI v2 SYNTH page, first slice (U3a): the board's top row — Voices,
// Oscillators and Envelope generators — built from the existing controls.
// Every control is adopted (moved, same node, id and listeners), never copied.
// The SID 1–3 cards are rebuilt by sid-engine-panels-ui.js on every preset
// load; it fires `sid-engines-rendered` and this page re-adopts from the new
// cards. Controls not yet rebuilt (pan, filter, volume, pitch envelope, LFOs)
// stay in the v1 cards below the new row until U3b–U3d.
// Everything stays inside #voicePanel, so edits still mark the patch unsaved.
import {openHelp} from '../ui-help-dialog.js?v=0.42.0+20261202T231220047Z';
import {mountFader} from './fader.js?v=0.42.0+20261202T231220047Z';
import {mountSwitch} from './switch.js?v=0.42.0+20261202T231220047Z';
import {mountReadout} from './readout.js?v=0.42.0+20261202T231220047Z';
import {mountLedToggle} from './led-toggle.js?v=0.42.0+20261202T231220047Z';
import {createModule,createGroup,tintBackground} from './module.js?v=0.42.0+20261202T231220047Z';
import {WAVE_ICONS,ASSIGN_LABELS,DETUNE_DEFAULT,ENVELOPE_BOX,formatCents,synthFaderSpecs,
 envelopePoints,voiceSlots,voiceSlotsLabel} from './synth-logic.js?v=0.42.0+20261202T231220047Z';

export const SYNTH_CHIPS=[0,1,2];
const SVG_NS='http://www.w3.org/2000/svg';

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}
function svg(doc,tag,attrs={}){
 const node=doc.createElementNS?doc.createElementNS(SVG_NS,tag):doc.createElement(tag);
 for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
 return node;
}

/** Hides a v1 container whose controls moved (kept in the DOM, as A2 requires). */
function retire(node){
 if(!node)return;
 node.classList.add('ss-retired');
 node.setAttribute('aria-hidden','true');
}

/** Dims a fader in place (no reflow) and takes it out of touch and focus order. */
export function setFaderInactive(fader,inactive){
 const root=fader?.element??fader;
 if(!root)return;
 root.classList.toggle('is-disabled',Boolean(inactive));
 if(inactive)root.setAttribute('inert','');else root.removeAttribute('inert');
}

function engineName(chip){return 'SID '+(chip+1)}
function engineTint(chip){return 'sid'+(chip+1)}

/** A tinted SID group with its own header element (so the header can hold a control). */
function sidGroup(doc,chip,{title=''}={}){
 const root=el(doc,'div','ss-group ss-synth-group');
 root.dataset.engine=String(chip);
 root.style.setProperty('background',tintBackground(engineTint(chip)));
 const head=el(doc,'div','ss-group__h ss-group__h--'+engineTint(chip),title);
 const run=el(doc,'div','ss-run');
 root.append(head,run);
 return {element:root,head,run};
}

function envelopeShape(doc,chip){
 const box=el(doc,'div','ss-synth-envshape');
 box.setAttribute('role','img');
 const art=svg(doc,'svg',{viewBox:'0 0 '+ENVELOPE_BOX.width+' '+ENVELOPE_BOX.height,preserveAspectRatio:'none','aria-hidden':'true'});
 for(const x of [44,88,132])art.append(svg(doc,'line',{x1:x,y1:0,x2:x,y2:ENVELOPE_BOX.height,'vector-effect':'non-scaling-stroke',class:'ss-synth-envshape__grid'}));
 const line=svg(doc,'polyline',{'vector-effect':'non-scaling-stroke',class:'ss-synth-envshape__line',points:''});
 art.append(line);
 box.append(art);
 const render=values=>{
  line.setAttribute('points',envelopePoints(values));
  box.setAttribute('aria-label',engineName(chip)+' envelope shape: attack '+values.attackText+', decay '+values.decayText
   +', sustain '+values.sustainText+', release '+values.releaseText);
 };
 return {element:box,render};
}

/**
 * Builds the row and adopts the controls. Returns null when there is nothing to
 * build (no #voicePanel, or already mounted).
 */
export function mountSynthPage(doc=globalThis.document,{win=globalThis.window,onHelp=openHelp}={}){
 const $=id=>doc.getElementById(id);
 const panel=$('voicePanel'),enginesHost=$('sidEngines');
 if(!panel||!enginesHost||panel.querySelector('.ss-synth'))return null;
 const specs=synthFaderSpecs();

 const page=el(doc,'div','ss-panel ss-synth');
 const row=el(doc,'div','ss-synth-row');
 page.append(row);

 // ── Voices ──────────────────────────────────────────────────────────────
 const voicesModule=createModule({title:'Voices',helpKey:'voice-allocation',onHelp,doc});
 voicesModule.element.classList.add('ss-synth-voices');
 const voicesGroups=el(doc,'div','ss-groups ss-synth-grow');
 const voicesGroup=createGroup({doc});
 voicesGroups.append(voicesGroup.element);
 voicesModule.body.append(voicesGroups);
 const voicesRun=el(doc,'div','ss-synth-voices__run');
 voicesGroup.body.append(voicesRun);

 const assign=mountSwitch($('voiceAssign'),{label:'Assign',name:'Voice assignment',labels:ASSIGN_LABELS,doc});
 const detuneInput=$('detune');
 const detuneRow=detuneInput.closest?.('.voice-allocation-param-grid');
 const detune=mountFader(detuneInput,{label:'Detune',color:'global',format:formatCents,defaultValue:DETUNE_DEFAULT,doc});
 const readouts=el(doc,'div','ss-synth-voices__ro');
 const voiceCount=mountReadout($('voiceCount'),{label:'Voices',name:'Voices, total SID oscillators',vertical:true,host:readouts,doc,win});
 const unison=mountReadout($('unisonCount'),{label:'Unison',name:'Unison, oscillators per note',vertical:true,host:readouts,doc,win});
 voicesRun.append(assign.element,detune.element,readouts);

 const active=el(doc,'div','ss-synth-active');
 active.setAttribute('role','img');
 const activeTitle=el(doc,'span','ss-synth-active__title','Active voices');
 activeTitle.setAttribute('aria-hidden','true');
 active.append(activeTitle);
 const dots=SYNTH_CHIPS.map(chip=>{
  const line=el(doc,'div','ss-synth-active__row');
  const name=el(doc,'span','ss-synth-active__name ss-synth-active__name--'+engineTint(chip),engineName(chip));
  name.setAttribute('aria-hidden','true');
  const cells=el(doc,'div','ss-synth-active__dots');
  const row=[0,1,2].map(()=>{
   const dot=el(doc,'span','ss-synth-active__dot ss-synth-active__dot--'+engineTint(chip));
   dot.setAttribute('aria-hidden','true');
   cells.append(dot);
   return dot;
  });
  line.append(name,cells);
  active.append(line);
  return row;
 });
 voicesGroup.element.append(active);
 const capacity=$('voiceCapacity');
 if(capacity){capacity.classList.add('ss-native-hidden');voicesGroup.element.append(capacity)}
 const renderActive=()=>{
  const slots=voiceSlots($('voiceCount')?.value);
  slots.forEach((voices,chip)=>voices.forEach((on,voice)=>dots[chip][voice].classList.toggle('is-lit',on)));
  active.setAttribute('aria-label',voiceSlotsLabel(slots));
 };
 const renderVoices=()=>{voiceCount.refresh();unison.refresh();renderActive()};
 $('voiceCount')?.addEventListener('change',renderVoices);
 $('unisonCount')?.addEventListener('change',renderVoices);
 renderVoices();

 // Detune is unavailable with unison 1 (sid-studio sets `disabled`): dim it in place.
 const syncDetune=()=>setFaderInactive(detune,detuneInput.disabled);
 syncDetune();
 const Observer=win?.MutationObserver??globalThis.MutationObserver;
 if(Observer)new Observer(syncDetune).observe(detuneInput,{attributes:true,attributeFilter:['disabled']});

 // ── Oscillators and Envelope generators: one tinted group per SID ─────────
 const oscModule=createModule({title:'Oscillators',helpKey:'oscillators',onHelp,doc});
 oscModule.element.classList.add('ss-synth-osc');
 const oscGroups=el(doc,'div','ss-groups');
 oscModule.body.append(oscGroups);
 const envModule=createModule({title:'Envelope generators',helpKey:'envelopes',onHelp,doc});
 envModule.element.classList.add('ss-synth-env');
 const envGroups=el(doc,'div','ss-groups');
 envModule.body.append(envGroups);

 const columns=SYNTH_CHIPS.map(chip=>{
  const osc=sidGroup(doc,chip);
  osc.head.classList.add('ss-synth-onhead');
  const ro=el(doc,'div','ss-synth-ro');
  osc.element.append(ro);
  oscGroups.append(osc.element);
  const env=sidGroup(doc,chip,{title:engineName(chip)});
  const shape=envelopeShape(doc,chip);
  env.element.append(shape.element);
  envGroups.append(env.element);
  return {osc,ro,env,shape};
 });

 row.append(voicesModule.element,oscModule.element,envModule.element);

 // v1 containers whose controls now live in the row (kept in the DOM, hidden).
 retire(panel.querySelector(':scope>h2'));
 retire(panel.querySelector('.voice-allocation'));
 retire(detuneRow);
 // Play target and key/scale are on the drawer bar and the top bar (U2).
 retire(panel.querySelector('.play-target'));
 retire(panel.querySelector('.scale-controls'));
 panel.insertBefore(page,enginesHost);

 /** Moves one SID card's oscillator and envelope controls into its columns. */
 function adoptCard(chip){
  const card=enginesHost.querySelector('.sid-engine-card[data-engine="'+chip+'"]');
  const column=columns[chip];
  if(!card)return null;
  const name=engineName(chip),color=engineTint(chip);
  const find=prop=>card.querySelector('[data-prop="'+prop+'"]');
  column.osc.head.replaceChildren();
  column.osc.run.replaceChildren();
  column.ro.replaceChildren();
  column.env.run.replaceChildren();

  // Engine on/off: the header LED ("SID 1 · ON"). The card listens on `input`.
  const enabled=find('enabled');
  if(enabled){
   const led=mountLedToggle(enabled,{name:name+' engine',className:'ss-synth-on',events:['input','change'],doc});
   const lamp=el(doc,'span','ss-synth-on__lamp');
   lamp.setAttribute('aria-hidden','true');
   const text=el(doc,'span','ss-synth-on__text');
   text.setAttribute('aria-hidden','true');
   led.element.append(lamp,text);
   const renderOn=()=>{text.textContent=name+' · '+(enabled.checked?'ON':'OFF')};
   enabled.addEventListener('change',renderOn);
   enabled.addEventListener('input',renderOn);
   renderOn();
   column.osc.head.append(led.element,enabled);
  }

  const wave=find('wave');
  const faders={};
  const adoptFader=(spec,run)=>{
   const input=find(spec.prop);
   if(!input)return;
   retire(input.closest?.('.param-row'));
   const fader=mountFader(input,{label:spec.label,color,format:spec.format,defaultValue:spec.defaultValue,doc});
   input.setAttribute('aria-label',name+' '+spec.name);
   run.append(fader.element);
   faders[spec.prop]=fader;
  };
  if(wave){
   const sw=mountSwitch(wave,{label:'Wave',name:name+' waveform',icons:WAVE_ICONS,inset:true,doc});
   column.osc.run.append(sw.element);
  }
  for(const spec of specs.oscillator)adoptFader(spec,column.osc.run);
  for(const spec of specs.envelope)adoptFader(spec,column.env.run);

  // PW, PWM and Rate apply to Pulse only: dimmed in place otherwise (v1 hides the rows).
  const syncPulse=()=>{
   const pulse=wave?.value==='square';
   for(const spec of specs.oscillator)if(spec.pulseOnly)setFaderInactive(faders[spec.prop],!pulse);
  };
  wave?.addEventListener('change',syncPulse);
  wave?.addEventListener('input',syncPulse);
  syncPulse();

  const model=card.querySelector('select[data-prop="model"]');
  if(model){
   retire(model.closest?.('label'));
   mountReadout(model,{label:'Model',name:name+' chip model',host:column.ro,
    display:option=>option.value,doc,win});
  }

  // The v1 card keeps pan, filter, volume and the pitch envelope until U3b/U3d.
  retire(card.querySelector('.sid-engine-voice-heading'));
  retire(card.querySelector('.voice-toggles'));

  const renderShape=()=>{
   const values={};
   for(const spec of specs.envelope){
    const input=faders[spec.prop]?.input;
    values[spec.prop]=Number(input?.value);
    values[spec.prop+'Text']=spec.format(values[spec.prop]);
   }
   column.shape.render(values);
  };
  for(const spec of specs.envelope){
   const input=faders[spec.prop]?.input;
   input?.addEventListener('input',renderShape);
   input?.addEventListener('change',renderShape);
  }
  renderShape();
  return {faders};
 }

 const adoptAll=()=>{
  const adopted=SYNTH_CHIPS.map(adoptCard);
  renderVoices();
  return adopted;
 };
 enginesHost.addEventListener('sid-engines-rendered',adoptAll);
 let adopted=adoptAll();

 return {element:page,assign,detune,voiceCount,unison,
  get columns(){return adopted},
  /** Re-adopts from the current cards (the render event does this automatically). */
  readopt(){adopted=adoptAll();return adopted}};
}
