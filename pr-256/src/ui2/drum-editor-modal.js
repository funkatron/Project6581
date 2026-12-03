// UI v2 drum sound editor (U6, boards `DrumSound`, `DrumSoundSnare`,
// `DrumSoundHats`, `DrumSoundPulse`): a centered modal over the DRUMS page with
// SID 4 Kick / SID 5 Snare / SID 6 Cymbals tabs and Voice, Bus filter, Output,
// Pitch envelope and Drum LFO modules.
// It adopts the v1 drum bus editor controls (drum-slot-voice-ui.js: sound,
// pitch offset, Edit CH/OH, waveform buttons, ADSR, pulse, pitch envelope) and
// the drum SID card controls (sid-engine-panels-ui.js: model, filter, enabled,
// boost). v1 rebuilds those cards on tab, lane and structure changes and then
// fires `drum-sids-rendered`; the editor re-adopts. Pan is the DRUMS page's own
// Pan fader, lent to the editor while it is open (one control, one value).
// The drum LFO (#drumLfoControls) moves into the editor; `drum-lfo-rendered`.
// Modal: everything but Panic is inert while it is open; Esc and Done close it
// and return focus.
import {mountFader} from './fader.js?v=0.55.1+20261203T232229679Z';
import {mountReadout} from './readout.js?v=0.55.1+20261203T232229679Z';
import {mountSwitch} from './switch.js?v=0.55.1+20261203T232229679Z';
import {mountLedToggle} from './led-toggle.js?v=0.55.1+20261203T232229679Z';
import {createModule} from './module.js?v=0.55.1+20261203T232229679Z';
import {createMeter} from './meter.js?v=0.55.1+20261203T232229679Z';
import {WAVE_ICONS,FILTER_LABELS,LFO_WAVE_ICONS,formatHz,formatPercent,formatRate} from './synth-logic.js?v=0.55.1+20261203T232229679Z';
import {onChipLevels} from '../sid-engine-panels-ui.js?v=0.55.1+20261203T232229679Z';
import {chipPanStereoPeaks,meterDisplayFraction} from '../sid-meter-display.js?v=0.55.1+20261203T232229679Z';
import {DRUM_SIDS,DRUM_VOICE_FADERS,drumSidPeak,drumPlayLanes,inertSiblings} from './drums-logic.js?v=0.55.1+20261203T232229679Z';

const SVG_NS='http://www.w3.org/2000/svg';
const VOICE_HELP=['drum-bus-kick','drum-bus-sn','drum-bus-hat'];
const LFO_LATER='Per-SID drum LFOs are coming later: SID 4 only for now.';

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}
function button(doc,className,text,label){
 const b=el(doc,'button',className,text);
 b.type='button';
 if(label)b.setAttribute('aria-label',label);
 return b;
}
function icon(doc,d){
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
/** A labelled slot: small caps label over the control. */
function field(doc,label,className=''){
 const box=el(doc,'div','ss-dedit-field'+(className?' '+className:''));
 if(label)box.append(el(doc,'span','ss-dedit-field__lab',label));
 const slot=el(doc,'div','ss-dedit-field__slot');
 box.append(slot);
 return {element:box,slot};
}

export function createDrumEditor({doc=globalThis.document,win=globalThis.window,$=id=>doc.getElementById(id),
 onHelp,panel,panHost=()=>null,onClose=()=>{}}={}){
 const scrim=el(doc,'div','ss-dedit-scrim');
 scrim.hidden=true;
 const dialog=el(doc,'section','ss-dedit');
 dialog.setAttribute('role','dialog');
 dialog.setAttribute('aria-modal','true');
 dialog.setAttribute('aria-label','Drum sound');
 dialog.hidden=true;
 dialog.tabIndex=-1;

 // ── Head: SID tabs, Play, Done ──
 const head=el(doc,'div','ss-dedit-head');
 const tabs=el(doc,'div','ss-dedit-tabs');
 tabs.setAttribute('role','tablist');
 tabs.setAttribute('aria-label','Drum SID');
 const tabButtons=DRUM_SIDS.map(spec=>{
  const tab=button(doc,'ss-dedit-tab ss-dedit-tab--'+spec.tint,'SID '+spec.sid+' '+spec.name);
  tab.setAttribute('role','tab');
  tab.id='ui2DrumEditTab'+spec.bus;
  tab.addEventListener('click',()=>select(spec.bus));
  tab.addEventListener('keydown',event=>{
   const step=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
   if(!step)return;
   event.preventDefault();
   const next=(spec.bus+step+DRUM_SIDS.length)%DRUM_SIDS.length;
   select(next);
   tabButtons[next].focus?.();
  });
  tabs.append(tab);
  return tab;
 });
 const plays=el(doc,'div','ss-dedit-plays');
 const done=button(doc,'ss-dedit-btn ss-dedit-done','Done','Done, close drum sound editor');
 done.addEventListener('click',()=>api.close());
 head.append(tabs,el(doc,'span','ss-dedit-spacer'),plays,done);

 // ── Modules ──
 const voice=createModule({title:'Voice',helpKey:'drum-bus-kick',onHelp:key=>onHelp?.(VOICE_HELP[active]??key),doc});
 voice.element.classList.add('ss-dedit-voice');
 const hatSlot=field(doc,'Edit','ss-dedit-hat');
 const selects=el(doc,'div','ss-dedit-selects');
 const soundField=field(doc,'Sound');
 const offsetField=field(doc,'Pitch offset');
 const modelField=field(doc,'SID model');
 selects.append(soundField.element,offsetField.element,modelField.element);
 const waveField=field(doc,'Wave','ss-dedit-wave');
 const faders=el(doc,'div','ss-dedit-faders');
 voice.body.append(hatSlot.element,selects,waveField.element,faders);

 const filter=createModule({title:'Bus filter',helpKey:'drum-voice-allocation',onHelp,doc});
 filter.element.classList.add('ss-dedit-filter');
 const modeField=field(doc,'Type','ss-dedit-type');
 const filterFaders=el(doc,'div','ss-dedit-faders');
 filter.body.append(modeField.element,filterFaders);

 const output=createModule({title:'Output',helpKey:'drum-voice-allocation',onHelp,doc});
 output.element.classList.add('ss-dedit-output');
 const outLeft=el(doc,'div','ss-dedit-outleft');
 const outTop=el(doc,'div','ss-dedit-outtop');
 const onField=field(doc,'','ss-dedit-on');
 const boostField=field(doc,'Boost');
 outTop.append(onField.element,boostField.element);
 const level=field(doc,'Level','ss-dedit-level');
 const meter=createMeter({cells:32,channels:2,orientation:'horizontal',label:'Drum SID level, left and right',doc});
 const lr=el(doc,'div','ss-dedit-lr');
 lr.setAttribute('aria-hidden','true');
 lr.append(el(doc,'span','','L'),el(doc,'span','','R'));
 level.slot.append(lr,meter.element);
 outLeft.append(outTop,level.element);
 const panSlot=el(doc,'div','ss-dedit-pan');
 output.body.append(outLeft,panSlot);

 const pitch=createModule({title:'Pitch envelope',helpKey:'pitch-envelope',onHelp,doc});
 pitch.element.classList.add('ss-dedit-pitch');
 const pitchTitle=pitch.head.querySelector('.ss-module__title');

 const lfo=createModule({title:'Drum LFO',helpKey:'drum-lfo',onHelp,doc});
 lfo.element.classList.add('ss-dedit-lfo');
 const lfoNote=el(doc,'p','ss-dedit-lfonote',LFO_LATER);
 const lfoHost=$('drumLfoControls');
 if(lfoHost)lfo.body.append(lfoHost);
 lfo.body.append(lfoNote);

 const row1=el(doc,'div','ss-dedit-row');
 row1.append(voice.element,filter.element,output.element);
 const row2=el(doc,'div','ss-dedit-row ss-dedit-row--2');
 row2.append(pitch.element,lfo.element);
 dialog.append(head,row1,row2);
 doc.body.append(scrim,dialog);

 let active=0,opener=null,inerted=[],lentPan=null;

 // ── Adoption from the active v1 bus card and its SID card ──
 const card=()=>$('drumBusPanel'+active);
 function adoptVoice(){
  const c=card();
  if(!c)return;
  const bus=DRUM_SIDS[active];
  const hat=c.querySelector('.drum-hat-edit');
  if(hat){
   for(const node of [...hat.childNodes])if(node.nodeType===3)node.remove();
   hat.removeAttribute('class');
   hat.className='ss-dedit-hatbtns';
   for(const b of hat.querySelectorAll('button'))b.classList.add('ss-dedit-pill');
   hatSlot.slot.replaceChildren(hat);
  }
  hatSlot.element.hidden=bus.bus!==2;
  const sound=c.querySelector('select[aria-label$="sequence sound"]');
  if(sound)soundField.slot.replaceChildren(mountReadout(sound,{label:'',name:'SID '+bus.sid+' sound',doc,win}).element);
  const offset=c.querySelector('select[aria-label$="pitch offset semitones"]');
  if(offset)offsetField.slot.replaceChildren(mountReadout(offset,{label:'',name:'SID '+bus.sid+' pitch offset',doc,win}).element);
  offsetField.element.querySelector('.ss-dedit-field__lab').textContent=bus.bus===2?'Offset (CH + OH)':'Pitch offset';
  const waves=c.querySelector('.drum-bus-waves');
  if(waves){
   for(const b of waves.querySelectorAll('.drum-wave-btn')){
    b.classList.add('ss-dedit-wavebtn');
    if(!b.querySelector('svg')&&WAVE_ICONS[b.dataset.wave]){
     b.setAttribute('aria-label',b.textContent);
     b.title=b.textContent;
     b.replaceChildren(icon(doc,WAVE_ICONS[b.dataset.wave]));
    }
   }
   waveField.slot.replaceChildren(waves);
  }
  // Only rows that still hold their range (adopted ones were moved out of the card).
  const ranges=[...c.querySelectorAll('.drum-bus-controls .param-row input[type=range]')];
  if(ranges.length){
   faders.replaceChildren();
   for(const input of ranges){
    const spec=DRUM_VOICE_FADERS[input.closest('.param-row')?.querySelector('.param-label')?.textContent?.trim()];
    if(!spec)continue;
    input.setAttribute('aria-label',spec.name);
    faders.append(mountFader(input,{label:spec.label,color:bus.tint,format:spec.format,doc}).element);
   }
  }
  const editor=c.querySelector('.drum-bus-pitch .pitch-envelope-editor');
  if(editor){
   for(const [sel,label,name] of [['[data-pitch-template]','Shape','Pitch envelope shape'],['[data-pitch-interp]','Curve','Pitch envelope curve'],['[data-pitch-end]','End','After last point']]){
    const s=editor.querySelector(sel);
    if(s&&!s.closest('.ss-readout-wrap')){
     // The readout carries the label: drop the v1 label text.
     for(const node of [...(s.parentNode?.childNodes??[])])if(node.nodeType===3)node.remove();
     const wrap=el(doc,'span','ss-readout-wrap');
     s.parentNode.insertBefore(wrap,s);
     wrap.append(s);
     const r=mountReadout(s,{label,name,vertical:true,doc,win});
     r.element.classList.add('ss-dedit-penv-ro');
     // v1 writes these selects without events when the graph is edited.
     editor.addEventListener('pointerup',()=>r.refresh());
     editor.addEventListener('change',()=>r.refresh());
    }
   }
   pitch.body.replaceChildren(editor);
  }
  const lane=hatSlot.slot.querySelector('[aria-pressed="true"]')?.dataset.hat;
  pitchTitle.textContent='Pitch envelope'+(bus.bus===2?' · '+(lane==='oh'?'OH':'CH'):'');
 }
 // v1 rebuilds the card under a tapped wave or CH/OH button: give focus back to its twin.
 let focusKey=null;
 dialog.addEventListener('focusin',event=>{
  const t=event.target;
  focusKey=t.dataset?.wave?'[data-wave="'+t.dataset.wave+'"]':t.dataset?.hat?'[data-hat="'+t.dataset.hat+'"]':null;
 });
 function restoreFocus(){
  if(dialog.hidden||dialog.contains(doc.activeElement))return;
  const twin=focusKey?dialog.querySelector(focusKey):null;
  (twin??dialog).focus?.();
 }
 function adoptChip(){
  const c=card();
  const engine=c?.querySelector('.sid-engine-card');
  if(!engine)return;
  const bus=DRUM_SIDS[active];
  const model=engine.querySelector('select[data-prop="model"]');
  if(model)modelField.slot.replaceChildren(mountReadout(model,{label:'',name:'SID '+bus.sid+' model',doc,win}).element);
  const mode=engine.querySelector('select[data-filter="mode"]');
  if(mode)modeField.slot.replaceChildren(mountSwitch(mode,{label:'',labels:FILTER_LABELS,name:'SID '+bus.sid+' bus filter type',doc}).element);
  const specs=[['cutoff','Cut','bus filter cutoff',formatHz,'log'],['resonance','Res','bus filter resonance',formatPercent,'linear'],['volume','Vol','bus volume',formatPercent,'linear']];
  const inputs=specs.map(([key])=>engine.querySelector('input[data-filter="'+key+'"]'));
  if(inputs.every(Boolean)){
   filterFaders.replaceChildren();
   specs.forEach(([,label,name,format,curve],i)=>{
    inputs[i].setAttribute('aria-label','SID '+bus.sid+' '+name);
    filterFaders.append(mountFader(inputs[i],{label,color:bus.tint,format,curve,doc}).element);
   });
  }
  const enabled=engine.querySelector('input[data-prop="enabled"]');
  if(enabled)onField.slot.replaceChildren(mountLedToggle(enabled,{label:'On',name:'SID '+bus.sid+' output on',doc}).element);
  const boost=engine.querySelector('select[data-prop="outputBoostDb"]');
  if(boost)boostField.slot.replaceChildren(mountReadout(boost,{label:'',name:'SID '+bus.sid+' output boost',doc,win}).element);
 }
 function lendPan(){
  const host=panHost(active);
  if(!host)return;
  if(lentPan&&lentPan.host!==host)returnPan();
  if(host.firstChild){
   panSlot.replaceChildren(...host.childNodes);
   lentPan={host};
  }
 }
 function returnPan(){
  if(!lentPan)return;
  if(!lentPan.host.firstChild)lentPan.host.append(...panSlot.childNodes);
  panSlot.replaceChildren();
  lentPan=null;
 }

 // ── Drum LFO: skins over the v1 fieldset, rebuilt on Sync and preset load ──
 function skinLfo(){
  if(!lfoHost)return;
  const set=lfoHost.querySelector('fieldset');
  if(!set||set.classList.contains('ss-dedit-lfoset'))return;
  set.classList.add('ss-dedit-lfoset');
  set.querySelector('legend')?.classList.add('ss-native-hidden');
  const find=label=>set.querySelector('[aria-label^="Drum LFO '+label+'"]');
  const waveSel=find('Wave'),target=find('Target'),rate=find('Rate'),depth=find('Depth'),on=find('On'),sync=find('Sync');
  const top=el(doc,'div','ss-dedit-lforow');
  if(waveSel)top.append(mountSwitch(waveSel,{label:'Wave',name:'Drum LFO wave',icons:LFO_WAVE_ICONS,inset:true,doc}).element);
  if(rate?.type==='range')top.append(mountFader(rate,{label:'Rate',color:'kick',format:formatRate,doc}).element);
  if(depth)top.append(mountFader(depth,{label:'Depth',color:'kick',format:v=>Math.round(Number(v))+'%',doc}).element);
  const leds=el(doc,'div','ss-dedit-lfoleds');
  for(const [box,label] of [[on,'On'],[sync,'Sync']])if(box)leds.append(mountLedToggle(box,{label,name:'Drum LFO '+label,doc}).element);
  top.append(leds);
  const bottom=el(doc,'div','ss-dedit-lforow ss-dedit-lforow--2');
  if(rate&&rate.tagName==='SELECT')bottom.append(field(doc,'Rate').element);
  if(rate&&rate.tagName==='SELECT')bottom.lastChild.querySelector('.ss-dedit-field__slot').append(mountReadout(rate,{label:'',name:'Drum LFO rate division',doc,win}).element);
  if(target){
   const f=field(doc,'Target','ss-dedit-target');
   f.slot.append(mountReadout(target,{label:'',name:'Drum LFO target',doc,win}).element);
   bottom.append(f.element);
  }
  for(const node of [...set.children])if(node.tagName!=='LEGEND')node.classList.add('ss-retired');
  set.append(top,bottom);
 }
 lfoHost?.addEventListener('drum-lfo-rendered',skinLfo);
 skinLfo();

 function refreshTabs(){
  tabButtons.forEach((tab,bus)=>{
   tab.setAttribute('aria-selected',String(bus===active));
   tab.tabIndex=bus===active?0:-1;
  });
  dialog.dataset.bus=String(active);
  dialog.setAttribute('aria-label','Drum sound, SID '+DRUM_SIDS[active].sid+' '+DRUM_SIDS[active].name);
  // Drum LFO: SID 4 only until per-SID drum LFOs (E1).
  const live=active===0;
  lfo.setHatched(!live);
  if(lfoHost){
   if(live)lfoHost.removeAttribute('inert');else lfoHost.setAttribute('inert','');
   lfoHost.classList.toggle('is-disabled',!live);
  }
  lfoNote.hidden=live;
  plays.replaceChildren(...drumPlayLanes(active).map(([lane,text])=>{
   const b=button(doc,'ss-dedit-btn ss-dedit-play','▶ '+text,text+', SID '+DRUM_SIDS[active].sid);
   b.addEventListener('click',()=>panel?.dispatchEvent(new CustomEvent('drum-audition',{detail:{lane}})));
   return b;
  }));
 }
 function adoptAll(){
  if(dialog.hidden)return;
  adoptVoice();
  adoptChip();
  lendPan();
  restoreFocus();
 }
 function select(bus){
  if(!Number.isInteger(bus)||bus<0||bus>2)return;
  if(lentPan)returnPan();
  active=bus;
  refreshTabs();
  // v1 rebuilds the cards for the new bus and fires `drum-sids-rendered` (→ adoptAll).
  $('drumBusTab'+bus)?.click();
  adoptAll();
 }
 panel?.addEventListener('drum-sids-rendered',()=>adoptAll());

 // Live level on the Output meter: the active SID's peak, split by its pan.
 onChipLevels((levels,busLevels)=>{
  if(dialog.hidden)return;
  const spec=DRUM_SIDS[active];
  const pan=Number(panSlot.querySelector('input[type=range]')?.value)||0;
  const {left,right}=chipPanStereoPeaks(drumSidPeak(spec,levels,busLevels),pan);
  meter.set(meterDisplayFraction(left),meterDisplayFraction(right));
 });

 // Focus stays in the dialog (Panic stays reachable by touch).
 // Esc closes from anywhere while open (also after a tap on Panic, outside the dialog).
 const onDocKey=event=>{if(event.key==='Escape'&&!dialog.hidden){event.preventDefault();api.close()}};
 dialog.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();api.close();return}
  if(event.key!=='Tab')return;
  const items=[...dialog.querySelectorAll('button,select,input,[tabindex]')].filter(node=>
   !node.disabled&&node.tabIndex>=0&&!node.closest('[inert],.ss-retired,[hidden]')&&node.getClientRects?.().length);
  if(!items.length)return;
  const first=items[0],last=items[items.length-1];
  if(event.shiftKey&&doc.activeElement===first){event.preventDefault();last.focus()}
  else if(!event.shiftKey&&doc.activeElement===last){event.preventDefault();first.focus()}
 });

 const api={
  open(bus=0,from=null){
   opener=from??doc.activeElement;
   scrim.hidden=false;
   dialog.hidden=false;
   doc.documentElement.classList.add('ss-dedit-open');
   const panic=$('panic');
   inerted=inertSiblings(doc.body,panic??dialog).filter(node=>node!==dialog&&node!==scrim);
   for(const node of inerted){node.setAttribute('inert','');node.classList.add('ss-dedit-inert')}
   doc.addEventListener('keydown',onDocKey);
   select(bus);
   tabButtons[active].focus?.();
  },
  close(){
   if(dialog.hidden)return;
   returnPan();
   doc.removeEventListener('keydown',onDocKey);
   for(const node of inerted){node.removeAttribute('inert');node.classList.remove('ss-dedit-inert')}
   inerted=[];
   dialog.hidden=true;
   scrim.hidden=true;
   doc.documentElement.classList.remove('ss-dedit-open');
   opener?.focus?.();
   opener=null;
   onClose();
  },
  select,
  get isOpen(){return !dialog.hidden},
  get bus(){return active},
  element:dialog
 };
 refreshTabs();
 return api;
}
