// UI v2 DRUMS: the panel the column chips open (S4 of agents/drums-page-plan.md). One
// non-modal sheet over the DRUMS page, as the SYNTH pitch sheet: Esc, Close or a tap on the
// scrim closes it and focus returns to the chip. Three bodies, each adopting v1 nodes:
// - penv: the bus card's pitch envelope editor (`.drum-bus-pitch fieldset.pitch-envelope-editor`);
// - pulse: the bus card's Pulse width, PWM depth and PWM rate ranges (present only while the
//   lane's wave includes pulse);
// - lfo: `#drumLfoControls` (drum-lfo-panel-ui.js shows the selected bus: the v1 bus tab is
//   clicked first, as the drum sound editor did).
// v1 rebuilds the cards (`drum-sids-rendered`) and the LFO (`drum-lfo-rendered`): the open body
// is adopted again from the new nodes.
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {mountReadout} from './readout.js?v=__BUILD_ID__';
import {mountSwitch} from './switch.js?v=__BUILD_ID__';
import {mountLedToggle} from './led-toggle.js?v=__BUILD_ID__';
import {LFO_WAVE_ICONS,formatRate} from './synth-logic.js?v=__BUILD_ID__';
import {DRUM_SIDS,DRUM_VOICE_FADERS} from './drums-logic.js?v=__BUILD_ID__';

const SVG_NS='http://www.w3.org/2000/svg';
const PULSE_FADERS=['Pulse width','PWM depth','PWM rate (Hz)'];
const TITLES={penv:'Pitch envelope',pulse:'Pulse',lfo:'Drum LFO'};
const HELP={penv:'pitch-envelope',pulse:'drum-bus-kick',lfo:'drum-lfo'};
const PITCH_SELECTS=[['[data-pitch-template]','Shape','Pitch envelope shape'],['[data-pitch-interp]','Curve','Pitch envelope curve'],['[data-pitch-end]','End','After last point']];

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}
function closeIcon(doc){
 const make=tag=>doc.createElementNS?doc.createElementNS(SVG_NS,tag):doc.createElement(tag);
 const svg=make('svg');
 svg.setAttribute('viewBox','0 0 24 24');
 svg.setAttribute('aria-hidden','true');
 const path=make('path');
 path.setAttribute('d','M5 5 L19 19 M19 5 L5 19');
 svg.append(path);
 return svg;
}
function field(doc,label,className=''){
 const box=el(doc,'div','ss-dsheet__field'+(className?' '+className:''));
 if(label)box.append(el(doc,'span','ss-dsid__lab',label));
 const slot=el(doc,'div','ss-dsheet__slot');
 box.append(slot);
 return {element:box,slot};
}

/**
 * @param {object} options host (the DRUMS page element), $ (id lookup), onHelp, doc, win
 * @returns {{open(kind,bus,from), close(), element, readonly isOpen, readonly kind, readonly bus}}
 */
export function createDrumSheet({host,$=id=>globalThis.document.getElementById(id),onHelp,doc=globalThis.document,win=globalThis.window}={}){
 const scrim=el(doc,'div','ss-pitchsheet__scrim ss-dsheet__scrim');
 scrim.hidden=true;
 const sheet=el(doc,'section','ss-dsheet');
 sheet.setAttribute('role','dialog');
 sheet.hidden=true;
 sheet.tabIndex=-1;
 const head=el(doc,'div','ss-module__head ss-dsheet__head');
 const title=el(doc,'h2','ss-module__title ss-dsheet__title');
 const help=el(doc,'button','ss-module__help','?');
 help.type='button';
 const close=el(doc,'button','ss-pitchsheet__close ss-dsheet__close');
 close.type='button';
 close.append(closeIcon(doc));
 head.append(title,el(doc,'span','ss-dsheet__spacer'),help,close);
 const body=el(doc,'div','ss-dsheet__body');
 sheet.append(head,body);
 host.append(scrim,sheet);

 let kind=null,bus=0,opener=null;
 const card=()=>$('drumBusPanel'+bus);
 const spec=()=>DRUM_SIDS[bus];
 const laneText=()=>{
  if(bus!==2)return '';
  const lane=card()?.querySelector('.drum-hat-edit-btn[aria-pressed="true"]')?.dataset.hat??
   doc.querySelector('.ss-dsid[data-drum-bus="2"] .ss-pill__opt[aria-pressed="true"]')?.dataset.hat;
  return lane==='oh'?' · Open hat':' · Closed hat';
 };

 // ── Bodies ──
 function adoptPitch(){
  const editor=card()?.querySelector('.drum-bus-pitch .pitch-envelope-editor');
  if(!editor)return;
  for(const [selector,label,name] of PITCH_SELECTS){
   const select=editor.querySelector(selector);
   if(!select||select.closest('.ss-readout-wrap'))continue;
   // The readout carries the label: drop the v1 label text.
   for(const node of [...(select.parentNode?.childNodes??[])])if(node.nodeType===3)node.remove();
   const wrap=el(doc,'span','ss-readout-wrap');
   select.parentNode.insertBefore(wrap,select);
   wrap.append(select);
   const readout=mountReadout(select,{label,name,vertical:true,doc,win});
   readout.element.classList.add('ss-dsheet__penvro');
   // v1 writes these selects without events when the graph is edited.
   editor.addEventListener('pointerup',()=>readout.refresh());
   editor.addEventListener('change',()=>readout.refresh());
  }
  body.replaceChildren(editor);
 }
 function adoptPulse(){
  const rows=[...(card()?.querySelectorAll('.drum-bus-controls .param-row')??[])];
  const inputs=PULSE_FADERS.map(label=>rows.find(row=>row.querySelector('.param-label')?.textContent?.trim()===label)?.querySelector('input[type=range]'));
  if(!inputs.every(Boolean))return;
  const faders=el(doc,'div','ss-dsid__faders ss-dsheet__faders');
  PULSE_FADERS.forEach((label,i)=>{
   const fspec=DRUM_VOICE_FADERS[label];
   inputs[i].setAttribute('aria-label','SID '+spec().sid+' '+fspec.name.toLowerCase());
   faders.append(mountFader(inputs[i],{label:fspec.label,color:spec().tint,format:fspec.format,doc}).element);
  });
  body.replaceChildren(faders);
 }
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
 function adopt(){
  if(sheet.hidden)return;
  title.textContent=TITLES[kind]+' · SID '+spec().sid+' '+spec().name+(kind==='lfo'?'':laneText());
  sheet.setAttribute('aria-label',title.textContent);
  sheet.dataset.kind=kind;
  help.setAttribute('aria-label','Help: '+TITLES[kind].toLowerCase());
  close.setAttribute('aria-label','Close '+TITLES[kind].toLowerCase());
  if(kind==='penv')adoptPitch();
  else if(kind==='pulse')adoptPulse();
  else if(kind==='lfo')adoptLfo();
 }

 help.addEventListener('click',()=>onHelp?.(HELP[kind]??'drum-sids'));
 close.addEventListener('click',()=>api.close());
 scrim.addEventListener('click',()=>api.close());
 // Esc closes from anywhere while open: v1 rebuilds can drop focus to the page body.
 const onDocKey=event=>{
  if(event.key!=='Escape'||sheet.hidden)return;
  event.preventDefault();
  api.close();
 };
 const panel=$('drumPanel');
 panel?.addEventListener('drum-sids-rendered',()=>{if(kind!=='lfo')adopt()});
 $('drumLfoControls')?.addEventListener('drum-lfo-rendered',()=>{if(kind==='lfo')adopt()});

 const api={
  /** kind: penv | pulse | lfo; bus 0–2 (SID 4–6); from: the chip, focused again on close. */
  open(nextKind,nextBus,from=null){
   if(!TITLES[nextKind]||!Number.isInteger(nextBus)||nextBus<0||nextBus>2)return;
   kind=nextKind;bus=nextBus;opener=from;
   scrim.hidden=false;
   sheet.hidden=false;
   doc.addEventListener('keydown',onDocKey);
   // The drum LFO panel shows the selected bus: select it in v1 first (rebuilds and fires events).
   if(kind==='lfo')$('drumBusTab'+bus)?.click();
   adopt();
   // First control a user can reach: a skin button or a visible range (native selects are hidden).
   const first=[...body.querySelectorAll('button,input[type=range]')].find(node=>!node.closest('.ss-retired,[hidden]')&&!node.disabled);
   (first??close).focus?.();
  },
  close(){
   if(sheet.hidden)return;
   sheet.hidden=true;
   scrim.hidden=true;
   doc.removeEventListener('keydown',onDocKey);
   const back=opener;
   kind=null;opener=null;
   back?.focus?.();
  },
  element:sheet,
  get isOpen(){return !sheet.hidden},
  get kind(){return kind},
  get bus(){return bus}
 };
 return api;
}
