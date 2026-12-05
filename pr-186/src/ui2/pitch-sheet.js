// UI v2 pitch envelope sheet (U3d, board `PitchEnv`): a sheet over the SYNTH
// page with SID 1–3 tabs. It adopts each SID card's v1 pitch envelope editor
// (`fieldset.pitch-envelope-editor`, built by pitch-envelope-editor.js) and
// skins its Shape, Interpolation and End selects as switches. The graph,
// breakpoint handles and inspector stay the v1 code. The sheet lives inside
// #voicePanel, so edits still count toward the unsaved `*`.
// Non-modal (plan A7): no focus trap; Close, Esc and a tap on the scrim close it.
import {mountSwitch} from './switch.js?v=0.63.10+20261205T190755142Z';

const SVG_NS='http://www.w3.org/2000/svg';
const TINTS=['sid1','sid2','sid3'];
export const PITCH_SHAPE_LABELS={off:'Off',kick:'Kick drop',tom:'Tom fall',laser:'Laser rise',snare:'Snare',custom:'Custom'};

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}

/** Summary for the sheet header and the P.Env readout, e.g. "Custom · 5 pts". */
export function pitchSummary(template,points){
 const label=PITCH_SHAPE_LABELS[template]??template??'Off';
 return template==='custom'&&points>0?label+' · '+points+' pts':label;
}

/** Short P.Env readout text: Off, Kick, Tom, Laser, Custom. */
export function pitchReadoutText(template){
 return {off:'Off',kick:'Kick',tom:'Tom',laser:'Laser',snare:'Snare',custom:'Custom'}[template]??'Off';
}

export function createPitchSheet({doc=globalThis.document,host,onHelp,onChange=()=>{}}={}){
 const scrim=el(doc,'div','ss-pitchsheet__scrim');
 scrim.hidden=true;
 const sheet=el(doc,'section','ss-pitchsheet');
 sheet.setAttribute('role','dialog');
 sheet.hidden=true;
 sheet.tabIndex=-1;
 const head=el(doc,'div','ss-module__head ss-pitchsheet__head');
 const title=el(doc,'h2','ss-pitchsheet__title','Pitch envelope');
 const tabs=el(doc,'div','ss-pitchsheet__tabs');
 tabs.setAttribute('role','tablist');
 tabs.setAttribute('aria-label','SID');
 const summary=el(doc,'span','ss-pitchsheet__summary');
 summary.setAttribute('aria-live','polite');
 const help=el(doc,'button','ss-module__help','?');
 help.type='button';
 help.setAttribute('aria-label','Help: pitch envelope');
 help.addEventListener('click',()=>onHelp?.('pitch-envelope'));
 const close=el(doc,'button','ss-pitchsheet__close');
 close.type='button';
 close.setAttribute('aria-label','Close pitch envelope editor');
 const x=doc.createElementNS?doc.createElementNS(SVG_NS,'svg'):doc.createElement('svg');
 x.setAttribute('viewBox','0 0 24 24');x.setAttribute('aria-hidden','true');
 const xp=doc.createElementNS?doc.createElementNS(SVG_NS,'path'):doc.createElement('path');
 xp.setAttribute('d','M5 5 L19 19 M19 5 L5 19');
 x.append(xp);close.append(x);
 head.append(title,tabs,el(doc,'span','ss-pitchsheet__spacer'),summary,help,close);
 const body=el(doc,'div','ss-pitchsheet__body');
 sheet.append(head,body);
 host.append(scrim,sheet);

 let active=0,opener=null;
 const panes=TINTS.map((tint,chip)=>{
  const tab=el(doc,'button','ss-pitchsheet__tab ss-pitchsheet__tab--'+tint,'SID '+(chip+1));
  tab.type='button';
  tab.setAttribute('role','tab');
  tab.id='ui2PitchTab'+chip;
  tab.addEventListener('click',()=>api.select(chip));
  tab.addEventListener('keydown',event=>{
   const step=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
   if(!step)return;
   event.preventDefault();
   const next=(chip+step+TINTS.length)%TINTS.length;
   api.select(next);
   panes[next].tab.focus?.();
  });
  tabs.append(tab);
  const pane=el(doc,'div','ss-pitchsheet__pane');
  pane.setAttribute('role','tabpanel');
  pane.setAttribute('aria-labelledby',tab.id);
  pane.dataset.engine=String(chip);
  const side=el(doc,'div','ss-pitchsheet__side');
  const shapeHead=el(doc,'div','ss-group__h ss-group__h--glob','Shape');
  side.append(shapeHead);
  const custom=el(doc,'div','ss-pitchsheet__custom');
  side.append(custom);
  const editorSlot=el(doc,'div','ss-pitchsheet__editor');
  pane.append(side,editorSlot);
  body.append(pane);
  return {tab,pane,side,custom,editorSlot,editor:null,template:null,switches:[]};
 });

 const templateOf=chip=>panes[chip].template;
 const pointsOf=chip=>panes[chip].editor?.querySelectorAll('.pitch-handle').length??0;

 function render(){
  panes.forEach((p,chip)=>{
   const on=chip===active;
   p.tab.setAttribute('aria-selected',String(on));
   p.tab.tabIndex=on?0:-1;
   p.pane.hidden=!on;
   for(const sw of p.switches)sw.refresh();
   // Interpolation and End apply to Custom only: hidden in place (no reflow).
   const isCustom=templateOf(chip)?.value==='custom';
   p.custom.classList.toggle('is-inactive',!isCustom);
   if(isCustom)p.custom.removeAttribute('inert');else p.custom.setAttribute('inert','');
  });
  summary.textContent=pitchSummary(templateOf(active)?.value,pointsOf(active));
  sheet.setAttribute('aria-label','Pitch envelope editor, SID '+(active+1));
  sheet.classList.remove('ss-pitchsheet--sid1','ss-pitchsheet--sid2','ss-pitchsheet--sid3');
  sheet.classList.add('ss-pitchsheet--'+TINTS[active]);
 }

 const onKey=event=>{if(event.key==='Escape'&&!sheet.hidden){event.preventDefault();api.close()}};
 doc.addEventListener?.('keydown',onKey);
 scrim.addEventListener('click',()=>api.close());
 close.addEventListener('click',()=>api.close());
 // The v1 editor writes its selects without events while dragging; refresh after any edit.
 for(const type of ['input','change','pointerup','click'])body.addEventListener(type,()=>{render();onChange(active)});

 const api={
  element:sheet,
  get isOpen(){return !sheet.hidden},
  get active(){return active},
  /** Adopts the editor fieldset for one SID (call again after the cards are rebuilt). */
  adopt(chip,editor){
   const p=panes[chip];
   p.custom.replaceChildren();
   for(const sw of p.switches)sw.element.remove();
   p.switches=[];
   p.editor=editor;
   p.template=null;
   p.editorSlot.replaceChildren();
   if(!editor){render();return}
   const template=editor.querySelector('[data-pitch-template]');
   p.template=template;
   const interp=editor.querySelector('[data-pitch-interp]');
   const end=editor.querySelector('[data-pitch-end]');
   const name='SID '+(chip+1);
   template?.closest?.('label')?.classList.add('ss-retired');
   if(template){
    const sw=mountSwitch(template,{label:'',name:name+' pitch envelope shape',labels:PITCH_SHAPE_LABELS,doc});
    sw.element.classList.add('ss-pitchsheet__shapes');
    p.side.insertBefore(sw.element,p.custom);
    p.switches.push(sw);
   }
   if(interp){
    const sw=mountSwitch(interp,{label:'Curve',name:name+' pitch envelope interpolation',labels:{linear:'Line',curve:'Smooth'},doc});
    p.custom.append(sw.element);p.switches.push(sw);
   }
   if(end){
    const sw=mountSwitch(end,{label:'End',name:name+' pitch envelope end',labels:{hold:'Hold',zero:'Zero'},doc});
    p.custom.append(sw.element);p.switches.push(sw);
   }
   editor.querySelector('.pitch-custom-row')?.classList.add('ss-retired');
   editor.querySelector(':scope>legend')?.classList.add('ss-retired');
   editor.querySelector(':scope>[data-help]')?.classList.add('ss-retired');
   p.editorSlot.append(editor);
   render();
  },
  templateSelect:templateOf,
  points:pointsOf,
  select(chip){active=Math.max(0,Math.min(TINTS.length-1,chip));render();onChange(active)},
  open(chip=active,from=null){
   opener=from;
   api.select(chip);
   scrim.hidden=false;
   sheet.hidden=false;
   panes[active].tab.focus?.();
  },
  close(){
   if(sheet.hidden)return;
   sheet.hidden=true;
   scrim.hidden=true;
   opener?.focus?.();
   opener=null;
  },
  render
 };
 render();
 return api;
}
