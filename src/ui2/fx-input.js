// UI v2: a chain's INPUT group, the Trim fader and the PRE-FX meter (agents/fx-input-trim-plan.md).
// The FX page shows the fader alone for each chain (page-fx.js); the DRUMS page's Drums trim pop-up
// shows the Drums one with its meter (drums-trim-sheet.js).
import {formatSignedDb} from '../master-fx-format.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {createMeter} from './meter.js?v=__BUILD_ID__';
import {formatPreFxDb,preFxCells,preFxDb,PRE_FX_CELLS,PRE_FX_CELL_DB} from '../fx-levels.js?v=__BUILD_ID__';

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}

/** The factory headroom target (test/factory-headroom.test.js): the PRE-FX peak turns red above it. */
const PRE_FX_TARGET_DB=-6;
const PRE_FX_HOLD_MS=1500;

/**
 * The INPUT group of a chain tab: the Trim fader and the PRE-FX meter with its 0 to −48 dB
 * scale and held peak. `set(l,r)` takes the chain input's linear peaks (fx-levels `drumsInput`).
 * `meter:false` leaves the meter out: then there is no `set`.
 */
export function createInputGroup({chain,range,doc,keep,meter:withMeter=true}){
 const group=el(doc,'div','ss-fx-input');
 group.setAttribute('role','group');
 group.setAttribute('aria-label',chain.title+' input');
 group.append(el(doc,'span','ss-fx-input__label','Input'));
 const body=el(doc,'div','ss-fx-input__body');
 const faders=el(doc,'div','ss-fx-faders ss-fx-input__trim');
 faders.append(range);
 keep(mountFader(range,{label:'Trim',color:chain.tint,defaultValue:Number(range.defaultValue)||0,format:v=>formatSignedDb(Number(v)),spoken:v=>formatSignedDb(Number(v)),doc}));
 body.append(faders);
 group.append(body);
 if(!withMeter)return {element:group};
 const pre=el(doc,'div','ss-fx-input__pre');
 const meter=createMeter({cells:PRE_FX_CELLS,channels:2,label:chain.title+' level before effects, left and right',doc});
 meter.element.classList.add('ss-fx-input__meter');
 const scale=el(doc,'div','ss-fx-scale');
 scale.setAttribute('aria-hidden','true');
 const marks=PRE_FX_CELLS*PRE_FX_CELL_DB/6;
 for(let i=0;i<=marks;i++){
  const mark=el(doc,'span','ss-fx-scale__mark',i===0?'0 dB':'−'+(i*6));
  mark.style.top=(i/marks*100)+'%';
  scale.append(mark);
 }
 const slot=el(doc,'div','ss-fx-input__slot');
 slot.append(meter.element,scale);
 const peak=el(doc,'span','ss-fx-input__peak',formatPreFxDb(-Infinity));
 pre.append(el(doc,'span','ss-fx-input__lab','Pre-FX'),slot,peak);
 body.append(pre);
 let held=-Infinity,heldAt=0;
 return {element:group,set(left,right,now=performance.now()){
  const l=preFxDb(left),r=preFxDb(right);
  meter.set(preFxCells(l)/PRE_FX_CELLS,preFxCells(r)/PRE_FX_CELLS);
  const top=Math.max(l,r);
  if(top>=held||now-heldAt>PRE_FX_HOLD_MS){held=top;heldAt=now}
  const text=formatPreFxDb(held);
  if(peak.textContent!==text)peak.textContent=text;
  peak.classList.toggle('ss-fx-input__peak--over',held>PRE_FX_TARGET_DB);
 }};
}

