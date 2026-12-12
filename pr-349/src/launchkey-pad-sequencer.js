// Launchkey pads as a 16-step drum sequencer (Session pad layout, DAW mode).
// Pads 1–8 (top row, notes 96–103) are steps 1–8 and pads 9–16 (bottom row,
// notes 112–119) are steps 9–16 of the selected lane; pads ▲ ▼ change lane.
// LEDs: Note On, channel 1 (static), velocity = palette index (Novation's
// Programmer's Reference Guide v1). Only changed pads are sent.
import {DRUM_LANE_IDS,DRUM_STEP_COUNT} from './drum-step-sequencer.js?v=0.105.1+20261212T123642685Z';

export const SESSION_TOP_NOTE=96;
export const SESSION_BOTTOM_NOTE=112;
const STATIC_LED=0x90;

/** Palette indices: lane colour when a step is on, a darker shade of it when off. */
// Launchkey palette indices matching the DRUMS page track colours (ui2/tokens.css
// --drum-kick teal-green, --drum-snare rust-orange, --drum-hat violet; Edward, 2026-12-11).
// The palette runs in groups of four, bright to dim: `off` is the group's dim shade.
// Both hats share the violet; Open hat uses the next shade so pads 3 and 4 differ.
export const LANE_COLOURS=Object.freeze({
 kick:Object.freeze({on:33,off:35}),// teal-green
 sn:Object.freeze({on:9,off:11}),// orange
 ch:Object.freeze({on:49,off:51}),// violet
 oh:Object.freeze({on:50,off:51})// violet, second shade
});
export const PLAYHEAD_ON=3;// white
export const PLAYHEAD_OFF=1;// grey
export const LANE_LABELS=Object.freeze({kick:'Kick',sn:'Snare',ch:'Closed hat',oh:'Open hat'});

/** Step 0–15 for a Session pad note, or -1. */
export function stepForNote(note){
 if(note>=SESSION_TOP_NOTE&&note<SESSION_TOP_NOTE+8)return note-SESSION_TOP_NOTE;
 if(note>=SESSION_BOTTOM_NOTE&&note<SESSION_BOTTOM_NOTE+8)return note-SESSION_BOTTOM_NOTE+8;
 return -1;
}
export function noteForStep(step){return step<8?SESSION_TOP_NOTE+step:SESSION_BOTTOM_NOTE+step-8}

/** The 16 pad colours for one lane. A muted lane shows its steps dim and the rest dark. */
export function padColours({row,lane,muted=false,playhead=-1}){
 const colour=LANE_COLOURS[lane]??LANE_COLOURS.kick;
 return Array.from({length:DRUM_STEP_COUNT},(_,step)=>{
  const on=Boolean(row?.[step]);
  if(step===playhead)return on?PLAYHEAD_ON:PLAYHEAD_OFF;
  if(muted)return on?colour.off:0;
  return on?colour.on:colour.off;
 });
}

/**
 * @param {object} options
 * @param {(bytes:number[])=>void} options.send DAW Out
 * @param {()=>boolean[][]} options.getGrid lanes × steps, in DRUM_LANE_IDS order
 * @param {(lane:string)=>boolean} [options.isAudible]
 * @param {(lane:string,step:number)=>void} options.toggleStep as a tap on the grid cell
 * @param {(lane:string)=>void} [options.onLane] the selected lane changed (or null when inactive)
 * @param {(fn:()=>void)=>(()=>void)} [options.subscribe] change notifications for the grid,
 *   mutes and solos (transport.subscribe); while active each one repaints (only changed pads are sent)
 */
export function createPadSequencer({send,getGrid,isAudible=()=>true,toggleStep,onLane=()=>{},subscribe=()=>()=>{}}){
 let active=false,laneIndex=0,playhead=-1,unsubscribe=null;
 let sent=new Array(DRUM_STEP_COUNT).fill(null);
 const lane=()=>DRUM_LANE_IDS[laneIndex];
 function render(){
  if(!active)return 0;
  const colours=padColours({row:getGrid()?.[laneIndex],lane:lane(),muted:!isAudible(lane()),playhead});
  let count=0;
  colours.forEach((colour,step)=>{
   if(sent[step]===colour)return;
   sent[step]=colour;
   send([STATIC_LED,noteForStep(step),colour]);
   count++;
  });
  return count;
 }
 return {
  get active(){return active},
  get lane(){return lane()},
  /** On while DAW mode is on and the pads are in the Session layout; repaints all pads on entry. */
  setActive(next){
   next=Boolean(next);
   if(next===active)return;
   active=next;
   sent=new Array(DRUM_STEP_COUNT).fill(null);
   unsubscribe?.();
   unsubscribe=active?subscribe(()=>render()):null;
   if(active)render();
   onLane(active?lane():null);
  },
  render,
  setPlayhead(step){playhead=Number.isInteger(step)?step:-1;render()},
  /** Pads ▲ (-1) / ▼ (+1): Kick → Snare → Closed hat → Open hat, stopping at the ends. */
  stepLane(delta){
   const next=Math.max(0,Math.min(DRUM_LANE_IDS.length-1,laneIndex+Math.sign(delta)));
   if(next===laneIndex)return false;
   laneIndex=next;
   render();
   onLane(lane());
   return true;
  },
  /** A Session pad: press (velocity > 0) toggles its step; release does nothing. */
  pad(note,velocity){
   if(!active||!(velocity>0))return false;
   const step=stepForNote(note);
   if(step<0)return false;
   toggleStep(lane(),step);
   render();
   return true;
  }
 };
}
