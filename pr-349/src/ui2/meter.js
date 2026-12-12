// UI v2 segmented meters (A8). Cells run red (quiet) → orange → yellow → green →
// blue (loud); unlit cells show at 20 % opacity. All meters repaint from one
// shared requestAnimationFrame loop, and a repaint only changes cell opacity:
// no layout reads or writes, so meters stay off the audio path.

// Commodore badge colours, as on the design system's meters.
import {timeVisualWork} from '../live-output-telemetry.js?v=0.105.1+20261212T123642685Z';
export const METER_COLORS=['#d8262e','#ef7d22','#f6c623','#3ea44a','#2a6fb8'];
export const UNLIT_OPACITY=0.2;

/** Number of lit cells for a display level 0…1 (callers map dB or peaks to 0…1). */
export function litCells(level,cells){
 const n=Math.round((Number(level)||0)*cells);
 return n<0?0:n>cells?cells:n;
}

/** Colour of cell i (0 = quietest) out of n. */
export function cellColor(i,n){
 const band=Math.min(METER_COLORS.length-1,Math.floor(i/n*METER_COLORS.length));
 return METER_COLORS[band];
}

/** One rAF loop for every meter; it stops itself when nothing is waiting to repaint. */
export function createMeterLoop({raf=globalThis.requestAnimationFrame?.bind(globalThis)}={}){
 const dirty=new Set();
 let scheduled=false;
 const frame=()=>{
  scheduled=false;
  const meters=[...dirty];
  dirty.clear();
  timeVisualWork('meterAndScopePaint',()=>{for(const meter of meters)meter.paint()});
 };
 return {
  request(meter){
   dirty.add(meter);
   if(!scheduled&&raf){scheduled=true;raf(frame)}
  },
  get pending(){return dirty.size}
 };
}

const sharedLoop=createMeterLoop();

/**
 * @param {object} options cells (20 or 24), channels (1 or 2), orientation
 *   (vertical|horizontal), label for the accessible name, loop (tests)
 */
export function createMeter({cells=20,channels=1,orientation='vertical',label='Level',
 doc=globalThis.document,loop=sharedLoop}={}){
 const root=doc.createElement('div');
 root.className='ss-meter ss-meter--'+orientation+(channels===2?' ss-meter--stereo':'');
 root.setAttribute('role','img');
 root.setAttribute('aria-label',label);
 const columns=[];
 for(let c=0;c<channels;c++){
  const column=doc.createElement('div');
  column.className='ss-meter__ch';
  column.setAttribute('aria-hidden','true');
  const cellEls=[];
  for(let i=0;i<cells;i++){
   const cell=doc.createElement('i');
   cell.style.setProperty('background',cellColor(i,cells));
   cell.style.setProperty('opacity',String(UNLIT_OPACITY));
   cellEls.push(cell);
  }
  column.append(...cellEls);
  columns.push({cells:cellEls,lit:0});
  root.append(column);
 }
 const targets=new Array(channels).fill(0);
 const meter={
  element:root,
  /** Levels 0…1, one per channel; the repaint happens on the next shared frame. */
  set(...levels){
   let changed=false;
   for(let c=0;c<channels;c++){
    const lit=litCells(levels[c]??levels[0],cells);
    if(lit!==targets[c]){targets[c]=lit;changed=true}
   }
   if(changed)loop.request(meter);
  },
  paint(){
   columns.forEach((column,c)=>{
    const next=targets[c];
    if(next===column.lit)return;
    const [from,to,opacity]=next>column.lit?[column.lit,next,'1']:[next,column.lit,String(UNLIT_OPACITY)];
    for(let i=from;i<to;i++)column.cells[i].style.setProperty('opacity',opacity);
    column.lit=next;
   });
  },
  lit:channel=>columns[channel].lit
 };
 return meter;
}
