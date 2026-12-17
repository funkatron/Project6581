// UI v2 DRUMS: one column per drum SID (S3 of agents/drums-page-plan.md), laid out like
// the SYNTH page's SID columns. Every control is a v1 node adopted in place (same id,
// listeners and ARIA), as on every v2 page:
// - voice controls from the bus card (drum-slot-voice-ui.js, `#drumBusPanel{bus}`):
//   Sound, Pitch offset, waves, A D S R, Pulse width / PWM depth / PWM rate, the SID 6
//   Closed/Open hat buttons;
// - chip controls from the SID card inside it (sid-engine-panels-ui.js): Model, Boost,
//   filter type, Cut, Res, Vol. (Drum SIDs are always on.)
// v1 rebuilds the cards on tab, hat, wave, sound and preset changes and fires
// `drum-sids-rendered`; the page calls adopt() again. Only nodes still inside the cards are
// taken (adopted ones were moved out), so a second call never duplicates.
// Layout (board "Drum wave steps", D, Edward 2026-12-17): header (SID 6: Closed hat | Open hat
// tabs) · Sound, Pitch, Model, LFO · Voice + Pulse over one wave row | Filter over its type
// picker | Output over Boost. Pitch opens the pitch sheet (onChip 'penv'); the LFO chip opens
// the drum LFO pop-up (onChip 'lfo'), and its LED toggles the LFO.
import {mountFader} from './fader.js?v=0.158.0+20261217T191548972Z';
import {mountReadout} from './readout.js?v=0.158.0+20261217T191548972Z';
import {WAVE_ICONS,LFO_WAVE_ICONS,LFO_WAVE_NAMES,FILTER_LABELS,formatHz,formatPercent} from './synth-logic.js?v=0.158.0+20261217T191548972Z';
import {DRUM_VOICE_FADERS} from './drums-logic.js?v=0.158.0+20261217T191548972Z';

const SVG_NS='http://www.w3.org/2000/svg';
/** The bus filter and volume faders, from the SID card: key, label, name, format, curve. */
const CHIP_FADERS=[['cutoff','Cut','bus filter cutoff',formatHz,'log'],['resonance','Res','bus filter resonance',formatPercent,'linear']];
const VOICE_FADERS=['Attack','Decay','Sustain','Release'];
const PULSE_FADERS=['Pulse width','PWM depth','PWM rate (Hz)'];
/** Shown while the lane has no pulse wave (v1 leaves the pulse rows out then). */
const PULSE_IDLE={'Pulse width':[0,100,50],'PWM depth':[0,45,0],'PWM rate (Hz)':[0.1,12,1]};
const HAT_SHORT={ch:'CH',oh:'OH'};
/** Short pitch envelope names for the Pitch button ("+48 · Kick"). */
const SHAPE_SHORT={off:'Off',kick:'Kick',tom:'Tom',laser:'Laser',snare:'Snare',custom:'Custom'};

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}
function icon(doc,d,className='ss-switch__icon'){
 const make=tag=>doc.createElementNS?doc.createElementNS(SVG_NS,tag):doc.createElement(tag);
 const svg=make('svg');
 svg.setAttribute('viewBox','0 0 24 12');
 svg.setAttribute('class',className);
 svg.setAttribute('aria-hidden','true');
 const path=make('path');
 path.setAttribute('d',d);
 svg.append(path);
 return svg;
}
/** A small-caps label over a slot (top row). */
function field(doc,label,className){
 const box=el(doc,'div','ss-dsid__field '+className);
 const lab=el(doc,'span','ss-dsid__lab',label);
 const slot=el(doc,'div','ss-dsid__slot');
 box.append(lab,slot);
 return {element:box,lab,slot};
}
/** Title over faders; foot is the button row under them (left empty when the row is shared). */
function group(doc,title,className){
 const box=el(doc,'div','ss-dsid__grp '+className);
 const head=el(doc,'span','ss-dsid__grptitle',title);
 const faders=el(doc,'div','ss-dsid__faders');
 box.append(head,faders);
 return {element:box,head,faders};
}
/** A button drawn like a readout (centred value, arrow) that opens a pop-up instead of a list. */
function opener(doc,kind,name){
 const b=el(doc,'button','ss-readout ss-dsid__open ss-dsid__open--'+kind);
 b.type='button';
 b.dataset.chip=kind;
 b.setAttribute('aria-haspopup','dialog');
 b.dataset.name=name;
 const lcd=el(doc,'span','ss-readout__lcd');
 lcd.setAttribute('aria-hidden','true');
 b.append(lcd);
 return {button:b,lcd};
}

/**
 * @param {object} options spec (a DRUM_SIDS entry), onChip(kind, bus, button) for 'penv' (the
 *   Pitch button), 'lfo' (the LFO chip) and 'steps' (the Steps segment), doc, win
 * @returns {{element, head, lfo, panHost, adopt(voiceCard), refresh()}}
 */
export function createDrumSidColumn({spec,onChip=()=>{},doc=globalThis.document,win=globalThis.window}={}){
 const sid=spec.sid,tint=spec.tint,hat=spec.bus===2;
 const column=el(doc,'div','ss-drums-sid ss-dsid ss-drums-sid--'+tint);
 // MIDI knobs find this column's faders by bus (midi-knob-control.js); Track ◀ ▶ outlines it by engine.
 column.dataset.drumBus=String(spec.bus);
 column.dataset.engine=String(spec.chip);

 // ── Header: the SYNTH column header (ss-group__h). SID 6 adds the Closed hat | Open hat tabs,
 // which choose the lane the controls below edit (no On, M or S here: lane M/S are in the
 // Pattern lane heads).
 const head=el(doc,'div','ss-group__h ss-dsid__head');
 const name=el(doc,'span','ss-dsid__name','SID '+sid+' · '+spec.name);
 const hatSlot=el(doc,'div','ss-dsid__hat');
 head.append(name);
 if(hat){head.classList.add('ss-dsid__head--tabs');head.append(hatSlot)}

 // ── Top row: Sound · Pitch · Model · LFO ──
 const ros=el(doc,'div','ss-dsid__ros');
 const sound=field(doc,'Sound','ss-dsid__field--sound');
 const pitch=field(doc,hat?'Pitch · CH + OH':'Pitch','ss-dsid__field--pitch');
 const model=field(doc,'Model','ss-dsid__field--model');
 const lfoField=field(doc,'LFO','ss-dsid__field--lfo');
 ros.append(sound.element,pitch.element,model.element,lfoField.element);
 // Pitch: the offset and the envelope shape in one button; it opens the pitch sheet, which
 // holds both (Edward, 2026-12-17).
 const pitchOpen=opener(doc,'penv','SID '+sid+' pitch');
 pitch.slot.append(pitchOpen.button);
 // LFO: LED (on/off) and a chip showing the LFO's wave, one segmented pair.
 const lfoBox=el(doc,'div','ss-dsid__lfo');
 const lfo=el(doc,'button','ss-dsid__lfoled');
 lfo.type='button';
 lfo.setAttribute('aria-pressed','false');
 lfo.setAttribute('aria-label','LFO, SID '+sid+' '+spec.name);
 const lfoChip=el(doc,'button','ss-dsid__lfochip');
 lfoChip.type='button';
 lfoChip.dataset.chip='lfo';
 lfoChip.setAttribute('aria-haspopup','dialog');
 const lfoWave=el(doc,'span','ss-dsid__lfowave');
 const lfoArrow=el(doc,'span','ss-dsid__chiparr','›');
 lfoArrow.setAttribute('aria-hidden','true');
 lfoChip.append(lfoWave,lfoArrow);
 lfoBox.append(lfo,lfoChip);
 lfoField.slot.append(lfoBox);
 for(const b of [pitchOpen.button,lfoChip])b.addEventListener('click',()=>onChip(b.dataset.chip,spec.bus,b));

 // ── Faders: Voice + Pulse over the wave row · Filter over its type · Output over Boost ──
 // Slider widths stay equal: each group grows with its slider count (CSS).
 const groups=el(doc,'div','ss-dsid__groups');
 const vp=el(doc,'div','ss-dsid__vp');
 const vpRow=el(doc,'div','ss-dsid__vprow');
 const voice=group(doc,'Voice','ss-dsid__grp--voice');
 const pulse=group(doc,'Pulse','ss-dsid__grp--pulse');
 vpRow.append(voice.element,pulse.element);
 const waves=el(doc,'div','ss-dsid__foot ss-dsid__waves');
 vp.append(vpRow,waves);
 const filter=group(doc,'Filter','ss-dsid__grp--filter');
 const mode=el(doc,'div','ss-dsid__foot ss-dsid__mode');
 filter.element.append(mode);
 const output=group(doc,'Output','ss-dsid__grp--output');
 const vol=el(doc,'div','ss-dsid__vol');
 const panHost=el(doc,'div','ss-dsid__pan');
 // No level meter (Edward, 2026-12-12): the master meter in the top bar shows the output.
 output.faders.append(vol,panHost);
 const boost=el(doc,'div','ss-dsid__foot ss-dsid__boost');
 output.element.append(boost);
 groups.append(vp,filter.element,output.element);

 column.append(head,ros,groups);

 // v1 rebuilds the card under a tapped wave or hat button: focus goes back to its twin.
 let focusKey=null;
 column.addEventListener('focusin',event=>{
  const t=event.target;
  focusKey=t.dataset?.wave?'[data-wave="'+t.dataset.wave+'"]':t.dataset?.hat?'[data-hat="'+t.dataset.hat+'"]':t.dataset?.steps?'[data-steps]':null;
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
 // The pitch shape select and the offset select are driven from the pitch sheet: keep
 // references so the Pitch button still reads them.
 let card=null,hatLane='ch',templateSelect=null,offsetSelect=null;
 const take=(root,selector)=>root?.querySelector(selector)??null;
 const rowInput=(rows,label)=>rows.find(row=>row.querySelector('.param-label')?.textContent?.trim()===label)?.querySelector('input[type=range]')??null;
 function adoptVoice(c){
  const soundSelect=take(c,'select[aria-label$="sequence sound"]');
  if(soundSelect)sound.slot.replaceChildren(mountReadout(soundSelect,{label:'',name:'SID '+sid+' sound',doc,win}).element);
  offsetSelect=take(c,'select[aria-label$="pitch offset semitones"]')??(offsetSelect?.isConnected===false?null:offsetSelect);
  const waveGroup=take(c,'.drum-bus-waves');
  if(waveGroup){
   waveGroup.classList.add('ss-seg');
   for(const b of waveGroup.querySelectorAll('.drum-wave-btn')){
    b.classList.add('ss-dsid__wave','ss-seg__opt');
    // Steps (the last segment) opens the wave steps pop-up; it is lit while the steps are on.
    if(b.dataset.steps&&!b.dataset.ssOpen){
     b.dataset.ssOpen='1';
     b.classList.add('ss-dsid__steps');
     b.addEventListener('click',()=>onChip('steps',spec.bus,b));
    }
    if(!b.querySelector('svg')&&WAVE_ICONS[b.dataset.wave]){
     b.setAttribute('aria-label',b.textContent);
     b.title=b.textContent;
     b.replaceChildren(icon(doc,WAVE_ICONS[b.dataset.wave]));
    }
   }
   waves.replaceChildren(waveGroup);
  }
  const rows=[...(c?.querySelectorAll('.drum-bus-controls .param-row')??[])];
  templateSelect=take(c,'.drum-bus-pitch [data-pitch-template]')??(templateSelect?.isConnected===false?null:templateSelect);
  const found=VOICE_FADERS.map(label=>rowInput(rows,label));
  if(found.every(Boolean)){
   voice.faders.replaceChildren();
   VOICE_FADERS.forEach((label,i)=>{
    const fspec=DRUM_VOICE_FADERS[label];
    found[i].setAttribute('aria-label','SID '+sid+' '+fspec.name.toLowerCase());
    voice.faders.append(mountFader(found[i],{label:fspec.label,color:tint,format:fspec.format,doc}).element);
   });
  }
  adoptPulse(rows);
  if(hat){
   const buttons=take(c,'.drum-hat-edit');
   if(buttons){
    for(const node of [...buttons.childNodes])if(node.nodeType===3)node.remove();
    buttons.className='ss-dsid__tabs ss-tabs';
    for(const b of buttons.querySelectorAll('button')){
     b.classList.add('ss-dsid__tab','ss-tabs__tab');
     b.textContent=b.dataset.hat==='oh'?'Open hat':'Closed hat';
    }
    hatSlot.replaceChildren(buttons);
   }
   hatLane=hatSlot.querySelector('[aria-pressed="true"]')?.dataset.hat==='oh'?'oh':'ch';
  }
 }
 // Pulse width, PWM depth and rate: v1 has these rows only while the lane's wave includes
 // pulse. Without them the group shows idle sliders that can't be used.
 function adoptPulse(rows){
  const inputs=PULSE_FADERS.map(label=>rowInput(rows,label));
  const live=inputs.every(Boolean);
  const hasPulse=Boolean(waves.querySelector('.drum-wave-btn[data-wave="square"][aria-pressed="true"]'));
  // Pulse on but no rows left in the card: they are already here (adopt without a rebuild).
  if(!live&&hasPulse&&!pulse.element.classList.contains('is-idle')&&pulse.faders.childElementCount)return;
  pulse.faders.replaceChildren();
  PULSE_FADERS.forEach((label,i)=>{
   const fspec=DRUM_VOICE_FADERS[label];
   let input=inputs[i];
   if(!live){
    const [min,max,value]=PULSE_IDLE[label];
    input=doc.createElement('input');
    input.type='range';input.min=String(min);input.max=String(max);input.step='any';input.value=String(value);
    input.disabled=true;
   }
   input.setAttribute('aria-label','SID '+sid+' '+fspec.name.toLowerCase());
   pulse.faders.append(mountFader(input,{label:fspec.label,color:tint,format:live?fspec.format:()=>'—',doc}).element);
  });
  pulse.element.classList.toggle('is-idle',!live);
  if(live)pulse.element.removeAttribute('inert');else pulse.element.setAttribute('inert','');
 }
 function adoptChip(c){
  const engine=take(c,'.sid-engine-card');
  if(!engine)return;
  const modelSelect=take(engine,'select[data-prop="model"]');
  if(modelSelect)model.slot.replaceChildren(mountReadout(modelSelect,{label:'',name:'SID '+sid+' model',display:option=>option.textContent.replace(/^MOS\s*/,''),doc,win}).element);
  const boostSelect=take(engine,'select[data-prop="outputBoostDb"]');
  // Boost and the filter type are centred pickers under their sliders (design system v8).
  const centred=readout=>{readout.element.classList.add('ss-readout--c');return readout.element};
  if(boostSelect)boost.replaceChildren(centred(mountReadout(boostSelect,{label:'',name:'SID '+sid+' output boost',doc,win})));
  const modeSelect=take(engine,'select[data-filter="mode"]');
  if(modeSelect)mode.replaceChildren(centred(mountReadout(modeSelect,{label:'',name:'SID '+sid+' bus filter type',
   display:option=>FILTER_LABELS[option.value]??option.textContent,doc,win})));
  const inputs=CHIP_FADERS.map(([key])=>take(engine,'input[data-filter="'+key+'"]'));
  if(inputs.every(Boolean)){
   filter.faders.replaceChildren();
   CHIP_FADERS.forEach(([,label,what,format,curve],i)=>{
    inputs[i].setAttribute('aria-label','SID '+sid+' '+what);
    filter.faders.append(mountFader(inputs[i],{label,color:tint,format,curve,doc}).element);
   });
  }
  const volume=take(engine,'input[data-filter="volume"]');
  if(volume){
   volume.setAttribute('aria-label','SID '+sid+' bus volume');
   vol.replaceChildren(mountFader(volume,{label:'Vol',color:tint,format:formatPercent,doc}).element);
  }
 }

 // ── Display: lane labels, Pitch and LFO texts (v1 writes some selects without events) ──
 const optionText=select=>select?.selectedOptions?.[0]?.textContent??select?.options?.[select.selectedIndex]?.textContent??'';
 function refresh(){
  const lane=hat?' · '+HAT_SHORT[hatLane]:'';
  sound.lab.textContent='Sound'+lane;
  voice.head.textContent='Voice'+(hat?' · '+(hatLane==='oh'?'Open hat':'Closed hat'):'');
  pulse.head.textContent='Pulse'+lane;
  const offset=optionText(offsetSelect)||'0';
  const shapeKey=templateSelect?.value??'off';
  const shape=SHAPE_SHORT[shapeKey]??optionText(templateSelect);
  pitchOpen.lcd.textContent=offset+' · '+shape;
  pitchOpen.button.setAttribute('aria-label','SID '+sid+' pitch, offset '+offset+', envelope '+shape+(hat?', '+(hatLane==='oh'?'open hat':'closed hat'):''));
  // The LFO chip shows the LFO's wave (#drumLfoOn{bus} carries it as data-wave).
  const on=doc.getElementById?.('drumLfoOn'+spec.bus);
  const wave=on?.dataset?.wave;
  const path=LFO_WAVE_ICONS[wave];
  if(lfoWave.dataset.wave!==(wave??'')){
   lfoWave.dataset.wave=wave??'';
   lfoWave.replaceChildren(path?icon(doc,path,'ss-dsid__lfoicon'):doc.createTextNode('—'));
  }
  lfoChip.setAttribute('aria-label','LFO settings, SID '+sid+' '+spec.name+(path?', '+LFO_WAVE_NAMES[wave].toLowerCase()+' wave':''));
 }

 return {
  element:column,spec,head,lfo,panHost,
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
  /** The offset select (the pitch sheet drives it with its Pitch fader). */
  get offsetSelect(){return offsetSelect},
  get hatLane(){return hatLane}
 };
}
