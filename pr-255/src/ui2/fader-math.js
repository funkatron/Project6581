// UI v2 fader math: value ↔ cap position (0 = bottom, 1 = top). Pure, no DOM.
//
// Curves:
//  linear  position proportional to value.
//  log     equal ratios get equal travel (Hz ranges such as cutoff and tone). min must be > 0.
//  db      for linear gain 0…max: equal dB get equal travel over the top DB_FLOOR dB;
//          the bottom of the track is silence (0).

export const DB_FLOOR=60;
export const FINE_FACTOR=0.25;

const clamp01=n=>n<0?0:n>1?1:n;

function decimalsOf(step){
 if(!step||!Number.isFinite(step))return 0;
 const text=String(step);
 if(text.includes('e-'))return Number(text.split('e-')[1]);
 const dot=text.indexOf('.');
 return dot<0?0:text.length-dot-1;
}

/** Clamps to [min, max] and rounds to the nearest step counted from min. */
export function snapValue(value,{min=0,max=1,step=0}={}){
 let v=Math.min(max,Math.max(min,Number(value)));
 if(!Number.isFinite(v))v=min;
 if(step>0){
  v=min+Math.round((v-min)/step)*step;
  if(v>max+1e-9)v-=step;
  v=Number(v.toFixed(decimalsOf(step)+decimalsOf(min)));
 }
 return v;
}

export function valueToPos(value,{min=0,max=1,curve='linear'}={}){
 const v=Math.min(max,Math.max(min,Number(value)));
 if(max===min||!Number.isFinite(v))return 0;
 if(curve==='log'){
  if(min<=0)throw new RangeError('log fader needs min > 0');
  return clamp01(Math.log(v/min)/Math.log(max/min));
 }
 if(curve==='db'){
  if(v<=0)return 0;
  const db=20*Math.log10(v/max);
  return clamp01(1+db/DB_FLOOR);
 }
 return clamp01((v-min)/(max-min));
}

export function posToValue(pos,{min=0,max=1,step=0,curve='linear'}={}){
 const p=clamp01(Number(pos)||0);
 let v;
 if(curve==='log'){
  if(min<=0)throw new RangeError('log fader needs min > 0');
  v=min*Math.pow(max/min,p);
 }else if(curve==='db'){
  v=p<=0?0:max*Math.pow(10,(p-1)*DB_FLOOR/20);
 }else{
  v=min+p*(max-min);
 }
 return snapValue(v,{min,max,step});
}

/**
 * Relative drag (owner verdict 2026-11-27): the cap never jumps to the finger.
 * `travel` is the cap's travel in CSS px, read once on pointerdown. Movement
 * accumulates in position space, so slow drags still cross small steps, and a
 * change of fine mode rebases so the value never jumps.
 */
export function createRelativeDrag({value,travel,range}){
 let basePos=valueToPos(value,range),baseY=0,lastY=0,fine=false,pos=basePos;
 const factor=()=>fine?FINE_FACTOR:1;
 return {
  /** dy: pointer movement in px since pointerdown (down is positive). Returns the snapped value. */
  move(dy){
   lastY=dy;
   pos=clamp01(basePos-(dy-baseY)/Math.max(1,travel)*factor());
   return posToValue(pos,range);
  },
  setFine(next){
   next=Boolean(next);
   if(next===fine)return;
   basePos=pos;baseY=lastY;fine=next;
  },
  get fine(){return fine},
  get pos(){return pos}
 };
}
