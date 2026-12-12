// MIDI clock as the tempo source: keeps the page's step clocks (grid-timer.js) on an
// incoming MIDI clock (midi-clock.js).
//
// Pure: no Web MIDI, no audio, no DOM. MIDI timestamps (event.timeStamp) and the
// grid timers are both on the performance.now() clock, so the clock sets the grid
// timers directly; the sequencers' own sync messages then carry each step to the
// audio worklet, as they do at the internal tempo.
//
// How a grid is kept on the clock:
//  - every clock message is counted: count = 0, 1, 2, …
//  - a reference {count, at, tickMs} is taken on the first clock that has a tempo and
//    then once per quarter note: `at` is that clock's time with the jitter averaged
//    out, tickMs the fitted gap between clocks. The time of clock c is
//    ref.at + (c − ref.count) × ref.tickMs + offset.
//  - a sequencer at `rate` steps per quarter note (1/16 = 4) has 24 / rate clocks per
//    step. Each followed grid has count0, the (fractional) count of its step 0; on
//    every new reference it is retimed to that place and to the new step length.
//  - a grid the player started is "adopted": count0 is chosen so its next step keeps
//    its time. A grid started by MIDI start or continue is "pinned": count0 is given.
//  - when the clock is lost, pauses for longer than lostAfterMs, or sends start, the
//    reference and every count0 are forgotten; the last tempo is held.

import {createMidiClock,MIDI_CLOCK_TICKS_PER_QUARTER} from './midi-clock.js?v=0.105.1+20261212T123642685Z';

export const TEMPO_SOURCE_KEY='project6581.tempo-source';
export const CLOCK_OFFSET_KEY='project6581.midi-clock-offset-ms';
export const TEMPO_SOURCES=Object.freeze(['internal','midi-clock']);
export const CLOCK_OFFSET_LIMIT_MS=50;
export const CLOCK_TRANSPORT_KEY='project6581.midi-clock-transport';

/** 'midi-clock' only when saved as that; anything else (or no storage) is 'internal'. */
export function readTempoSource(storage=globalThis.localStorage){
 try{return storage?.getItem(TEMPO_SOURCE_KEY)==='midi-clock'?'midi-clock':'internal'}
 catch{return 'internal'}
}
export function writeTempoSource(storage=globalThis.localStorage,value='internal'){
 const source=value==='midi-clock'?'midi-clock':'internal';
 try{storage?.setItem(TEMPO_SOURCE_KEY,source)}catch{/* private mode: not saved */}
 return source;
}
export function clampClockOffsetMs(value){
 const n=Number(value);
 if(!Number.isFinite(n))return 0;
 return Math.max(-CLOCK_OFFSET_LIMIT_MS,Math.min(CLOCK_OFFSET_LIMIT_MS,n));
}
/** Milliseconds added to every step (−50 … 50), to line up with a DAW's latency. */
export function readClockOffsetMs(storage=globalThis.localStorage){
 try{
  const raw=storage?.getItem(CLOCK_OFFSET_KEY);
  return raw===null||raw===undefined||raw===''?0:clampClockOffsetMs(raw);
 }catch{return 0}
}
export function writeClockOffsetMs(storage=globalThis.localStorage,value=0){
 const ms=clampClockOffsetMs(value);
 try{storage?.setItem(CLOCK_OFFSET_KEY,String(ms))}catch{/* private mode: not saved */}
 return ms;
}

/** Prefs → Follow start and stop: on unless saved as 'off'. */
export function readClockTransport(storage=globalThis.localStorage){
 try{return storage?.getItem(CLOCK_TRANSPORT_KEY)!=='off'}
 catch{return true}
}
export function writeClockTransport(storage=globalThis.localStorage,on=true){
 const value=on!==false;
 try{storage?.setItem(CLOCK_TRANSPORT_KEY,value?'on':'off')}catch{/* private mode: not saved */}
 return value;
}
/** The tempo LFOs, the delay and the header read: the clock's while it sets one, else the master BPM. */
export function effectiveMasterBpm(sliderBpm,clockBpm){
 return Number.isFinite(clockBpm)&&clockBpm>0?clockBpm:sliderBpm;
}
/** A tempo for display: whole numbers as they are, others to one decimal (127.5). */
export function formatBpm(bpm){
 return String(Math.round(Number(bpm)*10)/10);
}

/** One diagnostics line for the Audio timing panel, from a follower's snapshot(). */
export function formatMidiClock(snapshot){
 const label='Tempo source: ';
 if(!snapshot)return label+'internal';
 const clock=snapshot.ticksSeen
  ?(Number.isFinite(snapshot.bpm)?snapshot.bpm.toFixed(2)+' BPM':'no tempo yet')
   +(Number.isFinite(snapshot.jitterMs)?' · jitter '+snapshot.jitterMs.toFixed(2)+' ms':'')
   +' · transport '+(snapshot.tempoOnly?'none (tempo only)':snapshot.transport)
   +(snapshot.present?'':' · not arriving now')
   +' · re-anchored '+snapshot.reanchors+'× · lost '+snapshot.lostCount+'×'
   +(snapshot.port?' · port '+snapshot.port:'')
  :'no MIDI clock received';
 if(snapshot.source!=='midi-clock')return label+'internal'+(snapshot.ticksSeen?' (MIDI clock seen: '+clock+')':'');
 return label+'MIDI clock · '+clock+' · offset '+snapshot.offsetMs+' ms'
  +(snapshot.following.length?' · following: '+snapshot.following.join(', '):'');
}

/** MIDI clocks per sequencer step; rate is steps per quarter note (1/16 = 4 → 6 clocks). */
export function ticksPerStep(rate){
 const steps=Number(rate);
 if(!(steps>0))throw new RangeError('Invalid step rate');
 return MIDI_CLOCK_TICKS_PER_QUARTER/steps;
}

/**
 * @param {object} [options]
 * @param {ReturnType<typeof createMidiClock>} [options.clock]
 * @param {()=>boolean} [options.enabled] true when the tempo source is MIDI clock. While
 *   false the clock is still read (for diagnostics) but nothing is retimed, stepMs()
 *   is null and no transport callback fires.
 * @param {()=>number} [options.offsetMs]
 * @param {()=>boolean} [options.transport] false: MIDI start, continue and stop are ignored
 *   (the tempo is still followed)
 * @param {number} [options.lostAfterMs] a pause this long between clocks drops the reference
 * @param {(e:{count:number,at:number})=>void} [options.onStart] the first clock after MIDI start
 * @param {(e:{count:number,tick:number,tickMs:number|null,at:number})=>void} [options.onContinue]
 *   the first clock after MIDI continue; tick is the song position in clocks
 * @param {()=>void} [options.onStop]
 */
export function createMidiClockFollower({
 clock=createMidiClock(),enabled=()=>false,offsetMs=()=>0,transport=()=>true,lostAfterMs=500,
 onStart=null,onContinue=null,onStop=null
}={}){
 let count=-1,ref=null,tickMs=null,lastAt=null,pending=null,reanchors=0;
 const grids=new Map();// key → {timer, rate, count0}
 const offset=()=>clampClockOffsetMs(offsetMs());
 function forget(){
  ref=null;
  for(const grid of grids.values())grid.count0=null;
 }
 function place(grid){
  if(!ref||!enabled())return;
  const perStep=ticksPerStep(grid.rate);
  if(grid.count0===null){
   const next=grid.timer.peek();
   if(!next)return;
   grid.count0=ref.count+(next.at-offset()-ref.at)/ref.tickMs-next.n*perStep;
  }
  grid.timer.retime({ms:perStep*ref.tickMs,firstAt:ref.at+(grid.count0-ref.count)*ref.tickMs+offset()});
 }
 function onTick(event){
  if(event.resumed||(lastAt!==null&&event.at-lastAt>lostAfterMs))forget();
  lastAt=event.at;
  count++;
  const smoothed=clock.smoothedTickTime(),gap=clock.snapshot().intervalMs;
  if(smoothed!==null&&gap>0){
   tickMs=gap;
   if(!ref||event.quarter||count-ref.count>=MIDI_CLOCK_TICKS_PER_QUARTER){
    ref={count,at:smoothed,tickMs:gap};
    reanchors++;
    for(const grid of grids.values())place(grid);
   }
  }
  if(pending&&event.running){
   const kind=pending;
   pending=null;
   if(!enabled()||!transport())return;
   if(kind==='start')onStart?.({count,at:event.at});
   else onContinue?.({count,tick:event.tick,tickMs,at:event.at});
  }
 }
 return {
  /** One incoming MIDI message. True when it was a clock or transport message. */
  message(bytes,at){
   const event=clock.message(bytes,at);
   if(!event)return false;
   if(event.kind==='tick')onTick(event);
   else if(event.kind==='start'){forget();pending='start'}
   else if(event.kind==='continue')pending='continue';
   else if(event.kind==='stop'){
    pending=null;
    if(enabled()&&transport())onStop?.();
   }
   return true;
  },
  /** Call now and then (from a step callback): notices a clock that stopped arriving. */
  poll(now){
   const event=clock.poll(now);
   if(event)forget();
   return event;
  },
  /** One step at `rate` in milliseconds at the clock's tempo (held when the clock stops); null: use the internal tempo. */
  stepMs(rate){
   return enabled()&&tickMs!==null?ticksPerStep(rate)*tickMs:null;
  },
  /** The clock's tempo in BPM (held when the clock stops); null: use the master BPM. */
  bpm(){
   return enabled()&&tickMs!==null?60000/(MIDI_CLOCK_TICKS_PER_QUARTER*tickMs):null;
  },
  /** Another clock source: forget the reference and the transport state; the tempo is held. */
  reset(){
   clock.reset();
   forget();
   lastAt=null;
   pending=null;
  },
  /** Keeps a running grid timer on the clock from now on (adopted at its current phase). */
  follow(key,timer,rate){
   const grid={timer,rate,count0:null};
   grids.set(key,grid);
   place(grid);
  },
  /** Puts step 0 of a followed grid on clock `count0` (may be fractional). */
  pin(key,count0){
   const grid=grids.get(key);
   if(!grid||!Number.isFinite(count0))return false;
   grid.count0=count0;
   place(grid);
   return true;
  },
  release(key){grids.delete(key)},
  /** For diagnostics: the clock's snapshot plus what is following it. */
  snapshot(now=null){
   return {
    source:enabled()?'midi-clock':'internal',
    offsetMs:offset(),
    reanchors,
    following:enabled()?[...grids.keys()]:[],
    ...clock.snapshot(now)
   };
  }
 };
}
