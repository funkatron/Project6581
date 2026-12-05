// UI v2 monitor view (U3, board `Monitor`): when the keyboard is hidden, the
// drawer shows one wide scope and a vertical 24-cell level meter per SID 1–3
// instead of an empty bar. Same data as the Mix SCOPE: the selected wave's
// shape at the SID's live level (the engine sends levels, not samples).
// Repaints on the shared meter frame and only while visible.
import {litCells,cellColor,UNLIT_OPACITY} from './meter.js?v=0.63.10+20261205T190755142Z';
import {meterDisplayFraction} from '../sid-meter-display.js?v=0.63.10+20261205T190755142Z';
import {scopePoints} from './synth-logic.js?v=0.63.10+20261205T190755142Z';

export const MONITOR_SCOPE_BOX={width:300,height:100,left:0,right:300,mid:50,swing:34};
export const MONITOR_CELLS=24;

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}

export function mountMonitor({doc=globalThis.document,drawer,keyboard,loop,win=globalThis.window}){
 if(!drawer||!keyboard)return null;
 const root=el(doc,'div','ss-monitor');
 root.setAttribute('role','group');
 root.setAttribute('aria-label','Monitor');
 const tag=el(doc,'div','ss-monitor__tag','Monitor · keyboard hidden');
 tag.setAttribute('aria-hidden','true');
 const cols=el(doc,'div','ss-monitor__cols');
 root.append(tag,cols);
 const make=tagName=>doc.createElementNS?doc.createElementNS('http://www.w3.org/2000/svg',tagName):doc.createElement(tagName);
 const columns=[0,1,2].map(chip=>{
  const col=el(doc,'div','ss-monitor__col');
  const head=el(doc,'div','ss-group__h ss-group__h--sid'+(chip+1),'SID '+(chip+1));
  const box=el(doc,'div','ss-monitor__box');
  box.setAttribute('role','img');
  const art=make('svg');
  art.setAttribute('viewBox','0 0 '+MONITOR_SCOPE_BOX.width+' '+MONITOR_SCOPE_BOX.height);
  art.setAttribute('preserveAspectRatio','none');
  art.setAttribute('aria-hidden','true');
  art.setAttribute('class','ss-monitor__scope');
  const line=make('polyline');
  line.setAttribute('class','ss-monitor__line');
  line.setAttribute('vector-effect','non-scaling-stroke');
  art.append(line);
  const meter=el(doc,'div','ss-monitor__meter');
  meter.setAttribute('aria-hidden','true');
  const cells=Array.from({length:MONITOR_CELLS},(_,i)=>{
   const cell=el(doc,'span','ss-monitor__cell');
   cell.style.setProperty('background',cellColor(i,MONITOR_CELLS));
   cell.style.setProperty('opacity',String(UNLIT_OPACITY));
   meter.append(cell);
   return cell;
  });
  box.append(art,meter);
  col.append(head,box);
  cols.append(col);
  const shown={amp:-1,shape:'',lit:-1};
  const target={amp:0,shape:'triangle:50',wave:'triangle',pulse:50,lit:0};
  const view={
   set({wave,pulse,level}){
    if(wave!==undefined)target.wave=wave;
    if(pulse!==undefined)target.pulse=pulse;
    if(level!==undefined){
     const f=meterDisplayFraction(level);
     target.amp=Math.round(f*20)/20;
     target.lit=litCells(f,MONITOR_CELLS);
    }
    target.shape=target.wave+':'+target.pulse;
    if(!root.hidden&&(target.amp!==shown.amp||target.shape!==shown.shape||target.lit!==shown.lit))loop?.request(view);
   },
   paint(){
    if(target.amp!==shown.amp||target.shape!==shown.shape){
     line.setAttribute('points',scopePoints({wave:target.wave,pulse:target.pulse,level:target.amp},MONITOR_SCOPE_BOX,121,6));
     shown.amp=target.amp;shown.shape=target.shape;
    }
    if(target.lit!==shown.lit){
     cells.forEach((cell,i)=>cell.style.setProperty('opacity',i<target.lit?'1':String(UNLIT_OPACITY)));
     shown.lit=target.lit;
    }
    box.setAttribute('aria-label','SID '+(chip+1)+' output, level '+shown.lit+' of '+MONITOR_CELLS);
   }
  };
  return view;
 });
 keyboard.after?.(root);
 const sync=()=>{
  const show=Boolean(keyboard.hidden);
  root.hidden=!show;
  drawer.classList.toggle('has-monitor',show);
  if(show)for(const view of columns)loop?.request(view);
 };
 sync();
 const Observer=win?.MutationObserver??globalThis.MutationObserver;
 if(Observer)new Observer(sync).observe(keyboard,{attributes:true,attributeFilter:['hidden']});
 return {element:root,columns,sync};
}
