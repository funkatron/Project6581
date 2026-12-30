// One editable, sixteen-step Game Arp phrase. No browser or SID dependencies.
import {GAME_PATTERNS} from './arp-composition.js?v=__BUILD_ID__';
export const STEP_LENGTHS=Object.freeze([4,8,16]);
// A reset must be neutral: sixteen root notes, every gate on, no melody
// or hidden rests. Only an explicitly edited or saved phrase has variations.
export const DEFAULT_STEPS=Object.freeze(
 Array.from({length:16},()=>Object.freeze({offset:0,gate:true,duration:75}))
);
export function defaultSequence(){
 return {length:16,steps:DEFAULT_STEPS.map(step=>({...step}))};
}
export function validateSequence(sequence){
 if(!sequence||typeof sequence!=='object'||Array.isArray(sequence))throw new TypeError('Sequence must be an object');
 if(!STEP_LENGTHS.includes(sequence.length))throw new RangeError('Sequence length must be 4, 8 or 16');
 if(!Array.isArray(sequence.steps)||sequence.steps.length!==16)throw new RangeError('Sequence requires sixteen steps');
 return {
  length:sequence.length,
  steps:sequence.steps.map((step,i)=>{
   if(!step||typeof step!=='object'||Array.isArray(step))throw new TypeError('Step '+(i+1)+' must be an object');
   if(!Number.isInteger(step.offset)||step.offset< -12||step.offset>24)
    throw new RangeError('Step '+(i+1)+' pitch must be -12 to +24 semitones');
   if(typeof step.gate!=='boolean')throw new TypeError('Step '+(i+1)+' gate must be true or false');
   if(!Number.isInteger(step.duration)||step.duration<25||step.duration>100)
    throw new RangeError('Step '+(i+1)+' duration must be 25–100 percent');
   return {offset:step.offset,gate:step.gate,duration:step.duration};
  })
 };
}
// Action, Adventure, and Arcade are built-in phrases. Custom stays null so
// the current steps are left alone. Duration 100 holds each note for the step.
export function sequenceForStyle(style){
 const offsets=GAME_PATTERNS[style];
 if(!offsets)return null;
 const sequence=defaultSequence();
 sequence.length=offsets.length;
 for(let i=0;i<offsets.length;i++){
  sequence.steps[i]={offset:offsets[i],gate:true,duration:100};
 }
 return sequence;
}
/** Sweep Riff: two bars of eighths in C minor (Edward liked it in the kick test, 2026-12-30). */
const SWEEP_RIFF_OFFSETS=Object.freeze([0,0,12,7,10,0,7,12,-4,-4,8,3,7,-4,3,10]);
/** Steps per beat the riff is written for. */
export const SWEEP_RIFF_RATE=2;
export function sweepRiffSequence(){
 return {length:SWEEP_RIFF_OFFSETS.length,steps:SWEEP_RIFF_OFFSETS.map(offset=>({offset,gate:true,duration:100}))};
}
export function sequenceEvent(root,sequence,position){
 if(!Number.isFinite(root)||!Number.isInteger(position)||position<0)throw new RangeError('Invalid root or step');
 // Phrases are validated when loaded or saved. Avoid revalidating and
 // allocating sixteen new step objects on every browser-timed note tick.
 if(!sequence||!STEP_LENGTHS.includes(sequence.length)||!Array.isArray(sequence.steps)||sequence.steps.length!==16)
  throw new RangeError('Invalid active sequence');
 const index=position%sequence.length,step=sequence.steps[index];
 return {index,gate:step.gate,note:Math.max(0,Math.min(127,Math.round(root+step.offset))),duration:step.duration};
}
