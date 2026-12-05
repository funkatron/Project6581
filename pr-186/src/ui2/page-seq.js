// UI v2 SEQ page (U4, board `Seq`): Root Arp and Game Arp modules over a
// 16-step Steps module, built from the existing #playPanel controls (adopted:
// same nodes, ids and listeners). The step cells stay in #seqGrid, because
// performance-play.js highlights the playing step by index there; their pitch
// and length ranges get fader skins in place. performance-play.js fires
// `seq-steps-rendered` when it rebuilds the cells (pattern change, preset
// load, reset) and the page re-skins them. Everything stays inside #playPanel,
// so edits still mark the patch unsaved.
import {openHelp} from '../ui-help-dialog.js?v=0.63.10+20261205T190755142Z';
import {mountFader} from './fader.js?v=0.63.10+20261205T190755142Z';
import {mountReadout} from './readout.js?v=0.63.10+20261205T190755142Z';
import {mountLedToggle} from './led-toggle.js?v=0.63.10+20261205T190755142Z';
import {createModule} from './module.js?v=0.63.10+20261205T190755142Z';

/** Short field text for the arp readouts (the list keeps the full option text). */
export function seqReadoutText(id,option){
 const text=option?.textContent??'';
 if(id==='arpRoute'||id==='gameRoute')return {all:'All',layer:'Layer'}[option.value]??text;
 if(id==='gameArpStyle')return option.value==='custom'?'Custom':text;
 return text;
}
export function formatOffset(value){
 const n=Math.round(Number(value));
 if(!Number.isFinite(n))return '—';
 return n>0?'+'+n:String(n);
}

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

export function mountSeqPage(doc=globalThis.document,{win=globalThis.window,onHelp=openHelp}={}){
 const $=id=>doc.getElementById(id);
 const panel=$('playPanel'),grid=$('seqGrid');
 if(!panel||!grid||panel.querySelector('.ss-seq'))return null;

 const page=el(doc,'div','ss-panel ss-seq');
 const row=el(doc,'div','ss-seq-row');
 page.append(row);
 const readout=(id,label,name,width)=>{
  const select=$(id);
  if(!select)return null;
  const r=mountReadout(select,{label,name,display:option=>seqReadoutText(id,option),doc,win});
  r.element.classList.add('ss-seq-ro');
  r.element.style.setProperty('--ro-w','calc('+width+' * var(--u))');
  return r;
 };
 const led=(id,label,name)=>{
  const box=$(id);
  if(!box)return null;
  const l=mountLedToggle(box,{label,name,doc});
  return {element:l.element,box};
 };
 const button=(id,label)=>{
  const b=$(id);
  if(!b)return null;
  b.classList.add('ss-seq-btn');
  if(label)b.setAttribute('aria-label',label);
  return b;
 };

 // Root Arp: On, Order, Rate, Game trigger, Plays on.
 const root=createModule({title:'Root Arp',helpKey:'root-arp',onHelp,doc});
 root.element.classList.add('ss-seq-root');
 const rootRun=el(doc,'div','ss-seq-run');
 root.body.append(rootRun);
 const rootOn=led('arpOn','On','Root arp on');
 const readouts=[
  readout('arpPattern','Order','Root order',104),
  readout('arpRate','Rate','Root rate',64),
  readout('arpGameTrigger','Game trigger','Game trigger',136),
  readout('arpRoute','Plays on','Root Arp plays on',80)
 ];
 rootRun.append(...[rootOn?.element,rootOn?.box,...readouts.map(r=>r?.element)].filter(Boolean));

 // Game Arp: Preview, Stop, On, Sync, Pattern, Steps, Rate, Plays on.
 const game=createModule({title:'Game Arp',helpKey:'game-arp',onHelp,doc});
 game.element.classList.add('ss-seq-game');
 const gameRun=el(doc,'div','ss-seq-run');
 game.body.append(gameRun);
 const gameOn=led('gameArpOn','On','Game arp on');
 const sync=led('arpSync','Sync','Game arp sync');
 const gameReadouts=[
  readout('gameArpStyle','Pattern','Pattern',100),
  readout('seqLength','Steps','Steps',60),
  readout('gameRate','Rate','Game Arp rate',68),
  readout('gameRoute','Plays on','Game Arp plays on',80)
 ];
 gameRun.append(...[button('seqRun','Preview pattern'),button('seqStop','Stop Game Arp'),gameOn?.element,gameOn?.box,
  sync?.element,sync?.box,...gameReadouts.map(r=>r?.element)].filter(Boolean));
 row.append(root.element,game.element);

 // Steps: the existing #seqGrid, then Reset steps, Clear latch and the status line.
 const steps=createModule({title:'Steps',helpKey:'game-arp-steps',onHelp,doc});
 steps.element.classList.add('ss-seq-steps');
 const foot=el(doc,'div','ss-seq-foot');
 const status=$('seqStatus');
 foot.append(...[button('seqReset'),button('arpClear'),status].filter(Boolean));
 status?.classList.add('ss-seq-status');
 steps.body.append(grid,foot);
 page.append(steps.element);
 const arpStatus=$('arpStatus');
 if(arpStatus){arpStatus.classList.add('ss-native-hidden');page.append(arpStatus)}

 // v1 containers whose controls moved (kept in the DOM, hidden). Latch is on the drawer bar.
 for(const node of [...panel.children])if(node!==page)retire(node);
 panel.prepend(page);

 const allReadouts=[...readouts,...gameReadouts].filter(Boolean);
 const refreshReadouts=()=>allReadouts.forEach(r=>r.refresh());

 /** Fader skins on each step's pitch and length (cells and their order stay v1's). */
 function skinSteps(){
  for(const cell of grid.children){
   const index=Number(cell.dataset.step);
   const pitch=cell.querySelector('input.seq-note');
   const length=cell.querySelector('input.seq-duration');
   if(pitch&&!pitch.closest('.ss-fader')){
    cell.querySelector('.seq-note-value')?.classList.add('ss-retired');
    mountFader(pitch,{label:'Note',color:'global',format:formatOffset,defaultValue:0,doc});
   }
   const gate=cell.querySelector('.seq-gate');
   gate?.classList.add('ss-led','ss-seq-gate');
   if(length&&!length.closest('.ss-fader')){
    cell.querySelector('.seq-duration-value')?.classList.add('ss-retired');
    mountFader(length,{label:'Len',color:'global',format:v=>Math.round(Number(v))+'%',defaultValue:50,doc});
   }
   // Steps beyond the Steps length (v1 hides them) stay on screen, dimmed and inactive.
   const inactive=Boolean(cell.hidden);
   cell.classList.toggle('is-inactive',inactive);
   if(inactive)cell.setAttribute('inert','');else cell.removeAttribute('inert');
   cell.setAttribute('role','group');
   cell.setAttribute('aria-label','Step '+(index+1)+(inactive?', not in use':''));
  }
  refreshReadouts();
 }
 grid.addEventListener('seq-steps-rendered',skinSteps);
 // Editing a step sets Pattern to Custom without an event: refresh the readouts.
 for(const type of ['input','click'])grid.addEventListener(type,refreshReadouts);
 // Other controls also set Pattern or Steps silently (e.g. Steps 16 → Custom).
 // Some of those writes happen after the event, so refresh again on the next frame.
 const later=()=>{refreshReadouts();(win?.requestAnimationFrame??(fn=>setTimeout(fn,16)))(refreshReadouts)};
 panel.addEventListener('change',later);
 panel.addEventListener('click',later);
 skinSteps();
 return {element:page,readouts:allReadouts,skinSteps};
}
