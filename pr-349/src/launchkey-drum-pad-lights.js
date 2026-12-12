// Launchkey Drum-layout pad lights (DAW mode): each pad mapped to a drum lane
// shows the lane's colour, dim when the lane is muted (or another is soloed);
// pads with no lane stay dark. Every hit of a lane, from a pad or the drum
// sequencer, blinks its pad white.
// LEDs: Note On on channel 10 (0x99) = static colour, velocity = palette index
// (measured on Raiden 2026-12-10; channel 11 (0x9A) would flash continuously,
// one beat per period, so the hit blink is a short static white instead).
import {DRUM_LANE_IDS} from './drum-step-sequencer.js?v=0.105.1+20261212T123642685Z';
import {LANE_COLOURS,PLAYHEAD_ON} from './launchkey-pad-sequencer.js?v=0.105.1+20261212T123642685Z';

export const DRUM_STATIC_LED=0x99;
/** Drum-layout pad notes: top row 40–43, 48–51; bottom row 36–39, 44–47. */
export const DRUM_PAD_NOTES=Object.freeze([40,41,42,43,48,49,50,51,36,37,38,39,44,45,46,47]);
export const HIT_BLINK_MS=90;

/** Pad note → colour for every Drum-layout pad, from a note → lane map (profile drumNotes). */
export function drumPadColours({drumNotes,isAudible=()=>true,lit=new Set()}){
 const colours=new Map();
 for(const note of DRUM_PAD_NOTES){
  const lane=drumNotes?.[note];
  if(!lane||!DRUM_LANE_IDS.includes(lane)){colours.set(note,0);continue}
  if(lit.has(lane)){colours.set(note,PLAYHEAD_ON);continue}
  colours.set(note,isAudible(lane)?LANE_COLOURS[lane].on:LANE_COLOURS[lane].off);
 }
 return colours;
}

/**
 * @param {object} options
 * @param {(bytes:number[])=>void} options.send DAW Out
 * @param {()=>Record<number,string>|null} options.getDrumNotes the profile's pad note → lane map
 * @param {(lane:string)=>boolean} [options.isAudible] false for a muted lane, or one silenced by a solo
 * @param {(fn:()=>void)=>(()=>void)} [options.subscribe] mute/solo changes (transport.subscribe)
 * @param {(fn:()=>void,ms:number)=>any} [options.setTimer]
 * @param {(id:any)=>void} [options.clearTimer]
 */
export function createDrumPadLights({send,getDrumNotes,isAudible=()=>true,subscribe=()=>()=>{},
 setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id)}){
 let active=false,unsubscribe=null;
 let sent=new Map();
 const lit=new Set(),timers=new Map();
 function render(){
  if(!active)return 0;
  let count=0;
  for(const [note,colour] of drumPadColours({drumNotes:getDrumNotes(),isAudible,lit})){
   if(sent.get(note)===colour)continue;
   sent.set(note,colour);
   send([DRUM_STATIC_LED,note,colour]);
   count++;
  }
  return count;
 }
 function clearBlinks(){
  for(const id of timers.values())clearTimer(id);
  timers.clear();lit.clear();
 }
 return {
  get active(){return active},
  /** On while DAW mode is on and the pads are in the Drum layout; repaints every pad on entry. */
  setActive(next){
   next=Boolean(next);
   if(next===active)return;
   active=next;
   clearBlinks();
   sent=new Map();
   unsubscribe?.();
   unsubscribe=active?subscribe(()=>render()):null;
   if(active)render();
  },
  render,
  /** A lane played: its pad shows white for HIT_BLINK_MS, then its colour again. */
  hit(lane){
   if(!active||!DRUM_LANE_IDS.includes(lane))return false;
   if(timers.has(lane))clearTimer(timers.get(lane));
   lit.add(lane);
   render();
   timers.set(lane,setTimer(()=>{timers.delete(lane);lit.delete(lane);render()},HIT_BLINK_MS));
   return true;
  }
 };
}
