// UI v2 DRUMS page (U5, boards `Drums` and `DrumsHatClash`): Pattern over
// Drum SIDs (lane levels in the Pattern lane heads), built from the existing #drumPanel controls
// (adopted: same nodes, ids and listeners).
// - Pattern keeps v1's #drumGrid cells (tap, help gesture, playhead) and lane
//   M/S buttons, restyled; drum-panel-ui.js fires `drum-grid-rendered` when it
//   rebuilds the grid and the page re-adopts the lane level ranges.
// - Silent open hat steps are display only, from the playback rule
//   (drums-logic.js silentOpenHatSteps).
// - Drum SID M/S drive the lane M/S buttons (SID 6 = both hats). Pan adopts the
//   SID card's range (re-adopted on `drum-sids-rendered`). LFO mirrors that
//   SID's drum LFO On switch (#drumLfoOn0–2, E1).
// - Drum SIDs: one column per SID with every main control (drum-sid-column.js, S3).
// Everything stays inside #drumPanel.
import {openHelp} from '../ui-help-dialog.js?v=__BUILD_ID__';
import {bindHelpGesture} from '../ui-help-gesture.js?v=__BUILD_ID__';
import {setControlChecked} from '../ui-control.js?v=__BUILD_ID__';
import {DRUM_LANE_IDS} from '../drum-step-sequencer.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {mountReadout} from './readout.js?v=__BUILD_ID__';
import {mountLedToggle,createLedIndicator} from './led-toggle.js?v=__BUILD_ID__';
import {createModule,tintBackground} from './module.js?v=__BUILD_ID__';
import {createDrumSidColumn} from './drum-sid-column.js?v=__BUILD_ID__';
import {createDrumSheet} from './drum-sheet.js?v=__BUILD_ID__';
import {createPitchSheet} from './pitch-sheet.js?v=__BUILD_ID__';
import {createDrumsTrimSheet} from './drums-trim-sheet.js?v=__BUILD_ID__';
import {formatPan} from './synth-logic.js?v=__BUILD_ID__';
import {DRUM_SIDS,LANE_NAMES,LANE_TINT,normalizeMix,laneAudible,
 silentOpenHatSteps,cellLabel,tempoNote} from './drums-logic.js?v=__BUILD_ID__';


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

export function mountDrumsPage(doc=globalThis.document,{win=globalThis.window,onHelp=openHelp,onChip=null}={}){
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
 // ▲ ▼ to step kits or grooves (sid-studio.js): one pill group, so the pair never wraps apart.
 const stepPair=(prevId,nextId,label)=>{
  const buttons=[adoptButton(prevId),adoptButton(nextId)].filter(Boolean);
  if(!buttons.length)return null;
  const pair=el(doc,'span','ss-drums-step');
  pair.setAttribute('role','group');
  pair.setAttribute('aria-label',label);
  for(const b of buttons)b.classList.add('ss-drums-btn--step');
  pair.append(...buttons);
  return pair;
 };
 const syncBox=$('drumSync');
 const sync=syncBox?mountLedToggle(syncBox,{label:'Sync',name:'Drum sync to master tempo',events:['input','change'],doc}):null;
 const rateSelect=$('drumRate');
 const rate=rateSelect?mountReadout(rateSelect,{label:'Rate',name:'Drum pattern rate',doc,win}):null;
 rate?.element.classList.add('ss-drums-rate');
 // Kit (drum kits plan K3): factory kits; an edited kit reads "<name> *" (sid-studio.js syncDrumKitPicker).
 const kitSelect=$('drumKit');
 const kit=kitSelect?mountReadout(kitSelect,{label:'Kit',name:'Drum kit',doc,win}):null;
 kit?.element.classList.add('ss-drums-kit');
 kitSelect?.addEventListener('drum-kit-state',()=>kit?.refresh());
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
 transport.append(...[adoptButton('drumSeqRun','Preview drum pattern'),adoptButton('drumSeqStop','Stop drum pattern'),
  sync?.element,sync?.checkbox,rate?.element,kit?.element,stepPair('drumKitPrev','drumKitNext','Step kits'),adoptButton('drumKitsOpen','Open the kit library'),
  stepPair('drumGroovePrev','drumGrooveNext','Step grooves'),adoptButton('drumGroovesOpen','Open the groove library'),tempo,key,status,spacer].filter(Boolean));
 const scroller=$('drumGridScroller')??grid;
 pattern.body.append(transport,scroller);
 page.append(pattern.element);

 // ── Drum SIDs (lane levels live in the Pattern lane heads) ─────────────────
 const row=el(doc,'div','ss-drums-row');
 page.append(row);
 // One LED per lane, kept across grid rebuilds (adoptGrid puts it back in the lane head).
 const laneLeds={};
 for(const lane of DRUM_LANE_IDS)laneLeds[lane]=createLedIndicator({label:LANE_NAMES[lane]+' lane',onText:'audible',offText:'muted',doc});

 const sidsModule=createModule({title:'Drum SIDs',helpKey:'drum-sids',onHelp,doc});
 sidsModule.element.classList.add('ss-drums-sids');
 // One column per drum SID, like the SYNTH page (drum-sid-column.js).
 let sheet=null,pitch=null;
 // Pitch opens the SYNTH page's pitch sheet (one instance here, SID 4–6 tabs, no vibrato group,
 // plus the lane's pitch offset slider); the LFO chip opens the drum panel (drum-sheet.js).
 const openChip=(kind,bus,from)=>kind==='penv'?pitch?.open(bus,from):sheet?.open(kind,bus,from);
 const sids=DRUM_SIDS.map(spec=>{
  const col=createDrumSidColumn({spec,onChip:(kind,bus,from)=>(onChip??openChip)(kind,bus,from),doc,win});
  col.element.style.setProperty('background',tintBackground(spec.tint));
  col.lfo.addEventListener('click',()=>toggleLfo(spec.bus));
  sidsModule.body.append(col.element);
  return {spec,col,lfo:col.lfo,pan:col.panHost,panInput:null};
 });
 row.append(sidsModule.element);

 // Controls and mount points the page does not show stay in the hidden #drumNatives holder.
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

 const lfoOn=bus=>$('drumLfoOn'+bus);
 function toggleLfo(bus){
  const box=lfoOn(bus);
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
  kit?.refresh();
  const following=syncBox?syncBox.checked:true;
  const master=$('masterBpm');
  note.textContent=tempoNote({sync:following,masterBpm:master?.dataset?.displayBpm||(master?.value??'')});
  note.hidden=!following;
  bpmBox.hidden=following;
 }
 function refreshLfo(){
  for(const sid of sids){
   const box=lfoOn(sid.spec.bus);
   sid.lfo.disabled=!box;
   sid.lfo.setAttribute('aria-pressed',String(Boolean(box?.checked)));
   sid.col.refresh();
  }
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
  // Lane level: a level bar holding the lane name (design system: Touch targets), the whole
  // name column at full lane height being the touch area; then the lane LED, then M and S.
  // The v1 label is hidden, and its long-press voice help moves to the bar.
  const inputs=[...grid.querySelectorAll('input.drum-lane-level')];
  inputs.forEach((input,index)=>{
   const lane=DRUM_LANE_IDS[index];
   const laneRow=input.closest('.drum-lane-mixer-row');
   if(!laneRow||laneRow.querySelector('.ss-drums-lanename'))return;
   const label=laneRow.querySelector('.drum-lane-label');
   const mixer=input.closest('.drum-lane-mixer');
   const name=el(doc,'div','ss-drums-lanename');
   laneRow.insertBefore(name,laneRow.firstChild);
   if(label){label.hidden=true;name.append(label)}
   name.append(input);
   const fader=mountFader(input,{orientation:'bar',label:LANE_NAMES[lane],color:LANE_TINT[lane],defaultValue:100,
    format:v=>String(Math.round(v)),doc});
   if(label?.dataset.helpId)bindHelpGesture(fader.slot,{helpId:label.dataset.helpId,label:LANE_NAMES[lane],$:id=>doc.getElementById(id)});
   retire(mixer);
   const ms=laneRow.querySelector('.drum-lane-ms');
   laneRow.insertBefore(laneLeds[lane].element,ms??null);
  });
  refresh();
 }
 function adoptPans(){
  for(const sid of sids)sid.col.adopt($('drumBusPanel'+sid.spec.bus));
  // Each bus card's pitch envelope editor (the edited lane's on SID 6) goes to the pitch sheet.
  for(const sid of sids){
   const editor=$('drumBusPanel'+sid.spec.bus)?.querySelector('.drum-bus-pitch .pitch-envelope-editor');
   if(editor)pitch?.adopt(sid.spec.bus,editor);
   if(sid.col.offsetSelect)pitch?.adoptOffset(sid.spec.bus,sid.col.offsetSelect);
  }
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
 $('masterBpm')?.addEventListener('tempo-display',refreshTransport);



 adoptPans();
 adoptGrid();
 // The LFO panel (S4), over the page like the SYNTH pitch sheet. Created after the page's
 // listeners: on `drum-sids-rendered` the columns adopt first, then the open panel.
 sheet=createDrumSheet({host:page,$,onHelp,doc,win});
 pitch=createPitchSheet({doc,host:page,onHelp,vibrato:false,idPrefix:'ui2DrumPitchTab',
  sids:DRUM_SIDS.map(spec=>({label:'SID '+spec.sid+' '+spec.name,tint:spec.tint})),
  onChange:()=>{for(const sid of sids)sid.col.refresh()}});
 for(const sid of sids){
  const editor=$('drumBusPanel'+sid.spec.bus)?.querySelector('.drum-bus-pitch .pitch-envelope-editor');
  if(editor)pitch.adopt(sid.spec.bus,editor);
  if(sid.col.offsetSelect)pitch.adoptOffset(sid.spec.bus,sid.col.offsetSelect);
 }
 // The Drums trim (board E): a button in the DRUM SIDS header and its pop-up, in step with the FX page.
 const trim=createDrumsTrimSheet({host:page,head:sidsModule.head,$,onHelp,doc,win});
 // Values edited in the panels show in the columns (pitch offset and shape, LFO wave).
 for(const type of ['input','change'])page.addEventListener(type,()=>{for(const sid of sids)sid.col.refresh()});
 return {element:page,refresh,sids,sheet,pitch,trim};
}
