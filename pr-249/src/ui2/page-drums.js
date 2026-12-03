// UI v2 DRUMS page (U5, boards `Drums` and `DrumsHatClash`): Pattern over
// Lane levels and Drum SIDs, built from the existing #drumPanel controls
// (adopted: same nodes, ids and listeners).
// - Pattern keeps v1's #drumGrid cells (tap, help gesture, playhead) and lane
//   M/S buttons, restyled; drum-panel-ui.js fires `drum-grid-rendered` when it
//   rebuilds the grid and the page re-adopts the lane level ranges.
// - Silent open hat steps are display only, from the playback rule
//   (drums-logic.js silentOpenHatSteps).
// - Drum SID M/S drive the lane M/S buttons (SID 6 = both hats). Pan adopts the
//   SID card's range (re-adopted on `drum-sids-rendered`). LFO mirrors the
//   drum LFO On switch (SID 4 only until per-SID drum LFOs exist).
// - Edit sound… opens the v1 drum bus editor in a sheet until U6 replaces it.
// Everything stays inside #drumPanel.
import {openHelp} from '../ui-help-dialog.js?v=0.48.0+20261203T164432136Z';
import {setControlChecked} from '../ui-control.js?v=0.48.0+20261203T164432136Z';
import {onChipLevels} from '../sid-engine-panels-ui.js?v=0.48.0+20261203T164432136Z';
import {chipPanStereoPeaks,meterDisplayFraction} from '../sid-meter-display.js?v=0.48.0+20261203T164432136Z';
import {DRUM_LANE_IDS} from '../drum-step-sequencer.js?v=0.48.0+20261203T164432136Z';
import {mountFader} from './fader.js?v=0.48.0+20261203T164432136Z';
import {mountReadout} from './readout.js?v=0.48.0+20261203T164432136Z';
import {mountLedToggle,createLedIndicator} from './led-toggle.js?v=0.48.0+20261203T164432136Z';
import {createModule,tintBackground} from './module.js?v=0.48.0+20261203T164432136Z';
import {createMeter} from './meter.js?v=0.48.0+20261203T164432136Z';
import {formatPan} from './synth-logic.js?v=0.48.0+20261203T164432136Z';
import {DRUM_SIDS,LANE_NAMES,LANE_SHORT,LANE_TINT,normalizeMix,laneAudible,sidFlag,sidToggleLanes,
 silentOpenHatSteps,cellLabel,tempoNote} from './drums-logic.js?v=0.48.0+20261203T164432136Z';

const LFO_LATER='needs per-SID drum LFOs (coming later)';

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}
function retire(node){
 if(!node)return;
 node.classList.add('ss-retired');
 node.setAttribute('aria-hidden','true');
}
function button(doc,className,text,label){
 const b=el(doc,'button',className,text);
 b.type='button';
 if(label)b.setAttribute('aria-label',label);
 return b;
}

export function mountDrumsPage(doc=globalThis.document,{win=globalThis.window,onHelp=openHelp}={}){
 const $=id=>doc.getElementById(id);
 const panel=$('drumPanel'),grid=$('drumGrid');
 if(!panel||!grid||panel.querySelector('.ss-drums'))return null;
 const later=fn=>(win?.requestAnimationFrame??(f=>setTimeout(f,16)))(fn);

 const page=el(doc,'div','ss-panel ss-drums');

 // ── Pattern: transport, hat key, groove, then the lanes × 16 steps ──────────
 const pattern=createModule({title:'Pattern',helpKey:'drum-seq',onHelp,doc});
 pattern.element.classList.add('ss-drums-pattern');
 const transport=el(doc,'div','ss-drums-transport');
 const adoptButton=(id,label)=>{
  const b=$(id);
  if(!b)return null;
  b.classList.add('ss-drums-btn');
  if(label)b.setAttribute('aria-label',label);
  return b;
 };
 const syncBox=$('drumSync');
 const sync=syncBox?mountLedToggle(syncBox,{label:'Sync',name:'Drum sync to master tempo',events:['input','change'],doc}):null;
 const rateSelect=$('drumRate');
 const rate=rateSelect?mountReadout(rateSelect,{label:'Rate',name:'Drum pattern rate',doc,win}):null;
 rate?.element.classList.add('ss-drums-rate');
 // Tempo: a note while Sync follows the master, the local BPM range when it doesn't.
 // Both sit in one fixed-width slot, so switching never moves the neighbours.
 const tempo=el(doc,'div','ss-drums-tempo');
 const note=el(doc,'span','ss-drums-tempo__note');
 const bpmBox=el(doc,'label','ss-drums-tempo__bpm');
 bpmBox.append(el(doc,'span','ss-drums-tempo__lab','BPM'));
 const bpm=$('drumBpm'),bpmValue=$('drumBpmValue');
 if(bpm)bpmBox.append(bpm);
 if(bpmValue)bpmBox.append(bpmValue);
 tempo.append(note,bpmBox);
 // "Silent: closed hat wins" key: shown only while the pattern has such a step.
 const key=el(doc,'span','ss-drums-hatkey');
 key.append(el(doc,'i','ss-drums-hatkey__swatch'),el(doc,'span','','Silent: closed hat wins'));
 const status=$('drumStatus');
 status?.classList.add('ss-drums-status');
 const spacer=el(doc,'span','ss-drums-spacer');
 const grooveFile=$('drumGrooveFile');
 transport.append(...[adoptButton('drumSeqRun','Preview drum pattern'),adoptButton('drumSeqStop','Stop drum pattern'),
  sync?.element,sync?.checkbox,rate?.element,tempo,key,status,spacer,
  adoptButton('drumGrooveImportBtn'),adoptButton('drumGrooveExport'),grooveFile].filter(Boolean));
 const scroller=$('drumGridScroller')??grid;
 pattern.body.append(transport,scroller);
 page.append(pattern.element);

 // ── Lane levels and Drum SIDs ──────────────────────────────────────────────
 const row=el(doc,'div','ss-drums-row');
 page.append(row);
 const levels=createModule({title:'Lane levels',helpKey:'drum-seq',onHelp,doc});
 levels.element.classList.add('ss-drums-levels');
 const levelSlots={},laneLeds={};
 for(const tint of ['kick','snare','hat']){
  const group=el(doc,'div','ss-drums-levelgroup');
  group.style.setProperty('background',tintBackground(tint,{lane:true}));
  for(const lane of DRUM_LANE_IDS.filter(id=>LANE_TINT[id]===tint)){
   const slot=el(doc,'div','ss-drums-level');
   slot.dataset.lane=lane;
   const host=el(doc,'div','ss-drums-level__fader');
   const led=createLedIndicator({label:LANE_NAMES[lane]+' lane',onText:'audible',offText:'muted',doc});
   slot.append(host,led.element);
   levelSlots[lane]=host;
   laneLeds[lane]=led;
   group.append(slot);
  }
  levels.body.append(group);
 }

 const sidsModule=createModule({title:'Drum SIDs',helpKey:'drum-voice-allocation',onHelp,doc});
 sidsModule.element.classList.add('ss-drums-sids');
 const sids=DRUM_SIDS.map(spec=>{
  const column=el(doc,'div','ss-drums-sid ss-drums-sid--'+spec.tint);
  column.style.setProperty('background',tintBackground(spec.tint));
  const title=button(doc,'ss-drums-sid__name','SID '+spec.sid+' · '+spec.name,'Edit SID '+spec.sid+' '+spec.name+' sound');
  title.setAttribute('aria-haspopup','dialog');
  const body=el(doc,'div','ss-drums-sid__body');
  const keys=el(doc,'div','ss-drums-sid__keys');
  const ms={};
  for(const [text,what,kind] of [['M','Mute','mute'],['S','Solo','solo']]){
   const b=button(doc,'ss-drums-ms ss-drums-ms--'+kind,text,what+' SID '+spec.sid+' '+spec.name);
   b.setAttribute('aria-pressed','false');
   b.addEventListener('click',()=>toggleSid(spec,kind));
   keys.append(b);
   ms[kind]=b;
  }
  const lfo=button(doc,'ss-led ss-drums-lfo','LFO');
  lfo.setAttribute('aria-pressed','false');
  if(spec.sid!==4){
   lfo.disabled=true;
   lfo.title='LFO on SID '+spec.sid+' '+LFO_LATER;
   lfo.setAttribute('aria-label','LFO, SID '+spec.sid+', not available yet: '+LFO_LATER);
  }else{
   lfo.setAttribute('aria-label','LFO, SID 4 Kick');
   lfo.addEventListener('click',toggleLfo);
  }
  keys.append(lfo);
  const pan=el(doc,'div','ss-drums-sid__pan');
  const meterBox=el(doc,'div','ss-drums-sid__meter');
  const meter=createMeter({cells:20,channels:2,label:'SID '+spec.sid+' level, left and right',doc});
  const lr=el(doc,'div','ss-drums-sid__lr');
  lr.setAttribute('aria-hidden','true');
  lr.append(el(doc,'span','','L'),el(doc,'span','','R'));
  meterBox.append(meter.element,lr);
  body.append(keys,pan,meterBox);
  const edit=button(doc,'ss-drums-btn ss-drums-edit','Edit sound…','Edit SID '+spec.sid+' '+spec.name+' sound');
  edit.setAttribute('aria-haspopup','dialog');
  for(const opener of [title,edit])opener.addEventListener('click',()=>editor.open(spec.bus,opener));
  column.append(title,body,edit);
  sidsModule.body.append(column);
  return {spec,column,ms,lfo,pan,meter,panInput:null,panFader:null};
 });
 row.append(levels.element,sidsModule.element);

 // ── Interim sound editor: the v1 drum bus editor (tabs, voice, SID card, LFO) in a sheet ──
 const editor=createEditorSheet({doc,host:page,body:panel.querySelector('.drum-edit-row'),$});

 // v1 containers whose controls moved (kept in the DOM, hidden).
 for(const node of [...panel.children])if(node!==page)retire(node);
 panel.prepend(page);

 // ── State reads (from the adopted v1 controls) ───────────────────────────────
 const msButton=(lane,kind)=>grid.querySelector('button[data-lane="'+lane+'"][data-kind="'+kind+'"]');
 function readMix(){
  const mix={mute:{},solo:{}};
  for(const lane of DRUM_LANE_IDS)for(const kind of ['mute','solo'])mix[kind][lane]=msButton(lane,kind)?.getAttribute('aria-pressed')==='true';
  return normalizeMix(mix);
 }
 function readGrid(){
  return DRUM_LANE_IDS.map(lane=>{
   const row=[];
   for(const cell of grid.querySelectorAll('.drum-cell[data-lane="'+lane+'"]'))row[Number(cell.dataset.step)]=cell.dataset.hit==='1';
   return row;
  });
 }
 function toggleSid(spec,kind){
  for(const lane of sidToggleLanes(readMix(),spec.lanes,kind))msButton(lane,kind)?.click();
  refresh();
 }
 const lfoOn=()=>$('drumLfoControls')?.querySelector('input[type=checkbox][aria-label="Drum LFO On"]')??null;
 function toggleLfo(){
  const box=lfoOn();
  if(!box)return;
  if(setControlChecked(box,!box.checked,{emitChange:false}))box.dispatchEvent(new Event('change',{bubbles:true}));
  refreshLfo();
 }

 // ── Refresh (display only) ───────────────────────────────────────────────────
 let refreshing=false;
 function refresh(){
  if(refreshing)return;
  refreshing=true;
  try{
   const mix=readMix();
   for(const lane of DRUM_LANE_IDS)laneLeds[lane].setLit(laneAudible(mix,lane));
   for(const sid of sids)for(const kind of ['mute','solo'])sid.ms[kind].setAttribute('aria-pressed',String(sidFlag(mix,sid.spec.lanes,kind)));
   const silent=new Set(silentOpenHatSteps(readGrid(),mix));
   for(const cell of grid.querySelectorAll('.drum-cell')){
    const lane=cell.dataset.lane,step=Number(cell.dataset.step);
    const silentHat=lane==='oh'&&silent.has(step);
    cell.classList.toggle('is-hat-silent',silentHat);
    const label=cellLabel(lane,step,{hit:cell.dataset.hit==='1',silentHat});
    if(cell.getAttribute('aria-label')!==label)cell.setAttribute('aria-label',label);
   }
   key.classList.toggle('is-shown',silent.size>0);
   key.setAttribute('aria-hidden',String(silent.size===0));
   refreshTransport();
   refreshLfo();
  }finally{
   observer?.takeRecords();
   refreshing=false;
  }
 }
 function refreshTransport(){
  sync?.refresh();
  rate?.refresh();
  const following=syncBox?syncBox.checked:true;
  note.textContent=tempoNote({sync:following,masterBpm:$('masterBpm')?.value??''});
  note.hidden=!following;
  bpmBox.hidden=following;
 }
 function refreshLfo(){
  const box=lfoOn();
  const lfo=sids[0].lfo;
  lfo.disabled=!box;
  lfo.setAttribute('aria-pressed',String(Boolean(box?.checked)));
 }

 // ── Adoption of rebuilt v1 controls ──────────────────────────────────────────
 function adoptGrid(){
  for(const head of grid.querySelectorAll('.drum-lane-head')){
   const rail=head.querySelector('.drum-lane-rail');
   const hat=head.classList.contains('drum-lane-head--hat-stack');
   if(rail){
    const lane=head.querySelector('[data-lane]')?.dataset.lane;
    rail.textContent=hat?'SID 6':lane==='sn'?'5':'4';
    rail.classList.add('ss-drums-tab');
   }
   head.style.setProperty('background',tintBackground(hat?'hat':head.querySelector('.drum-lane-rail--v2')?'snare':'kick',{lane:true}));
  }
  const inputs=[...grid.querySelectorAll('input.drum-lane-level')];
  inputs.forEach((input,index)=>{
   const lane=DRUM_LANE_IDS[index];
   const row=input.closest('.drum-lane-mixer-row');
   const label=row?.querySelector('.drum-lane-label');
   if(label)label.textContent=LANE_NAMES[lane];
   retire(row?.querySelector('.drum-lane-mixer'));
   const host=levelSlots[lane];
   if(!host)return;
   const fader=mountFader(input,{label:LANE_SHORT[lane],color:LANE_TINT[lane],format:v=>String(Math.round(v)),doc});
   host.replaceChildren(fader.element);
  });
  refresh();
 }
 function adoptPans(){
  for(const sid of sids){
   const input=panel.querySelector('.sid-engine-card[data-engine="'+sid.spec.chip+'"] input[data-prop="pan"]');
   if(!input||input===sid.panInput)continue;
   input.closest('.param-row')?.classList.add('ss-retired');
   const fader=mountFader(input,{label:'Pan',color:sid.spec.tint,format:formatPan,defaultValue:0,doc});
   sid.pan.replaceChildren(fader.element);
   sid.panInput=input;
  }
 }

 grid.addEventListener('drum-grid-rendered',adoptGrid);
 panel.addEventListener('drum-sids-rendered',adoptPans);
 $('drumLfoControls')?.addEventListener('drum-lfo-rendered',refreshLfo);
 $('drumLfoControls')?.addEventListener('change',refreshLfo);
 // Cell taps and M/S change attributes in place (v1 syncCell / syncMix): refresh on those.
 const Observer=win?.MutationObserver;
 const observer=Observer?new Observer(()=>refresh()):null;
 observer?.observe(grid,{subtree:true,attributes:true,attributeFilter:['data-hit','aria-pressed']});
 // Preset and groove loads write Sync, Rate and BPM without events: refresh now and next frame.
 const soon=()=>{refreshTransport();later(refreshTransport)};
 panel.addEventListener('change',soon);
 panel.addEventListener('click',soon);
 $('masterBpm')?.addEventListener('input',refreshTransport);
 $('masterBpm')?.addEventListener('change',refreshTransport);

 // Live level: L/R split of each drum SID's peak by its pan (as the v1 SID card meter).
 onChipLevels((levelsByChip,busLevels)=>{
  for(const sid of sids){
   const chipPeak=Number(levelsByChip?.[sid.spec.chip]);
   const busPeak=Number(busLevels?.[sid.spec.bus]);
   const peak=Number.isFinite(chipPeak)&&chipPeak>0?chipPeak:Number.isFinite(busPeak)?busPeak:0;
   const {left,right}=chipPanStereoPeaks(peak,Number(sid.panInput?.value)||0);
   sid.meter.set(meterDisplayFraction(left),meterDisplayFraction(right));
  }
 });

 adoptPans();
 adoptGrid();
 return {element:page,editor,refresh,sids};
}

/** Sheet over the DRUMS page holding the v1 bus editor (replaced by the U6 modal). */
function createEditorSheet({doc,host,body,$}){
 const scrim=el(doc,'div','ss-pitchsheet__scrim');
 scrim.hidden=true;
 const sheet=el(doc,'section','ss-pitchsheet ss-drums-editor');
 sheet.setAttribute('role','dialog');
 sheet.setAttribute('aria-label','Drum sound');
 sheet.hidden=true;
 sheet.tabIndex=-1;
 const head=el(doc,'div','ss-module__head ss-pitchsheet__head');
 const close=button(doc,'ss-pitchsheet__close','','Close drum sound editor');
 close.textContent='✕';
 head.append(el(doc,'h2','ss-pitchsheet__title','Drum sound'),el(doc,'span','ss-pitchsheet__spacer'),close);
 const pane=el(doc,'div','ss-pitchsheet__body ss-drums-editor__body');
 if(body)pane.append(body);
 sheet.append(head,pane);
 host.append(scrim,sheet);
 let opener=null;
 const api={
  open(bus,from){
   opener=from??null;
   $('drumBusTab'+bus)?.click();
   scrim.hidden=false;
   sheet.hidden=false;
   sheet.focus?.();
  },
  close(){
   if(sheet.hidden)return;
   sheet.hidden=true;
   scrim.hidden=true;
   opener?.focus?.();
   opener=null;
  },
  get isOpen(){return !sheet.hidden}
 };
 close.addEventListener('click',()=>api.close());
 scrim.addEventListener('click',()=>api.close());
 sheet.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();api.close()}});
 return api;
}
