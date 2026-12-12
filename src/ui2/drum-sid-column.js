// UI v2 DRUMS: one column per drum SID (S3 of agents/drums-page-plan.md), laid out like
// the SYNTH page's SID columns. Every control is a v1 node adopted in place (same id,
// listeners and ARIA), as on every v2 page:
// - voice controls from the bus card (drum-slot-voice-ui.js, `#drumBusPanel{bus}`):
//   Sound, Pitch offset, waves, A D S R, the SID 6 Closed/Open hat buttons;
// - chip controls from the SID card inside it (sid-engine-panels-ui.js): On, Model, Boost,
//   filter type, Cut, Res, Vol.
// v1 rebuilds the cards on tab, hat, wave, sound and preset changes and fires
// `drum-sids-rendered`; the page calls adopt() again. Only nodes still inside the cards are
// taken (adopted ones were moved out), so a second call never duplicates.
// Pulse, P.Env and LFO are chips: onChip(kind, bus, button) opens their panel (S4).
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {mountReadout} from './readout.js?v=__BUILD_ID__';
import {mountSwitch} from './switch.js?v=__BUILD_ID__';
import {mountLedToggle} from './led-toggle.js?v=__BUILD_ID__';
import {createMeter} from './meter.js?v=__BUILD_ID__';
import {WAVE_ICONS,FILTER_LABELS,formatHz,formatPercent} from './synth-logic.js?v=__BUILD_ID__';
import {DRUM_VOICE_FADERS} from './drums-logic.js?v=__BUILD_ID__';

const SVG_NS='http://www.w3.org/2000/svg';
/** The bus filter and volume faders, from the SID card: key, label, name, format, curve. */
const CHIP_FADERS=[['cutoff','Cut','bus filter cutoff',formatHz,'log'],['resonance','Res','bus filter resonance',formatPercent,'linear']];
const VOICE_FADERS=['Attack','Decay','Sustain','Release'];
const HAT_SHORT={ch:'CH',oh:'OH'};

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}
function waveIcon(doc,d){
 const make=tag=>doc.createElementNS?doc.createElementNS(SVG_NS,tag):doc.createElement(tag);
 const svg=make('svg');
 svg.setAttribute('viewBox','0 0 24 12');
 svg.setAttribute('class','ss-switch__icon');
 svg.setAttribute('aria-hidden','true');
 const path=make('path');
 path.setAttribute('d',d);
 svg.append(path);
 return svg;
}
/** A small-caps label over a slot (readouts row). */
function field(doc,label,className){
 const box=el(doc,'div','ss-dsid__field '+className);
 const lab=el(doc,'span','ss-dsid__lab',label);
 const slot=el(doc,'div','ss-dsid__slot');
 box.append(lab,slot);
 return {element:box,lab,slot};
}
function group(doc,title,className){
 const box=el(doc,'div','ss-dsid__grp '+className);
 const head=el(doc,'span','ss-dsid__grptitle',title);
 const row=el(doc,'div','ss-dsid__grprow');
 box.append(head,row);
 return {element:box,head,row};
}
function chip(doc,kind,label,name){
 const b=el(doc,'button','ss-dsid__chip ss-dsid__chip--'+kind);
 b.type='button';
 b.dataset.chip=kind;
 b.setAttribute('aria-haspopup','dialog');
 b.setAttribute('aria-label',name);
 const lab=el(doc,'span','ss-dsid__chiplab',label);
 const text=el(doc,'span','ss-dsid__chiptext','—');
 const arrow=el(doc,'span','ss-dsid__chiparr','›');
 arrow.setAttribute('aria-hidden','true');
 b.append(lab,text,arrow);
 return {button:b,lab,text};
}

/**
 * @param {object} options spec (a DRUM_SIDS entry), onChip(kind, bus, button), doc, win
 * @returns {{element, head, ms, lfo, panHost, meter, adopt(voiceCard), refresh()}}
 */
export function createDrumSidColumn({spec,onChip=()=>{},doc=globalThis.document,win=globalThis.window}={}){
 const sid=spec.sid,tint=spec.tint,hat=spec.bus===2;
 const column=el(doc,'div','ss-drums-sid ss-dsid ss-drums-sid--'+tint);
 // MIDI knobs find this column's faders by bus (midi-knob-control.js); Track ◀ ▶ outlines it by engine.
 column.dataset.drumBus=String(spec.bus);
 column.dataset.engine=String(spec.chip);

 // ── Header: name · On · (SID 6: Closed hat | Open hat) · M S ──
 const head=el(doc,'div','ss-dsid__head');
 const name=el(doc,'span','ss-dsid__name','SID '+sid+' · '+spec.name);
 const tools=el(doc,'div','ss-dsid__tools');
 const onSlot=el(doc,'div','ss-dsid__on');
 const hatSlot=el(doc,'div','ss-dsid__hat');
 const msSlot=el(doc,'div','ss-dsid__ms');
 tools.append(onSlot);
 if(hat)tools.append(hatSlot);
 tools.append(msSlot);
 head.append(name,tools);

 // ── Readouts: Sound · Pitch · Model · Boost ──
 const ros=el(doc,'div','ss-dsid__ros');
 const sound=field(doc,'Sound','ss-dsid__field--sound');
 const pitch=field(doc,hat?'Pitch · CH + OH':'Pitch','ss-dsid__field--pitch');
 const model=field(doc,'Model','ss-dsid__field--model');
 const boost=field(doc,'Boost','ss-dsid__field--boost');
 ros.append(sound.element,pitch.element,model.element,boost.element);

 // ── Faders: Voice · Filter · Output ──
 const groups=el(doc,'div','ss-dsid__groups');
 const voice=group(doc,'Voice','ss-dsid__grp--voice');
 const waves=el(doc,'div','ss-dsid__waves');
 const adsr=el(doc,'div','ss-dsid__faders');
 voice.row.append(waves,adsr);
 const filter=group(doc,'Filter','ss-dsid__grp--filter');
 const mode=el(doc,'div','ss-dsid__mode');
 const filterFaders=el(doc,'div','ss-dsid__faders');
 filter.row.append(mode,filterFaders);
 const output=group(doc,'Output','ss-dsid__grp--output');
 const vol=el(doc,'div','ss-dsid__faders');
 const panHost=el(doc,'div','ss-dsid__pan');
 const meterBox=el(doc,'div','ss-dsid__meter');
 const meter=createMeter({cells:20,channels:2,label:'SID '+sid+' level, left and right',doc});
 const lr=el(doc,'div','ss-dsid__lr');
 lr.setAttribute('aria-hidden','true');
 lr.append(el(doc,'span','','L'),el(doc,'span','','R'));
 meterBox.append(meter.element,lr);
 output.row.append(vol,panHost,meterBox);
 if(hat)voice.head.classList.add('ss-dsid__grptitle--lane');
 groups.append(voice.element,filter.element,output.element);

 // ── Chips: P.Env · Pulse · LFO (LED toggles the LFO; the chip opens its panel) ──
 const chips=el(doc,'div','ss-dsid__chips');
 const penv=chip(doc,'penv','P.Env','Pitch envelope, SID '+sid+' '+spec.name);
 const pulse=chip(doc,'pulse','Pulse','Pulse width and PWM, SID '+sid+' '+spec.name);
 const lfoBox=el(doc,'div','ss-dsid__lfo');
 const lfo=el(doc,'button','ss-dsid__lfoled');
 lfo.type='button';
 lfo.setAttribute('aria-pressed','false');
 lfo.setAttribute('aria-label','LFO, SID '+sid+' '+spec.name);
 const lfoChip=chip(doc,'lfo','LFO','LFO settings, SID '+sid+' '+spec.name);
 lfoBox.append(lfo,lfoChip.button);
 chips.append(penv.button,pulse.button,lfoBox);
 for(const c of [penv,pulse,lfoChip])c.button.addEventListener('click',()=>{
  if(c.button.getAttribute('aria-disabled')==='true')return;
  onChip(c.button.dataset.chip,spec.bus,c.button);
 });

 column.append(head,ros,groups,chips);

 // v1 rebuilds the card under a tapped wave or hat button: focus goes back to its twin.
 let focusKey=null;
 column.addEventListener('focusin',event=>{
  const t=event.target;
  focusKey=t.dataset?.wave?'[data-wave="'+t.dataset.wave+'"]':t.dataset?.hat?'[data-hat="'+t.dataset.hat+'"]':null;
 });
 column.addEventListener('focusout',event=>{
  if(event.relatedTarget&&!column.contains(event.relatedTarget))focusKey=null;
 });
 function restoreFocus(){
  const active=doc.activeElement;
  if(!focusKey||(active&&active!==doc.body&&active.isConnected!==false))return;
  column.querySelector(focusKey)?.focus?.();
 }

 // ── Adoption ──
 let card=null,hatLane='ch';
 const take=(root,selector)=>root?.querySelector(selector)??null;
 function adoptVoice(c){
  const soundSelect=take(c,'select[aria-label$="sequence sound"]');
  if(soundSelect)sound.slot.replaceChildren(mountReadout(soundSelect,{label:'',name:'SID '+sid+' sound',doc,win}).element);
  const offset=take(c,'select[aria-label$="pitch offset semitones"]');
  if(offset)pitch.slot.replaceChildren(mountReadout(offset,{label:'',name:'SID '+sid+' pitch offset',doc,win}).element);
  const waveGroup=take(c,'.drum-bus-waves');
  if(waveGroup){
   for(const b of waveGroup.querySelectorAll('.drum-wave-btn')){
    b.classList.add('ss-dsid__wave');
    if(!b.querySelector('svg')&&WAVE_ICONS[b.dataset.wave]){
     b.setAttribute('aria-label',b.textContent);
     b.title=b.textContent;
     b.replaceChildren(waveIcon(doc,WAVE_ICONS[b.dataset.wave]));
    }
   }
   waves.replaceChildren(waveGroup);
  }
  // A D S R by their v1 row label; pulse rows stay in the card for the Pulse panel (S4).
  const rows=[...(c?.querySelectorAll('.drum-bus-controls .param-row')??[])];
  const found=VOICE_FADERS.map(label=>rows.find(row=>row.querySelector('.param-label')?.textContent?.trim()===label)?.querySelector('input[type=range]'));
  if(found.every(Boolean)){
   adsr.replaceChildren();
   VOICE_FADERS.forEach((label,i)=>{
    const spec2=DRUM_VOICE_FADERS[label];
    found[i].setAttribute('aria-label','SID '+sid+' '+spec2.name.toLowerCase());
    adsr.append(mountFader(found[i],{label:spec2.label,color:tint,format:spec2.format,doc}).element);
   });
  }
  if(hat){
   const buttons=take(c,'.drum-hat-edit');
   if(buttons){
    for(const node of [...buttons.childNodes])if(node.nodeType===3)node.remove();
    buttons.className='ss-pill';
    for(const b of buttons.querySelectorAll('button')){
     b.classList.add('ss-pill__opt');
     b.textContent=b.dataset.hat==='oh'?'Open hat':'Closed hat';
    }
    hatSlot.replaceChildren(buttons);
   }
   hatLane=hatSlot.querySelector('[aria-pressed="true"]')?.dataset.hat==='oh'?'oh':'ch';
  }
 }
 function adoptChip(c){
  const engine=take(c,'.sid-engine-card');
  if(!engine)return;
  const modelSelect=take(engine,'select[data-prop="model"]');
  if(modelSelect)model.slot.replaceChildren(mountReadout(modelSelect,{label:'',name:'SID '+sid+' model',display:option=>option.textContent.replace(/^MOS\s*/,''),doc,win}).element);
  const boostSelect=take(engine,'select[data-prop="outputBoostDb"]');
  if(boostSelect)boost.slot.replaceChildren(mountReadout(boostSelect,{label:'',name:'SID '+sid+' output boost',doc,win}).element);
  const enabled=take(engine,'input[data-prop="enabled"]');
  if(enabled)onSlot.replaceChildren(mountLedToggle(enabled,{label:'On',name:'SID '+sid+' output on',events:['input','change'],doc}).element);
  const modeSelect=take(engine,'select[data-filter="mode"]');
  if(modeSelect)mode.replaceChildren(mountSwitch(modeSelect,{label:'',labels:FILTER_LABELS,name:'SID '+sid+' bus filter type',doc}).element);
  const inputs=CHIP_FADERS.map(([key])=>take(engine,'input[data-filter="'+key+'"]'));
  if(inputs.every(Boolean)){
   filterFaders.replaceChildren();
   CHIP_FADERS.forEach(([,label,what,format,curve],i)=>{
    inputs[i].setAttribute('aria-label','SID '+sid+' '+what);
    filterFaders.append(mountFader(inputs[i],{label,color:tint,format,curve,doc}).element);
   });
  }
  const volume=take(engine,'input[data-filter="volume"]');
  if(volume){
   volume.setAttribute('aria-label','SID '+sid+' bus volume');
   vol.replaceChildren(mountFader(volume,{label:'Vol',color:tint,format:formatPercent,doc}).element);
  }
 }

 // ── Display: lane labels and chip texts (v1 writes some selects without events) ──
 function refresh(){
  const lane=hat?' · '+HAT_SHORT[hatLane]:'';
  sound.lab.textContent='Sound'+lane;
  voice.head.textContent='Voice'+(hat?' · '+(hatLane==='oh'?'Open hat':'Closed hat'):'');
  penv.lab.textContent='P.Env'+lane;
  pulse.lab.textContent='Pulse'+lane;
  const template=card?.querySelector('.drum-bus-pitch [data-pitch-template]');
  penv.text.textContent=template?.selectedOptions?.[0]?.textContent??template?.options?.[template.selectedIndex]?.textContent??'Off';
  const pulseRow=[...(card?.querySelectorAll('.drum-bus-controls .param-row')??[])]
   .find(row=>row.querySelector('.param-label')?.textContent?.trim()==='Pulse width');
  const pulseInput=pulseRow?.querySelector('input[type=range]');
  // Pulse controls exist only while the lane's wave includes pulse (drumBusShowsPulse).
  const hasPulse=Boolean(pulseInput)||Boolean(waves.querySelector('.drum-wave-btn[data-wave="square"][aria-pressed="true"]'));
  pulse.button.setAttribute('aria-disabled',String(!hasPulse));
  pulse.text.textContent=hasPulse&&pulseInput?Math.round(Number(pulseInput.value))+'%':'—';
  lfoChip.text.textContent=lfo.getAttribute('aria-pressed')==='true'?'On':'Off';
 }

 return {
  element:column,spec,head,lfo,panHost,meter,msSlot,
  /** Adopts from the bus card `#drumBusPanel{bus}` and the SID card inside it. */
  adopt(voiceCard){
   card=voiceCard??card;
   if(!card)return;
   adoptVoice(card);
   adoptChip(card);
   refresh();
   restoreFocus();
  },
  refresh,
  get hatLane(){return hatLane}
 };
}
