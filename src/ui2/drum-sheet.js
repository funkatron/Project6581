// UI v2 DRUMS: the pop-up the LFO chip and the Steps segment open (S4 of agents/drums-page-plan.md). One
// non-modal pop-up over the DRUMS page: Esc, Close or a tap outside closes it and focus returns
// to the chip. It opens beside its SID's column, so that SID's own sliders stay in view
// (Edward, 2026-12-17). (Pitch opens the SYNTH pitch sheet itself, pitch-sheet.js, from
// page-drums.js; Pulse width and PWM are sliders in the column.) The body adopts v1 nodes:
// `#drumLfoControls` (drum-lfo-panel-ui.js shows the selected bus: the v1 bus tab is clicked
// first).
// v1 rebuilds the cards (`drum-sids-rendered`) and the LFO (`drum-lfo-rendered`): the open body
// is adopted again from the new nodes.
import {createPopup} from './popup.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {mountReadout} from './readout.js?v=__BUILD_ID__';
import {mountSwitch} from './switch.js?v=__BUILD_ID__';
import {mountLedToggle} from './led-toggle.js?v=__BUILD_ID__';
import {LFO_WAVE_ICONS,WAVE_ICONS,formatRate} from './synth-logic.js?v=__BUILD_ID__';
import {formatStepPitch} from '../drum-wave-steps-ui.js?v=__BUILD_ID__';
import {DRUM_SIDS} from './drums-logic.js?v=__BUILD_ID__';
import {ENGINE_TINTS} from './module.js?v=__BUILD_ID__';

const SVG_NS='http://www.w3.org/2000/svg';
const TITLES={lfo:'Drum LFO',steps:'Wave steps'};
const HELP={lfo:'drum-lfo',steps:'drum-wave-steps'};

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}
/**
 * Where the pop-up goes, in px from the host's left and bottom edges.
 * pulse: just above the chip. lfo: beside the SID's column (right of it when it fits, else left),
 * bottom edge level with the chip's. Kept inside the host.
 * @param {object} o kind, host/chip/column ({left,right,top,bottom}), width and height of the pop-up
 * @returns {{left:number,bottom:number,side:'left'|'right'|'bottom'}} side: the edge the arrow sits on
 */
export function placeDrumSheet({kind,host,chip,column=null,width=0,height=0,gap=6,edge=8}){
 const hostWidth=host.right-host.left,hostHeight=host.bottom-host.top;
 const fitLeft=left=>Math.max(edge,Math.min(left,hostWidth-width-edge));
 if((kind==='lfo'||kind==='steps')&&column){
  const right=column.right-host.left+gap,left=column.left-host.left-width-gap;
  const bottom=Math.max(edge,Math.min(host.bottom-chip.bottom,hostHeight-height-edge));
  const onRight=right+width+edge<=hostWidth||left<edge;
  return {left:Math.round(fitLeft(onRight?right:left)),bottom:Math.round(bottom),side:onRight?'left':'right'};
 }
 return {left:Math.round(fitLeft(chip.left-host.left)),bottom:Math.round(host.bottom-chip.top+gap),side:'bottom'};
}
function field(doc,label,className=''){
 const box=el(doc,'div','ss-dsheet__field'+(className?' '+className:''));
 if(label)box.append(el(doc,'span','ss-dsid__lab',label));
 const slot=el(doc,'div','ss-dsheet__slot');
 box.append(slot);
 return {element:box,slot};
}

/**
 * The SYNTH page reuses the steps pop-up for SID 1–3 (its Step segment): it passes its own sids,
 * findSteps, column and rerender (a v1 node and the event it fires after rebuilding).
 * @param {object} options host (the DRUMS page element), $ (id lookup), onHelp, doc, win;
 *   sids: [{sid,name,tint}] by index (DRUM_SIDS); findSteps(index): that SID's `.drum-steps`
 *   fieldset; column: the selector of the opener's column; rerender: {target,event}, or false
 *   (the page calls refresh()); help: help keys by kind
 * @returns {{open(kind,bus,from), close(), element, readonly isOpen, readonly kind, readonly bus}}
 */
export function createDrumSheet({host,$=id=>globalThis.document.getElementById(id),onHelp,doc=globalThis.document,win=globalThis.window,
 sids=DRUM_SIDS,findSteps=index=>$('drumBusPanel'+index)?.querySelector('.drum-steps'),column='.ss-dsid',
 rerender=null,help:helpKeys=HELP}={}){
 const help=el(doc,'button','ss-module__help','?');
 help.type='button';
 // The shared pop-up (popup.js) with this pop-up's own look and place. It stays in the page,
 // hidden, between openings, so the adopted v1 nodes stay in the document. Its arrow points at
 // the chip, as the SYNTH LFO picker's does.
 const popup=createPopup({classes:{root:'ss-dsheet ss-dsheet--pop',head:'ss-module__head ss-dsheet__head',title:'ss-module__title ss-dsheet__title',body:'ss-dsheet__body',
   arrow:'ss-picker__arrow ss-dsheet__arrow',scrim:'ss-pitchsheet__scrim ss-dsheet__scrim ss-dsheet__scrim--clear'},
  extras:[el(doc,'span','ss-dsheet__spacer'),help],arrow:true,mount:host,keep:true,outside:'scrim',place,
  // First control a user can reach: a skin button or a visible range (native selects are hidden).
  focus:()=>[...body.querySelectorAll('button,input[type=range]')].find(node=>!node.closest('.ss-retired,[hidden]')&&!node.disabled)??null,
  onOpen(){
   // The drum LFO panel shows the selected bus: select it in v1 first (rebuilds and fires events).
   if(kind==='lfo')$('drumBusTab'+bus)?.click();
   adopt();
  },
  onClose(){kind=null;opener=null},doc,win});
 const sheet=popup.element,title=popup.heading,close=popup.closeButton,body=popup.holder,arrow=popup.arrow;

 let kind=null,bus=0,opener=null;
 const stepSets=[];
 const spec=()=>sids[bus];

 // ── Bodies ──
 function adoptLfo(){
  const lfoHost=$('drumLfoControls');
  if(!lfoHost)return;
  const set=lfoHost.querySelector('fieldset');
  if(set&&!set.classList.contains('ss-dsheet-lfoset')){
   set.classList.add('ss-dsheet-lfoset');
   set.querySelector('legend')?.classList.add('ss-native-hidden');
   const find=label=>set.querySelector('[aria-label^="Drum LFO '+label+'"]');
   // The panel shows the selected SID's LFO; On is that SID's own switch (#drumLfoOn0–2).
   const waveSel=find('Wave'),target=find('Target'),rate=find('Rate'),depth=find('Depth'),on=$('drumLfoOn'+bus),sync=find('Sync');
   const top=el(doc,'div','ss-dsheet-lforow');
   if(waveSel)top.append(mountSwitch(waveSel,{label:'Wave',name:'Drum LFO wave',icons:LFO_WAVE_ICONS,inset:true,doc}).element);
   if(rate?.type==='range')top.append(mountFader(rate,{label:'Rate',color:spec().tint,format:formatRate,doc}).element);
   if(depth)top.append(mountFader(depth,{label:'Depth',color:spec().tint,format:v=>Math.round(Number(v))+'%',doc}).element);
   const leds=el(doc,'div','ss-dsheet-lfoleds');
   for(const [box,label] of [[on,'On'],[sync,'Sync']])if(box)leds.append(mountLedToggle(box,{label,name:'Drum LFO '+label,doc}).element);
   top.append(leds);
   const bottom=el(doc,'div','ss-dsheet-lforow ss-dsheet-lforow--2');
   if(rate&&rate.tagName==='SELECT'){
    const f=field(doc,'Rate');
    f.slot.append(mountReadout(rate,{label:'',name:'Drum LFO rate division',doc,win}).element);
    bottom.append(f.element);
   }
   if(target){
    const f=field(doc,'Target');
    f.slot.append(mountReadout(target,{label:'',name:'Drum LFO target',doc,win}).element);
    bottom.append(f.element);
   }
   for(const node of [...set.children])if(node.tagName!=='LEGEND')node.classList.add('ss-retired');
   set.append(top,bottom);
  }
  if(lfoHost.parentNode!==body)body.replaceChildren(lfoHost);
 }
 // Wave steps (drum-wave-steps-ui.js in the bus card): On and the Steps, Step and Then lists on
 // top; one column per step with its wave (a vertical segmented group), Pitch and PW sliders and
 // a Gate LED (board "Drum wave steps", A · Faders). Steps past the count are dimmed.
 function icon(d){
  const make=tag=>doc.createElementNS?doc.createElementNS(SVG_NS,tag):doc.createElement(tag);
  const svg=make('svg');
  svg.setAttribute('viewBox','0 0 24 12');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('class','ss-switch__icon');
  const path=make('path');
  path.setAttribute('d',d);
  svg.append(path);
  return svg;
 }
 function adoptSteps(){
  // Opening another SID's steps takes the body's fieldset out of the page: keep it, so that
  // SID's steps come back when its pop-up opens again (v1 does not rebuild the card for that).
  const set=findSteps(bus)??stepSets[bus];
  if(!set)return;
  stepSets[bus]=set;
  if(!set.classList.contains('ss-dsheet-steps')){
   set.classList.add('ss-dsheet-steps');
   set.querySelector('legend')?.classList.add('ss-native-hidden');
   const tint=spec().tint,name='SID '+spec().sid;
   // Top row on the step grid's columns, so its edges line up with the steps below: On over
   // the labels and step 1, Steps over 2–3, Step over 4–5, Then over 6–8.
   const top=set.querySelector('.drum-steps-top');
   top.classList.add('ss-dsheet-stepstop');
   const on=top.querySelector('[data-steps-prop="enabled"]');
   if(on){
    const f=field(doc,'Steps','ss-dsheet-stepsfield ss-dsheet-stepsfield--enabled');
    on.classList.add('ss-led','ss-dsheet-stepson');
    on.before(f.element);
    f.slot.append(on);
   }
   for(const [prop,label] of [['count','Count'],['stepMs','Step'],['then','Then']]){
    const select=top.querySelector('[data-steps-prop="'+prop+'"]');
    if(!select)continue;
    const f=field(doc,label,'ss-dsheet-stepsfield ss-dsheet-stepsfield--'+prop);
    select.before(f.element);
    f.slot.append(mountReadout(select,{label:'',name:name+' wave steps '+label.toLowerCase(),host:f.slot,doc,win}).element,select);
   }
   const list=set.querySelector('.drum-steps-list');
   list.classList.add('ss-dsheet-steplist');
   const labels=el(doc,'div','ss-dsheet-steplabels');
   labels.setAttribute('aria-hidden','true');
   for(const text of ['','Wave','Pitch','PW','Gate'])labels.append(el(doc,'span','ss-dsid__lab',text));
   list.prepend(labels);
   for(const row of list.querySelectorAll('.drum-step')){
    const num=el(doc,'span','ss-dsheet-stepnum',String(Number(row.dataset.step)+1));
    num.setAttribute('aria-hidden','true');
    row.prepend(num);
    const waves=row.querySelector('.drum-step-waves');
    waves.classList.add('ss-seg','ss-seg--v');
    for(const b of waves.querySelectorAll('button')){
     b.classList.add('ss-seg__opt');
     if(WAVE_ICONS[b.dataset.wave]){b.title=b.textContent;b.replaceChildren(icon(WAVE_ICONS[b.dataset.wave]))}
    }
    const pitch=row.querySelector('[data-step-prop="semitones"]'),pulse=row.querySelector('[data-step-prop="pulse"]');
    if(pitch)mountFader(pitch,{label:'',color:tint,format:formatStepPitch,defaultValue:0,doc});
    if(pulse)mountFader(pulse,{label:'',color:tint,format:v=>Math.round(Number(v))+'%',defaultValue:50,doc});
    row.querySelector('[data-step-prop="gate"]')?.classList.add('ss-led','ss-dsheet-stepgate');
   }
  }
  if(set.parentNode!==body)body.replaceChildren(set);
 }
 function adopt(){
  if(sheet.hidden)return;
  const full=TITLES[kind]+' · SID '+spec().sid+(spec().name?' '+spec().name:'');
  title.textContent=full;
  sheet.setAttribute('aria-label',full);
  sheet.dataset.kind=kind;
  // The controls sit on their SID's colour, as in its column (module.js tintBackground, over the panel).
  sheet.style.setProperty('--dsheet-tint','var('+ENGINE_TINTS[spec().tint]+')');
  help.setAttribute('aria-label','Help: '+TITLES[kind].toLowerCase());
  close.setAttribute('aria-label','Close '+TITLES[kind].toLowerCase());
  if(kind==='steps')adoptSteps();else adoptLfo();
  popup.place();
 }
 // After every adopt: the LFO pop-up changes size when Sync swaps the Rate fader for a list.
 function place(){
  if(!opener?.getBoundingClientRect||!host.getBoundingClientRect||!sheet.getBoundingClientRect)return;
  const size=sheet.getBoundingClientRect();
  const spot=placeDrumSheet({kind,host:host.getBoundingClientRect(),chip:opener.getBoundingClientRect(),
   column:opener.closest?.(column)?.getBoundingClientRect()??null,width:size.width,height:size.height});
  sheet.style.setProperty('left',spot.left+'px');
  sheet.style.setProperty('bottom',spot.bottom+'px');
  const hostBox=host.getBoundingClientRect(),chipBox=opener.getBoundingClientRect();
  arrow.dataset.side=spot.side;
  if(spot.side==='bottom'){
   arrow.style.removeProperty('top');
   arrow.style.setProperty('left',Math.max(12,Math.min(size.width-28,(chipBox.left+chipBox.right)/2-hostBox.left-spot.left-8))+'px');
  }else{
   const top=hostBox.bottom-spot.bottom-size.height;
   arrow.style.removeProperty('left');
   arrow.style.setProperty('top',Math.max(12,Math.min(size.height-28,(chipBox.top+chipBox.bottom)/2-top-8))+'px');
  }
 }

 help.addEventListener('click',()=>onHelp?.(helpKeys[kind]??'drum-sids'));
 // rerender false: the page calls refresh() itself once it has adopted the rebuilt nodes.
 const rebuilt=rerender===false?null:rerender??{target:$('drumPanel'),event:'drum-sids-rendered'};
 rebuilt?.target?.addEventListener(rebuilt.event,()=>{if(kind!=='lfo')adopt()});
 $('drumLfoControls')?.addEventListener('drum-lfo-rendered',()=>{if(kind==='lfo')adopt()});

 const api={
  /** kind: lfo or steps; bus: an index into sids (0–2: SID 4–6 on DRUMS); from: the chip, focused again on close. */
  open(nextKind,nextBus,from=null){
   if(!TITLES[nextKind]||!Number.isInteger(nextBus)||!sids[nextBus])return;
   if(popup.isOpen)popup.close({restoreFocus:false});
   kind=nextKind;bus=nextBus;opener=from;
   sheet.style.removeProperty('left');sheet.style.removeProperty('bottom');
   popup.open(from);
  },
  close(){popup.close()},
  /** Adopt the open body again (after a v1 rebuild). */
  refresh(){adopt()},
  element:sheet,
  get isOpen(){return popup.isOpen},
  get kind(){return kind},
  get bus(){return bus}
 };
 return api;
}
