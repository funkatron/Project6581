// MIDI clock: message parsing, tempo estimate and transport state.
//
// Pure: no Web MIDI, no audio, no DOM. The caller feeds each incoming message's
// bytes and its timestamp (event.timeStamp, the performance.now() clock, in
// milliseconds) to message(), and calls poll(now) now and then to notice a clock
// that stopped arriving. Nothing here is connected to the sequencers yet.
//
// MIDI clock in short: 0xF8 is sent 24 times per quarter note; 0xFA start (the
// next clock is the first tick of the song), 0xFB continue (carry on from the
// current position), 0xFC stop, 0xF2 song position (two data bytes, LSB then MSB,
// counted in sixteenth notes = 6 clocks each). Some devices send clock with no
// start or stop at all ("tempo only").

export const MIDI_CLOCK_TICKS_PER_QUARTER=24;
export const MIDI_CLOCK_TICKS_PER_SIXTEENTH=6;

const STATUS_SONG_POSITION=0xf2,STATUS_CLOCK=0xf8,STATUS_START=0xfa,STATUS_CONTINUE=0xfb,STATUS_STOP=0xfc;

/**
 * One clock or transport message, or null for anything else (notes, controllers,
 * active sensing 0xFE, reset 0xFF, an incomplete song position).
 * @param {ArrayLike<number>} bytes
 * @returns {{kind:'clock'|'start'|'continue'|'stop'}|{kind:'song-position',sixteenths:number}|null}
 */
export function parseMidiClockMessage(bytes){
 if(!bytes?.length)return null;
 const status=bytes[0];
 if(status===STATUS_CLOCK)return {kind:'clock'};
 if(status===STATUS_START)return {kind:'start'};
 if(status===STATUS_CONTINUE)return {kind:'continue'};
 if(status===STATUS_STOP)return {kind:'stop'};
 if(status===STATUS_SONG_POSITION){
  if(bytes[1]==null||bytes[2]==null)return null;
  return {kind:'song-position',sixteenths:(bytes[2]&0x7f)<<7|(bytes[1]&0x7f)};
 }
 return null;
}

function median(values){
 const sorted=[...values].sort((a,b)=>a-b);
 const middle=sorted.length>>1;
 return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;
}

/**
 * Tempo from the timestamps (milliseconds) of consecutive clocks.
 *
 * 1. The median gap is the typical gap. Gaps further than `reject` (a fraction,
 *    0.5 = 50 %) from it are outliers (a late USB packet and the short catch-up
 *    gap after it, or a pause) and are replaced by the median gap.
 * 2. A straight line is fitted (least squares) through clock number against the
 *    cleaned times. Its slope is the gap, so the tempo; its value at the newest
 *    clock is that clock's time with the jitter averaged out (`lastFitMs`).
 *
 * A line fit, not the median or the average gap: timestamps are often rounded to
 * whole milliseconds (at 120 BPM the gaps alternate 20 and 21 ms, and the median
 * says 21 ms = 119 BPM), and the average gap only looks at the first and last
 * timestamps, so their jitter goes straight into the tempo.
 *
 * @param {number[]} times
 * @returns {{bpm:number,intervalMs:number,jitterMs:number,lastFitMs:number,used:number,rejected:number}|null}
 */
export function estimateMidiClockTempo(times,{reject=0.5,minIntervals=1}={}){
 const stamps=(times||[]).filter(Number.isFinite);
 if(stamps.length<2||stamps.length-1<minIntervals)return null;
 const gaps=[];
 for(let i=1;i<stamps.length;i++)gaps.push(stamps[i]-stamps[i-1]);
 const positive=gaps.filter(ms=>ms>0);
 if(!positive.length)return null;
 const typical=median(positive);
 let rejected=0;
 const cleaned=[stamps[0]];
 for(const gap of gaps){
  const ok=gap>0&&Math.abs(gap-typical)<=typical*reject;
  if(!ok)rejected++;
  cleaned.push(cleaned[cleaned.length-1]+(ok?gap:typical));
 }
 if(gaps.length-rejected<minIntervals)return null;
 const count=cleaned.length,meanIndex=(count-1)/2;
 const meanTime=cleaned.reduce((sum,ms)=>sum+ms,0)/count;
 let covariance=0,spread=0;
 for(let i=0;i<count;i++){covariance+=(i-meanIndex)*(cleaned[i]-meanTime);spread+=(i-meanIndex)**2}
 const intervalMs=covariance/spread;
 if(!(intervalMs>0))return null;
 const start=meanTime-intervalMs*meanIndex;
 let squares=0;
 for(let i=0;i<count;i++)squares+=(cleaned[i]-(start+intervalMs*i))**2;
 // The cleaned times may have slid away from the real ones after an outlier; the
 // fitted newest clock is reported relative to the real newest timestamp.
 const lastFitMs=stamps[count-1]+(start+intervalMs*(count-1)-cleaned[count-1]);
 return {
  bpm:60000/(MIDI_CLOCK_TICKS_PER_QUARTER*intervalMs),
  intervalMs,
  jitterMs:Math.sqrt(squares/count),
  lastFitMs,
  used:gaps.length-rejected,
  rejected
 };
}

/**
 * Follows one clock source.
 *
 * message(bytes, at) returns what happened, or null when the bytes are not a clock
 * or transport message:
 *  - {kind:'tick', at, tick, quarter, running, bpm, resumed}: `tick` is the song
 *    position in clocks (0 = the first clock after start) while running, else null;
 *    `quarter` is true on each quarter note while running; `resumed` is true on the
 *    first clock after the clock was lost.
 *  - {kind:'start'|'continue'|'stop', at, tick}: `tick` is the position the next
 *    clock will have (start: 0), or where it stopped.
 *  - {kind:'song-position', at, sixteenths, tick}.
 * poll(now) returns {kind:'lost', at} once when no clock arrived for lostAfterMs
 * while one was expected (running, or a tempo-only source), else null. The tempo
 * is held while lost. Silence after an explicit stop is not a loss.
 *
 * @param {object} [options]
 * @param {number} [options.windowTicks] clocks the tempo is fitted over (96 = one 4/4 bar)
 * @param {number} [options.minTicks] gaps needed before a tempo is reported
 * @param {number} [options.lostAfterMs]
 * @param {number} [options.reject] see estimateMidiClockTempo
 */
export function createMidiClock({windowTicks=96,minTicks=6,lostAfterMs=500,reject=0.5}={}){
 // times[i] is the timestamp of a clock; consecutive entries are consecutive clocks.
 let times=[];
 let tempo=null;
 let running=false,transportSeen=false;
 let position=0;        // clocks: the position the next clock will take while running
 let lastTick=null;     // position of the newest clock while running
 let lastAt=null;
 let lost=false,lostCount=0,ticksSeen=0,rejected=0;
 let fitted=false;     // the tempo fit includes the newest clock

 function tick(at){
  let resumed=false;
  if(lost){lost=false;resumed=true;times=[]}
  // A gap as long as the loss threshold is a restart, not a slow clock.
  else if(lastAt!==null&&at-lastAt>lostAfterMs)times=[];
  times.push(at);
  if(times.length>windowTicks+1)times.shift();
  lastAt=at;
  ticksSeen++;
  const next=estimateMidiClockTempo(times,{reject,minIntervals:minTicks});
  if(next){tempo=next;rejected=next.rejected;fitted=true}
  else fitted=false;
  let at_tick=null;
  if(running){at_tick=position;lastTick=position;position++}
  return {
   kind:'tick',at,tick:at_tick,
   quarter:at_tick!==null&&at_tick%MIDI_CLOCK_TICKS_PER_QUARTER===0,
   running,bpm:tempo?.bpm??null,resumed
  };
 }

 const api={
  message(bytes,at){
   const parsed=parseMidiClockMessage(bytes);
   if(!parsed)return null;
   if(parsed.kind==='clock')return tick(at);
   if(parsed.kind==='start'){
    transportSeen=true;running=true;position=0;lastTick=null;
    return {kind:'start',at,tick:0};
   }
   if(parsed.kind==='continue'){
    transportSeen=true;running=true;
    return {kind:'continue',at,tick:position};
   }
   if(parsed.kind==='stop'){
    transportSeen=true;running=false;
    return {kind:'stop',at,tick:position};
   }
   position=parsed.sixteenths*MIDI_CLOCK_TICKS_PER_SIXTEENTH;
   lastTick=null;
   return {kind:'song-position',at,sixteenths:parsed.sixteenths,tick:position};
  },
  poll(now){
   if(lost||lastAt===null||now-lastAt<=lostAfterMs)return null;
   // After an explicit stop many sources stop sending clock: that is not a loss.
   if(transportSeen&&!running)return null;
   lost=true;lostCount++;
   return {kind:'lost',at:now};
  },
  /**
   * The newest clock's time with the jitter averaged out (the fitted line's value
   * at that clock). null until the tempo fit covers the newest clock.
   */
  smoothedTickTime(){
   return fitted&&!lost?tempo.lastFitMs:null;
  },
  /** present: a clock arrived within lostAfterMs of `now` (omit now to skip the age check). */
  snapshot(now=null){
   const fresh=lastAt!==null&&!lost&&(now===null||now-lastAt<=lostAfterMs);
   return {
    present:fresh,
    transport:transportSeen?(running?'running':'stopped'):'none',
    tempoOnly:!transportSeen&&ticksSeen>0,
    running,
    bpm:tempo?.bpm??null,
    intervalMs:tempo?.intervalMs??null,
    jitterMs:tempo?.jitterMs??null,
    tick:lastTick,
    position,
    sixteenth:Math.floor(position/MIDI_CLOCK_TICKS_PER_SIXTEENTH),
    lost,lostCount,ticksSeen,rejected,lastAt
   };
  },
  reset(){
   times=[];tempo=null;running=false;transportSeen=false;position=0;lastTick=null;lastAt=null;
   lost=false;lostCount=0;ticksSeen=0;rejected=0;fitted=false;
  }
 };
 return api;
}
