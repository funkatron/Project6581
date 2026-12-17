// UI v2 pitch envelope sheet (U3d, board `PitchEnv`): a sheet over the SYNTH
// page with SID 1–3 tabs. It adopts each SID card's v1 pitch envelope editor
// (`fieldset.pitch-envelope-editor`, built by pitch-envelope-editor.js) and
// skins its Shape, Interpolation and End selects as switches. The graph,
// breakpoint handles and inspector stay the v1 code. The sheet lives inside
// #voicePanel, so edits still count toward the unsaved `*`.
// Non-modal (plan A7): no focus trap; Close, Esc and a tap on the scrim close it.
import {mountSwitch} from './switch.js?v=0.156.0+20261217T183352663Z';
import {mountReadout} from './readout.js?v=0.156.0+20261217T183352663Z';
import {mountFader} from './fader.js?v=0.156.0+20261217T183352663Z';
import {mountLedToggle} from './led-toggle.js?v=0.156.0+20261217T183352663Z';
import {VIBRATO_DIVISIONS,divisionLabel,formatPitchOffset,vibratoTriangle} from '../pitch-vibrato.js?v=0.156.0+20261217T183352663Z';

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

/**
 * @param {object} options host, onHelp, onChange(active); sids: one {label, tint} per tab
 *   (default SID 1–3; DRUMS passes SID 4–6 with the drum tints); vibrato: false leaves out the
 *   Pitch, glide & vibrato group (drum SIDs have none); idPrefix for the tab ids.
 */
export function createPitchSheet({doc=globalThis.document,host,onHelp,onChange=()=>{},
 sids=TINTS.map((tint,chip)=>({label:'SID '+(chip+1),tint})),vibrato=true,idPrefix='ui2PitchTab'}={}){
 const tints=sids.map(spec=>spec.tint);
 const scrim=el(doc,'div','ss-pitchsheet__scrim');
 scrim.hidden=true;
 const sheet=el(doc,'section','ss-pitchsheet');
 sheet.setAttribute('role','dialog');
 sheet.hidden=true;
 sheet.tabIndex=-1;
 const head=el(doc,'div','ss-module__head ss-pitchsheet__head');
 const title=el(doc,'h2','ss-pitchsheet__title','Pitch');
 const tabs=el(doc,'div','ss-pitchsheet__tabs');
 tabs.setAttribute('role','tablist');
 tabs.setAttribute('aria-label','SID');
 const summary=el(doc,'span','ss-pitchsheet__summary');
 summary.setAttribute('aria-live','polite');
 const help=el(doc,'button','ss-module__help','?');
 help.type='button';
 help.setAttribute('aria-label','Help: pitch');
 help.addEventListener('click',()=>onHelp?.('pitch-envelope'));
 const close=el(doc,'button','ss-pitchsheet__close');
 close.type='button';
 close.setAttribute('aria-label','Close pitch designer');
 const x=doc.createElementNS?doc.createElementNS(SVG_NS,'svg'):doc.createElement('svg');
 x.setAttribute('viewBox','0 0 24 24');x.setAttribute('aria-hidden','true');
 const xp=doc.createElementNS?doc.createElementNS(SVG_NS,'path'):doc.createElement('path');
 xp.setAttribute('d','M5 5 L19 19 M19 5 L5 19');
 x.append(xp);close.append(x);
 head.append(title,tabs,el(doc,'span','ss-pitchsheet__spacer'),summary,help,close);
 const body=el(doc,'div','ss-pitchsheet__body');
 // Two groups (board VibDesigner): Envelope, then Pitch & vibrato.
 const group=(label,modifier)=>{
  const g=el(doc,'section','ss-pitchsheet__group ss-pitchsheet__group--'+modifier);
  g.setAttribute('aria-label',label);
  const h=el(doc,'div','ss-group__h ss-group__h--glob ss-pitchsheet__group-h',label);
  const inner=el(doc,'div','ss-pitchsheet__group-body');
  g.append(h,inner);
  body.append(g);
  return inner;
 };
 const envHost=group('Envelope','env');
 const pvHost=vibrato?group('Pitch, glide & vibrato','pv'):el(doc,'div');
 sheet.append(head,body);
 host.append(scrim,sheet);

 let active=0,opener=null;
 const panes=sids.map(({tint,label},chip)=>{
  const tab=el(doc,'button','ss-pitchsheet__tab ss-pitchsheet__tab--'+tint,label);
  tab.type='button';
  tab.setAttribute('role','tab');
  tab.id=idPrefix+chip;
  tab.addEventListener('click',()=>api.select(chip));
  tab.addEventListener('keydown',event=>{
   const step=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
   if(!step)return;
   event.preventDefault();
   const next=(chip+step+sids.length)%sids.length;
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
  // DRUMS: the Pitch offset slider sits beside the envelope (adoptOffset); empty on SYNTH.
  const offsetSlot=el(doc,'div','ss-pitchsheet__offset');
  offsetSlot.hidden=true;
  pane.append(offsetSlot,side,editorSlot);
  envHost.append(pane);
  const pv=el(doc,'div','ss-pitchsheet__pv');
  pv.setAttribute('role','tabpanel');
  pv.setAttribute('aria-labelledby',tab.id);
  pvHost.append(pv);
  return {tab,pane,side,custom,editorSlot,offsetSlot,offset:null,pv,editor:null,template:null,switches:[],pvParts:null};
 });

 const templateOf=chip=>panes[chip].template;
 const pointsOf=chip=>panes[chip].editor?.querySelectorAll('.pitch-handle').length??0;

 function render(){
  panes.forEach((p,chip)=>{
   const on=chip===active;
   p.tab.setAttribute('aria-selected',String(on));
   p.tab.tabIndex=on?0:-1;
   p.pane.hidden=!on;
   p.pv.hidden=!on;
   p.pvParts?.render();
   p.offset?.sync();
   for(const sw of p.switches)sw.refresh();
   // Interpolation and End apply to Custom only: hidden in place (no reflow).
   const isCustom=templateOf(chip)?.value==='custom';
   p.custom.classList.toggle('is-inactive',!isCustom);
   if(isCustom)p.custom.removeAttribute('inert');else p.custom.setAttribute('inert','');
  });
  summary.textContent=pitchSummary(templateOf(active)?.value,pointsOf(active));
  sheet.setAttribute('aria-label','Pitch envelope editor, '+sids[active].label);
  for(const tint of tints)sheet.classList.remove('ss-pitchsheet--'+tint);
  sheet.classList.add('ss-pitchsheet--'+tints[active]);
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
   const name=sids[chip].label;
   template?.closest?.('label')?.classList.add('ss-retired');
   if(template){
    for(const option of template.options)option.textContent=PITCH_SHAPE_LABELS[option.value]??option.textContent;
    const picker=mountReadout(template,{label:'',name:name+' pitch envelope shape',doc});
    picker.element.classList.add('ss-pitchsheet__shape');
    p.side.insertBefore(picker.element,p.custom);
    p.switches.push(picker);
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
   editor.querySelectorAll('.pitch-hint,.pitch-envelope-hint,small,p').forEach(node=>node.classList.add('ss-retired'));
   render();
  },
  /**
   * DRUMS: a vertical Pitch slider beside the envelope that drives the v1 pitch offset select
   * (semitones; call again after the cards are rebuilt).
   */
  adoptOffset(chip,select){
   const p=panes[chip];
   if(p.offset?.select===select)return;
   p.offset=select?mountOffsetFader(doc,p.offsetSlot,select,sids[chip]):null;
   if(!select)p.offsetSlot.replaceChildren();
   p.offsetSlot.hidden=!select;
   render();
  },
  /** Adopts the v1 pitch offset and vibrato fieldset for one SID. */
  adoptVibrato(chip,fieldset){
   const p=panes[chip];
   p.pv.replaceChildren();
   p.pvParts=fieldset?mountPitchVibrato(doc,p.pv,fieldset,chip):null;
   render();
  },
  /** Current pitch/vibrato values for a SID (for the Pitch readout). */
  vibratoValues(chip){return panes[chip].pvParts?.values()??null},
  templateSelect:templateOf,
  points:pointsOf,
  select(chip){active=Math.max(0,Math.min(sids.length-1,chip));render();onChange(active)},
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

/** A Pitch slider over a semitone offset select (one step per option), as Rate drives the vibrato division. */
function mountOffsetFader(doc,host,select,{label,tint}){
 const values=[...select.options].map(option=>option.value);
 const proxy=doc.createElement('input');
 proxy.type='range';proxy.min='0';proxy.max=String(Math.max(0,values.length-1));proxy.step='1';
 const index=()=>Math.max(0,values.indexOf(select.value));
 proxy.value=String(index());
 proxy.addEventListener('input',()=>{
  const value=values[Number(proxy.value)];
  if(value===undefined||select.value===value)return;
  select.value=value;
  select.dispatchEvent(new Event('input',{bubbles:true}));
  select.dispatchEvent(new Event('change',{bubbles:true}));
 });
 const zero=values.indexOf('0');
 const fader=mountFader(proxy,{label:'Pitch',color:tint,format:v=>select.options[Number(v)]?.textContent??'',
  defaultValue:zero<0?0:zero,doc});
 proxy.setAttribute('aria-label',label+' pitch offset, semitones');
 host.replaceChildren(el(doc,'div','ss-group__h ss-group__h--glob','Pitch'),fader.element);
 return {select,sync(){
  if(proxy.value===String(index()))return;
  proxy.value=String(index());
  fader.refresh();
 }};
}

const pvTint=chip=>TINTS[chip]??'global';
/** Builds the Pitch & vibrato controls from the v1 fieldset (inputs keep their listeners). */
function mountPitchVibrato(doc,host,fieldset,chip){
 const color=pvTint(chip),name='SID '+(chip+1);
 // Inputs move into the faders below, so keep references rather than querying the fieldset later.
 const inputs=Object.fromEntries([...fieldset.querySelectorAll('[data-prop]')].map(input=>[input.dataset.prop,input]));
 const find=prop=>inputs[prop]??null;
 fieldset.classList.add('ss-retired');
 const faders={};
 const fader=(prop,label,spoken,format,defaultValue)=>{
  const input=find(prop);
  if(!input)return null;
  input.closest('.param-row')?.classList.add('ss-retired');
  const f=mountFader(input,{label,color,format,defaultValue,doc});
  input.setAttribute('aria-label',name+' '+spoken);
  faders[prop]=f;
  return f;
 };
 const offsetCol=el(doc,'div','ss-pitchsheet__pv-col');
 offsetCol.append(el(doc,'div','ss-group__h ss-group__h--'+color,'Pitch'));
 const offsetRun=el(doc,'div','ss-run');
 const off=fader('pitchOffset','Offset','pitch offset',formatPitchOffset,0);
 if(off)offsetRun.append(off.element);
 offsetCol.append(offsetRun);
 // Glide (portamento): Time fader, Mode and Curve switches.
 const glideCol=el(doc,'div','ss-pitchsheet__pv-col ss-pitchsheet__pv-col--glide');
 glideCol.append(el(doc,'div','ss-group__h ss-group__h--'+color,'Glide'));
 const glideRow=el(doc,'div','ss-pitchsheet__glide');
 const glideRun=el(doc,'div','ss-run');
 const glideTime=fader('glideTime','Time','glide time',v=>Math.round(v)?Math.round(v)+' ms':'Off',0);
 if(glideTime)glideRun.append(glideTime.element);
 const glideSwitches=el(doc,'div','ss-pitchsheet__glide-sw');
 const switches=[];
 for(const [prop,label,labels] of [['glideMode','Mode',{always:'Always',legato:'Legato'}],['glideCurve','Curve',{time:'Time',rate:'Rate'}]]){
  const select=find(prop);
  if(!select)continue;
  select.closest('label')?.classList.add('ss-retired');
  const sw=mountSwitch(select,{label,name:name+' glide '+label.toLowerCase(),labels,doc});
  glideSwitches.append(sw.element);
  switches.push(sw);
 }
 glideRow.append(glideRun,glideSwitches);
 glideCol.append(glideRow);
 const vibCol=el(doc,'div','ss-pitchsheet__pv-col ss-pitchsheet__pv-col--vib');
 vibCol.append(el(doc,'div','ss-group__h ss-group__h--'+color,'Vibrato'));
 const vibRow=el(doc,'div','ss-pitchsheet__vib');
 const vibRun=el(doc,'div','ss-run');
 const depth=fader('vibratoDepth','Depth','vibrato depth',v=>Math.round(v)+' ct',0);
 const rate=fader('vibratoRate','Rate','vibrato rate',v=>Number(v).toFixed(1)+' Hz',6);
 const delay=fader('vibratoDelay','Delay','vibrato delay',v=>Math.round(v)+' ms',0);
 for(const f of [depth,rate,delay])if(f)vibRun.append(f.element);
 // Sync: the same Rate position steps through tempo divisions while it is on.
 // A proxy range (division index) drives the v1 division select.
 const syncCol=el(doc,'div','ss-pitchsheet__sync');
 const sync=find('vibratoSync');
 const division=find('vibratoDivision');
 let led=null,divisionFader=null;
 if(sync){
  sync.closest('label')?.classList.add('ss-retired');
  led=mountLedToggle(sync,{label:'Sync',name:name+' sync vibrato rate to tempo',events:['input','change'],doc});
  syncCol.append(led.element,sync);
 }
 const stepHz=find('vibratoStepHz');
 let stepLed=null;
 if(stepHz){
  stepHz.closest('label')?.classList.add('ss-retired');
  stepLed=mountLedToggle(stepHz,{label:'Step Hz',name:name+' Step Hz vibrato (fixed frequency steps, 50 per second)',events:['input','change'],doc});
  syncCol.append(stepLed.element,stepHz);
 }
 if(division){
  division.closest('label')?.classList.add('ss-retired');
  const proxy=doc.createElement('input');
  proxy.type='range';proxy.min='0';proxy.max=String(VIBRATO_DIVISIONS.length-1);proxy.step='1';
  proxy.value=String(Math.max(0,VIBRATO_DIVISIONS.indexOf(Number(division.value))));
  proxy.addEventListener('input',()=>{
   const value=String(VIBRATO_DIVISIONS[Number(proxy.value)]);
   if(division.value===value)return;
   division.value=value;
   division.dispatchEvent(new Event('input',{bubbles:true}));
   division.dispatchEvent(new Event('change',{bubbles:true}));
  });
  vibRun.append(proxy);
  divisionFader=mountFader(proxy,{label:'Rate',color,format:v=>divisionLabel(VIBRATO_DIVISIONS[Number(v)]),
   defaultValue:VIBRATO_DIVISIONS.indexOf(16),doc});
  proxy.setAttribute('aria-label',name+' vibrato rate (tempo division)');
  if(rate)rate.element.after(divisionFader.element);
  divisionFader.sync=()=>{proxy.value=String(Math.max(0,VIBRATO_DIVISIONS.indexOf(Number(division.value))));divisionFader.refresh()};
 }
 const preview=doc.createElementNS?doc.createElementNS(SVG_NS,'svg'):doc.createElement('svg');
 preview.setAttribute('viewBox','0 0 240 40');
 preview.setAttribute('preserveAspectRatio','none');
 preview.setAttribute('class','ss-pitchsheet__preview');
 preview.setAttribute('role','img');
 const line=doc.createElementNS?doc.createElementNS(SVG_NS,'polyline'):doc.createElement('polyline');
 preview.append(line);
 vibRow.append(vibRun,syncCol,preview);
 vibCol.append(vibRow);
 host.append(offsetCol,glideCol,vibCol);
 const values=()=>({
  glideTime:Number(find('glideTime')?.value)||0,
  glideMode:find('glideMode')?.value,
  glideCurve:find('glideCurve')?.value,
  pitchOffset:Number(find('pitchOffset')?.value)||0,
  vibratoDepth:Number(find('vibratoDepth')?.value)||0,
  vibratoRate:Number(find('vibratoRate')?.value)||0,
  vibratoDelay:Number(find('vibratoDelay')?.value)||0,
  vibratoSync:sync?.checked===true,
  vibratoDivision:Number(division?.value)||16
 });
 const render=()=>{
  const v=values();
  const synced=v.vibratoSync;
  if(rate)rate.element.hidden=synced;
  if(divisionFader){divisionFader.element.hidden=!synced;divisionFader.sync()}
  led?.refresh();
  stepLed?.refresh();
  for(const sw of switches)sw.refresh();
  for(const f of Object.values(faders))f.refresh();
  // One second of the note: flat until the delay, then the triangle (rate shown at 120 BPM when synced).
  const hz=synced?120/240*v.vibratoDivision:v.vibratoRate;
  const amp=Math.min(1,v.vibratoDepth/50)*16;
  const points=[];
  for(let x=0;x<=240;x+=2){
   const ms=x/240*1000;
   const y=ms>v.vibratoDelay&&v.vibratoDepth>0?vibratoTriangle((ms-v.vibratoDelay)/1000*hz)*amp:0;
   points.push(x+','+(20-y).toFixed(1));
  }
  line.setAttribute('points',points.join(' '));
  preview.setAttribute('aria-label',v.vibratoDepth>0
   ?'Vibrato: ±'+Math.round(v.vibratoDepth)+' cents at '+(synced?divisionLabel(v.vibratoDivision):v.vibratoRate.toFixed(1)+' Hz')+', after '+Math.round(v.vibratoDelay)+' ms'
   :'Vibrato off');
 };
 render();
 return {render,values};
}
