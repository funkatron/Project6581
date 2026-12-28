// UI v2 SYNTH page: the Main board's top row (U3a: Voices, Oscillators,
// Envelope generators) and second row (U3b: Filter, Mix; U3c: LFOs), built from the
// existing controls.
// Every control is adopted (moved, same node, id and listeners), never copied.
// The SID 1–3 cards are rebuilt by sid-engine-panels-ui.js on every preset
// load; it fires `sid-engines-rendered` and this page re-adopts from the new
// cards; lfo-panel-ui.js fires `lfo-panel-rendered` the same way for the LFOs
// (U3c). U3d moves each card's pitch envelope editor into the PitchEnv sheet
// (opened from the P.Env readout) and hides the emptied cards.
// Everything stays inside #voicePanel, so edits still mark the patch unsaved.
import {openHelp} from '../ui-help-dialog.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {mountSwitch} from './switch.js?v=__BUILD_ID__';
import {mountReadout} from './readout.js?v=__BUILD_ID__';
import {mountLedToggle} from './led-toggle.js?v=__BUILD_ID__';
import {createModule,createGroup,tintBackground} from './module.js?v=__BUILD_ID__';
import {createMeterLoop,litCells,cellColor,UNLIT_OPACITY} from './meter.js?v=__BUILD_ID__';
import {onChipLevels,onVoiceGates} from '../sid-engine-panels-ui.js?v=__BUILD_ID__';
import {synthSidMute} from '../synth-sid-mute.js?v=__BUILD_ID__';
import {chipPanStereoPeaks,meterDisplayFraction} from '../sid-meter-display.js?v=__BUILD_ID__';
import {WAVE_ICONS,ASSIGN_LABELS,DETUNE_DEFAULT,ENVELOPE_BOX,formatCents,synthFaderSpecs,
 envelopePoints,voiceSlots,voiceSlotsLabel,FILTER_LABELS,mixFaderSpecs,RESPONSE_BOX,SCOPE_BOX,
 filterResponsePoints,scopePoints,LFO_WAVE_ICONS,LFO_WAVE_NAMES,lfoEngineTint,lfoReadoutText,modulationBand,
 LFO_TARGET_LABELS_LONG} from './synth-logic.js?v=__BUILD_ID__';
import {createLfoPicker} from './lfo-picker.js?v=__BUILD_ID__';
import {createPitchSheet,pitchSummary} from './pitch-sheet.js?v=__BUILD_ID__';
import {createDrumSheet} from './drum-sheet.js?v=__BUILD_ID__';
import {pitchReadoutSummary} from '../pitch-vibrato.js?v=__BUILD_ID__';
import {mountMonitor} from './monitor.js?v=__BUILD_ID__';
import {LFO_TARGETS} from '../lfo-modulation.js?v=__BUILD_ID__';
import {setControlValue} from '../ui-control.js?v=__BUILD_ID__';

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

/** SYNTH's name in `#workspace[data-tab]`. */
const SYNTH_TAB='voice';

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

/** Readout-style picture box (Filter response, Mix scope) with its corner label. */
function displayBox(doc,{label,caption,box,grid=box.height}){
 const root=el(doc,'div','ss-synth-display');
 root.setAttribute('role','img');
 const art=svg(doc,'svg',{viewBox:'0 0 '+box.width+' '+box.height,'aria-hidden':'true'});
 for(const x of [33,66,99])art.append(svg(doc,'line',{x1:x,y1:0,x2:x,y2:grid,class:'ss-synth-display__grid'}));
 const line=svg(doc,'polyline',{class:'ss-synth-display__line',points:''});
 art.append(line);
 const tag=el(doc,'span','ss-synth-display__tag',caption);
 tag.setAttribute('aria-hidden','true');
 root.append(art,tag);
 root.setAttribute('aria-label',label);
 return {element:root,art,line};
}

/** Mix display: scope line plus a 16-cell L/R meter, repainted on the shared meter frame while `isShown()`. */
export function mixDisplay(doc,chip,loop,isShown){
 const view=displayBox(doc,{label:engineName(chip)+' output',caption:'SCOPE',box:SCOPE_BOX,grid:66});
 const rows=[0,1].map(row=>Array.from({length:SCOPE_BOX.cells},(_,i)=>{
  const step=(SCOPE_BOX.right-SCOPE_BOX.left)/SCOPE_BOX.cells;
  const cell=svg(doc,'rect',{x:(SCOPE_BOX.left+i*step).toFixed(1),y:SCOPE_BOX.meterTop+row*SCOPE_BOX.meterRow,
   width:(step-2).toFixed(1),height:SCOPE_BOX.meterCellH,fill:cellColor(i,SCOPE_BOX.cells),opacity:UNLIT_OPACITY});
  view.art.append(cell);
  return cell;
 }));
 const shown={lit:[0,0],amp:-1,shape:''};
 const target={lit:[0,0],amp:0,shape:'',wave:'triangle',pulse:50};
 const display={element:view.element,
  set({wave,pulse,level,left,right}){
   if(wave!==undefined)target.wave=wave;
   if(pulse!==undefined)target.pulse=pulse;
   if(level!==undefined)target.amp=Math.round(meterDisplayFraction(level)*20)/20;
   if(left!==undefined)target.lit=[litCells(meterDisplayFraction(left),SCOPE_BOX.cells),litCells(meterDisplayFraction(right),SCOPE_BOX.cells)];
   target.shape=target.wave+':'+target.pulse;
   if(isShown()&&(target.amp!==shown.amp||target.shape!==shown.shape||target.lit[0]!==shown.lit[0]||target.lit[1]!==shown.lit[1]))loop.request(display);
  },
  paint(){
   if(target.amp!==shown.amp||target.shape!==shown.shape){
    view.line.setAttribute('points',scopePoints({wave:target.wave,pulse:target.pulse,level:target.amp}));
    shown.amp=target.amp;shown.shape=target.shape;
   }
   rows.forEach((cells,row)=>{
    const next=target.lit[row];
    if(next===shown.lit[row])return;
    cells.forEach((cell,i)=>cell.setAttribute('opacity',i<next?'1':String(UNLIT_OPACITY)));
    shown.lit[row]=next;
   });
   view.element.setAttribute('aria-label',engineName(chip)+' output: level left '+shown.lit[0]+' of 16, right '+shown.lit[1]+' of 16');
  }};
 return display;
}

/**
 * Builds the rows and adopts the controls. Returns null when there is nothing to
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
 const detune=mountFader(detuneInput,{label:'Detune',color:'global',format:formatCents,defaultValue:DETUNE_DEFAULT,doc});
 const readouts=el(doc,'div','ss-synth-voices__ro');
 const voiceCount=mountReadout($('voiceCount'),{label:'Voices',name:'Voices, total SID oscillators',vertical:true,host:readouts,doc,win});
 const unison=mountReadout($('unisonCount'),{label:'Unison',name:'Unison, oscillators per note',vertical:true,host:readouts,doc,win});
 // Velocity amount (velocity plan V2): how much playing strength sets the SID volume.
 // A readout under Voices and Unison, so the VOICES module keeps its width.
 const velocity=$('velocityAmount')?mountReadout($('velocityAmount'),{label:'Velocity',name:'Velocity, how much playing strength sets the volume',vertical:true,host:readouts,doc,win}):null;
 // Assign column: the switch, with the Aftertouch button at the foot, level with Velocity.
 const assignCol=el(doc,'div','ss-synth-voices__assign');
 assignCol.append(assign.element);
 voicesRun.append(assignCol,detune.element,readouts);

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
 // Sounding voices glow; allocated but idle ones stay lit without the glow.
 const stopGates=onVoiceGates(masks=>{
  dots.forEach((row,chip)=>row.forEach((dot,voice)=>dot.classList.toggle('is-playing',Boolean(masks?.[chip]>>voice&1))));
 });
 const renderVoices=()=>{voiceCount.refresh();unison.refresh();velocity?.refresh();renderActive()};
 $('velocityAmount')?.addEventListener('change',()=>velocity?.refresh());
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

 // ── Filter and Mix (second row) ───────────────────────────────────────────
 const mixSpecs=mixFaderSpecs();
 const meterLoop=createMeterLoop({raf:win?.requestAnimationFrame?.bind(win)});
 // While another page is open the scopes only keep their latest level; opening SYNTH paints it.
 const workspace=$('workspace');
 const isShown=()=>!workspace||workspace.dataset.tab===SYNTH_TAB;
 const row2=el(doc,'div','ss-synth-row');
 page.append(row2);
 const filterModule=createModule({title:'Filter',helpKey:'filter',onHelp,doc});
 filterModule.element.classList.add('ss-synth-filter');
 const filterGroups=el(doc,'div','ss-groups');
 filterModule.body.append(filterGroups);
 const mixModule=createModule({title:'Mix',helpKey:'mix',onHelp,doc});
 mixModule.element.classList.add('ss-synth-mix');
 const mixGroups=el(doc,'div','ss-groups');
 mixModule.body.append(mixGroups);
 SYNTH_CHIPS.forEach(chip=>{
  const column=columns[chip];
  column.filter=sidGroup(doc,chip,{title:engineName(chip)});
  column.response=displayBox(doc,{label:engineName(chip)+' filter response',caption:'RESPONSE',box:RESPONSE_BOX});
  column.filter.element.append(column.response.element);
  filterGroups.append(column.filter.element);
  column.mix=sidGroup(doc,chip,{title:engineName(chip)});
  // Mute/solo (live state, not saved in presets): synth-sid-mute.js; solo is scoped to SID 1–3.
  const ms=el(doc,'div','ss-synth-ms');
  const msButtons={};
  for(const [text,what,kind] of [['M','Mute','mute'],['S','Solo','solo']]){
   const button=el(doc,'button','ss-synth-ms__btn ss-synth-ms__btn--'+kind,text);
   button.type='button';
   button.setAttribute('aria-label',what+' '+engineName(chip));
   button.setAttribute('aria-pressed','false');
   button.addEventListener('click',()=>kind==='mute'?synthSidMute.toggleMute(chip):synthSidMute.toggleSolo(chip));
   ms.append(button);
   msButtons[kind]=button;
  }
  column.msButtons=msButtons;
  column.ms=ms;
  column.scope=mixDisplay(doc,chip,meterLoop,isShown);
  column.mix.element.append(column.scope.element);
  mixGroups.append(column.mix.element);
 });
 // ── LFOs (U3c): one untinted column per LFO; header and band in the target SID's colour ──
 const lfoModule=createModule({title:'LFOs',helpKey:'lfos',onHelp,doc});
 lfoModule.element.classList.add('ss-synth-lfos');
 const lfoGroups=el(doc,'div','ss-groups ss-synth-grow');
 lfoModule.body.append(lfoGroups);
 row2.append(filterModule.element,mixModule.element,lfoModule.element);
 // Aftertouch routes (velocity plan V3): a button under Assign in VOICES opens them in a dialog. The v1 fieldset moves into the dialog unchanged.
 const atRoutes=$('aftertouchRoutes');
 if(atRoutes&&doc.createElement('dialog').showModal){
  const dialog=el(doc,'dialog','ss-at-dialog');
  dialog.setAttribute('aria-label','Aftertouch routes');
  const done=el(doc,'button','ss-at-dialog__done','Done');
  done.type='button';
  done.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
  dialog.append(atRoutes,done);
  doc.body.append(dialog);
  const open=el(doc,'button','ss-synth-voices__at','After\u00adtouch');
  open.type='button';
  open.setAttribute('aria-label','Aftertouch routes');
  open.setAttribute('aria-haspopup','dialog');
  open.addEventListener('click',()=>dialog.showModal());
  assignCol.append(open);
 }
 // ── Pitch envelope sheet (U3d) and the monitor view when the keyboard is hidden ──
 const pitchReadouts=[];
 const renderPitchReadouts=()=>pitchReadouts.forEach((r,chip)=>{
  const template=sheet.templateSelect(chip)?.value??'off';
  const text=pitchReadoutSummary(template,sheet.vibratoValues(chip));
  r.lcd.textContent=text;
  r.button.setAttribute('aria-label',engineName(chip)+' pitch: '+(text==='Off'?'off':text+', envelope '+pitchSummary(template,sheet.points(chip)))+'. Opens the pitch designer');
 });
 const sheet=createPitchSheet({doc,host:page,onHelp,onChange:()=>renderPitchReadouts()});
 // Wave steps: the Step segment opens the DRUMS steps pop-up (drum-sheet.js) beside its SID's
 // oscillator group, on that SID's tint (board "Wave steps on SYNTH", A).
 const stepsSheet=createDrumSheet({host:page,$,onHelp,doc,win,
  sids:SYNTH_CHIPS.map(chip=>({sid:chip+1,name:'',tint:engineTint(chip)})),
  findSteps:chip=>stepsSets[chip],column:'.ss-synth-group',
  rerender:false,help:{steps:'synth-wave-steps'}});
 const stepsSets=[];
 SYNTH_CHIPS.forEach(chip=>{
  const button=el(doc,'button','ss-readout ss-synth-penv');
  button.type='button';
  button.setAttribute('aria-haspopup','dialog');
  const lab=el(doc,'span','ss-readout__lab','Pitch');
  lab.setAttribute('aria-hidden','true');
  const lcd=el(doc,'span','ss-readout__lcd','Off');
  button.append(lab,lcd);
  button.addEventListener('click',()=>sheet.open(chip,button));
  pitchReadouts[chip]={button,lcd};
 });
 const monitor=mountMonitor({doc,drawer:$('keyboardPanel'),keyboard:$('keyboard'),loop:meterLoop,win});
 const renderMuteSolo=({mute,solo,silenced})=>{
  SYNTH_CHIPS.forEach(chip=>{
   const {msButtons,mix}=columns[chip];
   msButtons.mute.setAttribute('aria-pressed',String(mute[chip]));
   msButtons.solo.setAttribute('aria-pressed',String(solo[chip]));
   mix.element.classList.toggle('is-silenced',silenced[chip]);
  });
 };
 const stopMuteSolo=synthSidMute.subscribe(renderMuteSolo);
 renderMuteSolo(synthSidMute.get());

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
   sw.element.classList.add('ss-synth-wave');
   column.osc.run.append(sw.element);
   // One joined vertical group, as on the drum SIDs: the four waves, then Step (lit while the
   // wave steps are on; opens their pop-up). The radios keep their own radiogroup.
   const steps=card.querySelector('fieldset.drum-steps');
   stepsSets[chip]=steps??null;
   const seg=el(doc,'div','ss-seg ss-seg--v ss-synth-waveseg');
   const radios=sw.element.querySelector('.ss-switch__opts');
   for(const b of sw.buttons)b.classList.add('ss-seg__opt');
   radios.before(seg);
   seg.append(radios);
   if(steps){
    const on=steps.querySelector('[data-steps-prop="enabled"]');
    const step=el(doc,'button','ss-seg__opt ss-synth-step','Step');
    step.type='button';
    step.dataset.steps='1';
    step.setAttribute('aria-haspopup','dialog');
    step.setAttribute('aria-label',name+' wave steps');
    const lit=()=>step.dataset.on=String(on?.getAttribute('aria-pressed')==='true');
    steps.addEventListener('drum-steps-change',lit);
    lit();
    step.addEventListener('click',()=>stepsSheet.open('steps',chip,step));
    seg.append(step);
   }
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
  column.ro.append(pitchReadouts[chip].button);
  sheet.adopt(chip,card.querySelector('fieldset.pitch-envelope-editor'));
  sheet.adoptVibrato(chip,card.querySelector('fieldset.pitch-vibrato-editor'));

  // Filter: Type switch, Cutoff (log), Resonance; the response follows them.
  column.filter.run.replaceChildren();
  column.mix.run.replaceChildren();
  const findFilter=key=>card.querySelector('[data-filter="'+key+'"]');
  const mode=card.querySelector('select[data-filter="mode"]');
  if(mode){
   retire(mode.closest?.('label'));
   const sw=mountSwitch(mode,{label:'Type',name:name+' filter type',labels:FILTER_LABELS,doc});
   column.filter.run.append(sw.element);
  }
  const mixFaders={};
  const adoptMixFader=(spec,run)=>{
   const input=spec.prop?find(spec.prop):findFilter(spec.key);
   if(!input)return;
   retire(input.closest?.('.param-row'));
   const fader=mountFader(input,{label:spec.label,color,curve:spec.curve??'linear',format:spec.format,defaultValue:spec.defaultValue,doc});
   input.setAttribute('aria-label',name+' '+spec.name);
   run.append(fader.element);
   mixFaders[spec.prop??spec.key]=fader;
  };
  for(const spec of mixSpecs.filter)adoptMixFader(spec,column.filter.run);
  column.mix.run.append(column.ms);
  for(const spec of mixSpecs.mix)adoptMixFader(spec,column.mix.run);
  const renderResponse=()=>{
   const values={mode:mode?.value,cutoff:mixFaders.cutoff?.input.value,resonance:mixFaders.resonance?.input.value};
   column.response.line.setAttribute('points',filterResponsePoints(values));
   column.response.element.setAttribute('aria-label',name+' filter response: '+(mode?.selectedOptions?.[0]?.textContent??values.mode)
    +', cutoff '+mixSpecs.filter[0].format(values.cutoff)+', resonance '+mixSpecs.filter[1].format(values.resonance));
  };
  mode?.addEventListener('change',renderResponse);
  for(const key of ['cutoff','resonance']){
   mixFaders[key]?.input.addEventListener('input',renderResponse);
   mixFaders[key]?.input.addEventListener('change',renderResponse);
  }
  renderResponse();
  const syncScopeShape=()=>{
   const shape={wave:wave?.value,pulse:faders.pulse?.input.value};
   column.scope.set(shape);
   monitor?.columns[chip].set(shape);
  };
  wave?.addEventListener('change',syncScopeShape);
  faders.pulse?.input.addEventListener('input',syncScopeShape);
  faders.pulse?.input.addEventListener('change',syncScopeShape);
  syncScopeShape();

  // Left of the row: only the pitch envelope editor (U3d) and the card title stay visible.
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
  return {faders,mixFaders};
 }

 // Live level: scope height from the SID's peak, L/R split by its pan.
 const stopLevels=onChipLevels(levels=>{
  SYNTH_CHIPS.forEach(chip=>{
   const peak=Number(levels?.[chip])||0;
   const pan=Number(adopted?.[chip]?.mixFaders?.pan?.input.value)||0;
   const {left,right}=chipPanStereoPeaks(peak,pan);
   columns[chip].scope.set({level:peak,left,right});
   monitor?.columns[chip].set({level:peak});
  });
 });

 const Watcher=win?.MutationObserver??globalThis.MutationObserver;
 if(workspace&&Watcher)new Watcher(()=>{
  if(isShown())for(const column of columns)meterLoop.request(column.scope);
 }).observe(workspace,{attributes:true,attributeFilter:['data-tab']});

 const adoptAll=()=>{
  const adopted=SYNTH_CHIPS.map(adoptCard);
  renderVoices();
  renderPitchReadouts();
  // Every card control now lives in the SYNTH rows or the pitch sheet.
  retire(enginesHost);
  return adopted;
 };
 // ── LFO adoption: the v1 LFO panel rebuilds its fieldsets on preset load and Sync. ──
 const lfoHost=$('lfoControls');
 let lfoColumns=[];
 const lfoState=()=>lfoColumns.map(c=>({enabled:c.on?.checked,depth:Number(c.depth?.value)/100,
  target:c.target?.value,engines:c.engines?.value??'all'}));
 const currentWaves=()=>SYNTH_CHIPS.map(chip=>enginesHost.querySelector('.sid-engine-card[data-engine="'+chip+'"]')?.querySelector('[data-prop="wave"]')
  ??columns[chip].osc.run.querySelector('select[data-prop="wave"]'))
  .map(select=>select?.value);
 function adoptLfos(){
  for(const column of lfoColumns)column.picker?.close({restoreFocus:false});
  lfoGroups.replaceChildren();
  const sets=lfoHost?[...lfoHost.querySelectorAll('fieldset.lfo-controls')]:[];
  lfoColumns=sets.map((set,index)=>{
   const n='LFO '+(index+1);
   const q=label=>set.querySelector('[aria-label="'+n+' '+label+'"]');
   const c={on:q('On'),sync:q('Sync'),wave:q('Wave'),target:q('Target'),engines:q('Engines'),
    rateHz:q('Rate Hz'),rateDiv:q('Rate division'),depth:q('Depth')};
   const group=el(doc,'div','ss-group ss-synth-lfo');
   const head=el(doc,'div','ss-group__h',n);
   const run=el(doc,'div','ss-run');
   group.append(head,run);
   if(c.wave){
    for(const option of c.wave.options)option.textContent=LFO_WAVE_NAMES[option.value]??option.textContent;
    run.append(mountSwitch(c.wave,{label:'Wave',name:n+' wave',icons:LFO_WAVE_ICONS,inset:true,doc}).element);
   }
   const tint=()=>lfoEngineTint(c.engines?.value);
   if(c.rateHz){
    c.rateFader=mountFader(c.rateHz,{label:'Rate',color:'global',format:v=>Number(v).toFixed(2)+' Hz',defaultValue:1,doc});
    run.append(c.rateFader.element);
   }else if(c.rateDiv){
    // Synced rate is a select of divisions: a range proxy steps through its options.
    const proxy=doc.createElement('input');
    proxy.type='range';proxy.min='0';proxy.max=String(c.rateDiv.options.length-1);proxy.step='1';
    proxy.value=String(Math.max(0,c.rateDiv.selectedIndex));
    proxy.setAttribute('aria-label',n+' rate division');
    const labelAt=i=>c.rateDiv.options[Number(i)]?.textContent??'';
    const onProxy=()=>{const option=c.rateDiv.options[Number(proxy.value)];if(option&&option.value!==c.rateDiv.value)setControlValue(c.rateDiv,option.value)};
    proxy.addEventListener('input',onProxy);
    proxy.addEventListener('change',onProxy);
    run.append(proxy);
    c.rateFader=mountFader(proxy,{label:'Rate',color:'global',format:labelAt,doc});
    run.append(c.rateFader.element);
    c.rateDiv.classList.add('ss-native-hidden');
   }
   if(c.depth){
    c.depthFader=mountFader(c.depth,{label:'Depth',color:'global',format:v=>Math.round(Number(v))+'%',defaultValue:0,doc});
    run.append(c.depthFader.element);
   }
   const leds=el(doc,'div','ss-synth-lfo__leds');
   if(c.on)leds.append(mountLedToggle(c.on,{label:'On',name:n+' on',doc}).element,c.on);
   if(c.sync)leds.append(mountLedToggle(c.sync,{label:'Sync',name:n+' tempo sync',doc}).element,c.sync);
   group.append(leds);
   const to=el(doc,'div','ss-synth-lfo__to');
   const readout=el(doc,'button','ss-readout ss-synth-lfo__readout');
   readout.type='button';
   readout.setAttribute('aria-haspopup','dialog');
   readout.setAttribute('aria-expanded','false');
   const lcd=el(doc,'span','ss-readout__lcd');
   readout.append(lcd);
   to.append(readout);
   group.append(to);
   // The native selects stay with the column, hidden; the picker writes them.
   for(const select of [c.target,c.engines,c.rateDiv])if(select){select.classList.add('ss-native-hidden');select.setAttribute('aria-hidden','true');select.tabIndex=-1;group.append(select)}
   c.picker=c.target&&c.engines?createLfoPicker({index,targetSelect:c.target,enginesSelect:c.engines,anchor:readout,waves:currentWaves,doc,win}):null;
   readout.addEventListener('click',()=>c.picker?.isOpen?c.picker.close():c.picker?.open());
   const renderColumn=()=>{
    const t=tint();
    head.className='ss-group__h ss-group__h--'+(t==='global'?'glob':t);
    lcd.textContent=lfoReadoutText(c.target?.value,c.engines?.value);
    lcd.style.setProperty('--tint','var(--'+t+')');
    readout.setAttribute('aria-label',n+' target and engines: '+(LFO_TARGET_LABELS_LONG[c.target?.value]??c.target?.value)
     +', '+(c.engines?.value==='all'?'all SIDs':'SID '+c.engines?.value));
   };
   for(const control of [c.target,c.engines])control?.addEventListener('change',()=>{renderColumn();c.picker?.render();updateBands()});
   for(const control of [c.on,c.depth])for(const type of ['input','change'])control?.addEventListener(type,updateBands);
   renderColumn();
   lfoGroups.append(group);
   return c;
  });
  // Every LFO control now lives in the row; the v1 panel (kept in the DOM) is hidden.
  retire($('lfoPanel'));
  updateBands();
 }

 /** LFO bands on every modulated SYNTH fader, in the LFO's engine colour. */
 function updateBands(){
  const lfos=lfoState();
  const apply=(fader,target,chip)=>{
   if(!fader)return;
   const [min,max]=LFO_TARGETS[target]??[Number(fader.input.min),Number(fader.input.max)];
   const band=modulationBand({base:fader.input.value,min,max,target,chip,lfos});
   if(!band){fader.setBand(null,null);return}
   fader.element.style.setProperty('--mod-band','var(--'+band.tint+')');
   fader.setBand(band.lo,band.hi);
  };
  (adopted??[]).forEach((card,chip)=>{
   if(!card)return;
   for(const [target,fader] of Object.entries({...card.faders,...card.mixFaders}))apply(fader,target,chip);
  });
  apply(detune,'detune',null);
 }

 let adopted=adoptAll();
 const bindBandInputs=()=>{
  for(const card of adopted)if(card)for(const fader of Object.values({...card.faders,...card.mixFaders}))
   for(const type of ['input','change'])fader.input.addEventListener(type,updateBands);
 };
 bindBandInputs();
 for(const type of ['input','change'])detuneInput.addEventListener(type,updateBands);
 enginesHost.addEventListener('sid-engines-rendered',()=>{adopted=adoptAll();bindBandInputs();updateBands();stepsSheet.refresh()});
 lfoHost?.addEventListener('lfo-panel-rendered',adoptLfos);
 adoptLfos();

 return {element:page,assign,detune,voiceCount,unison,stopLevels,stopGates,stopMuteSolo,sheet,stepsSheet,monitor,get lfos(){return lfoColumns},
  get columns(){return adopted},
  /** Re-adopts from the current cards (the render event does this automatically). */
  readopt(){adopted=adoptAll();return adopted}};
}
