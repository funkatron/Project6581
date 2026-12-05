// UI v2 drum pads (U7, board `Pads`): a Keys / Pads switch in the keyboard
// drawer. Pads mode shows four pads (Kick, Snare, Closed hat, Open hat) in
// place of the keyboard; a tap auditions the lane through the studio
// (`drum-audition` on #drumPanel → auditionDrumLane), on pointerdown for the
// lowest latency. A muted or soloed-out lane still plays from its pad and says
// so. Pads have no octave or play target: those keep their space but hide.
// The keyboard-hidden monitor view wins over Pads.
import {DRUM_LANE_IDS} from '../drum-step-sequencer.js?v=0.63.10+20261205T190755142Z';
import {LANE_NAMES,LANE_TINT,normalizeMix,laneAudible} from './drums-logic.js?v=0.63.10+20261205T190755142Z';

export const PADS_KEY='project6581.ui2-pads';
export const PAD_SID={kick:4,sn:5,ch:6,oh:6};

/** Pad sub-label and spoken name for a lane, given the pattern mute/solo state. */
export function padText(lane,mix){
 const m=normalizeMix(mix);
 const state=laneAudible(m,lane)?'':m.mute[lane]?'muted in pattern':'soloed out in pattern';
 const sub='SID '+PAD_SID[lane]+(state?' · '+state:'');
 return {sub,label:LANE_NAMES[lane]+' pad, SID '+PAD_SID[lane]+(state?', '+state+', still plays':'')};
}

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}

export function mountDrumPads({doc=globalThis.document,win=globalThis.window,storage=globalThis.localStorage}={}){
 const $=id=>doc.getElementById(id);
 const drawer=$('keyboardPanel'),keyboard=$('keyboard');
 const head=drawer?.querySelector('.ss-shell-drawer-head');
 if(!drawer||!keyboard||!head||drawer.querySelector('.ss-pads'))return null;

 // Keys / Pads switch, centred in the drawer bar.
 const sw=el(doc,'div','ss-kp');
 sw.setAttribute('role','radiogroup');
 sw.setAttribute('aria-label','Keyboard or drum pads');
 const modes=[['keys','Keys'],['pads','Pads']].map(([value,text])=>{
  const b=el(doc,'button','ss-kp__btn ss-kp__btn--'+value,text);
  b.type='button';
  b.setAttribute('role','radio');
  b.dataset.mode=value;
  b.addEventListener('click',()=>setMode(value));
  b.addEventListener('keydown',event=>{
   if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
   event.preventDefault();
   const next=value==='keys'?'pads':'keys';
   setMode(next);
   sw.querySelector('[data-mode="'+next+'"]')?.focus?.();
  });
  sw.append(b);
  return b;
 });
 head.append(sw);

 // Pads, in the keyboard's place.
 const pads=el(doc,'div','ss-pads');
 pads.setAttribute('role','group');
 pads.setAttribute('aria-label','Drum pads');
 pads.hidden=true;
 const panel=()=>$('drumPanel');
 const items=DRUM_LANE_IDS.map(lane=>{
  const pad=el(doc,'button','ss-pad ss-pad--'+LANE_TINT[lane]);
  pad.type='button';
  pad.dataset.lane=lane;
  const name=el(doc,'span','ss-pad__name',LANE_NAMES[lane]);
  const sub=el(doc,'span','ss-pad__sub');
  pad.append(name,sub);
  const hit=()=>panel()?.dispatchEvent(new CustomEvent('drum-audition',{detail:{lane}}));
  let releaseTimer=null;
  const release=()=>{clearTimeout(releaseTimer);releaseTimer=setTimeout(()=>pad.classList.remove('is-pressed'),90)};
  pad.addEventListener('pointerdown',event=>{
   if(event.button!==undefined&&event.button!==0)return;
   clearTimeout(releaseTimer);
   pad.classList.add('is-pressed');
   hit();
  });
  for(const type of ['pointerup','pointercancel','pointerleave'])pad.addEventListener(type,release);
  // Keyboard and VoiceOver activation (a pointer tap already played on pointerdown).
  pad.addEventListener('click',event=>{if(event.detail===0){pad.classList.add('is-pressed');hit();release()}});
  pads.append(pad);
  return {lane,pad,sub};
 });
 keyboard.after(pads);

 const grid=()=>$('drumGrid');
 function readMix(){
  const mix={mute:{},solo:{}};
  for(const lane of DRUM_LANE_IDS)for(const kind of ['mute','solo'])
   mix[kind][lane]=grid()?.querySelector('button[data-lane="'+lane+'"][data-kind="'+kind+'"]')?.getAttribute('aria-pressed')==='true';
  return mix;
 }
 function renderPads(){
  const mix=readMix();
  for(const {lane,pad,sub} of items){
   const text=padText(lane,mix);
   sub.textContent=text.sub;
   pad.setAttribute('aria-label',text.label);
  }
 }

 let mode='keys';
 try{if(storage?.getItem(PADS_KEY)==='pads')mode='pads'}catch{/* private mode */}
 function render(){
  const collapsed=drawer.classList.contains('is-collapsed');
  const showPads=mode==='pads'&&!collapsed;
  drawer.classList.toggle('is-pads',showPads);
  pads.hidden=!showPads;
  for(const b of modes){
   const on=b.dataset.mode===mode;
   b.setAttribute('aria-checked',String(on));
   b.tabIndex=on?0:-1;
  }
  if(showPads)renderPads();
 }
 function setMode(next){
  if(next!=='keys'&&next!=='pads')return;
  mode=next;
  try{if(mode==='pads')storage?.setItem(PADS_KEY,'pads');else storage?.removeItem(PADS_KEY)}catch{/* private mode */}
  render();
 }

 const Observer=win?.MutationObserver;
 if(Observer){
  // Hide keyboard (monitor view) toggles is-collapsed on the drawer.
  new Observer(render).observe(drawer,{attributes:true,attributeFilter:['class']});
  // Lane M/S in the pattern: aria-pressed in place, or a rebuilt grid.
  const g=grid();
  if(g)new Observer(()=>{if(!pads.hidden)renderPads()}).observe(g,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-pressed']});
 }
 render();
 return {element:pads,switchElement:sw,setMode,get mode(){return mode},renderPads};
}
