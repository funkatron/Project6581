import test from 'node:test';
import assert from 'node:assert/strict';
import {
 MIDI_CLOCK_TICKS_PER_QUARTER,
 parseMidiClockMessage,
 estimateMidiClockTempo,
 createMidiClock
} from '../src/midi-clock.js';

const CLOCK=[0xf8],START=[0xfa],CONTINUE=[0xfb],STOP=[0xfc];
const tickMs=bpm=>60000/(24*bpm);
const timesFromGaps=gaps=>gaps.reduce((times,gap)=>[...times,times.at(-1)+gap],[0]);
const near=(actual,expected,tolerance,label='')=>assert.ok(Math.abs(actual-expected)<=tolerance,`${label} ${actual} not within ${tolerance} of ${expected}`);

// Small seeded generator, so jitter tests are repeatable.
function seeded(seed){
 let state=seed>>>0;
 return ()=>{state=(state*1664525+1013904223)>>>0;return state/2**32};
}

/** Sends `count` clocks from `from` at `bpm`; warp(t, i) may bend each timestamp. Returns the events and the next time. */
function sendClocks(clock,{from=0,count,bpm,warp=t=>t}){
 const events=[];
 const step=tickMs(bpm);
 for(let i=0;i<count;i++)events.push(clock.message(CLOCK,warp(from+i*step,i)));
 return {events,next:from+count*step};
}

test('parseMidiClockMessage reads clock, transport and song position',()=>{
 assert.deepEqual(parseMidiClockMessage([0xf8]),{kind:'clock'});
 assert.deepEqual(parseMidiClockMessage([0xfa]),{kind:'start'});
 assert.deepEqual(parseMidiClockMessage([0xfb]),{kind:'continue'});
 assert.deepEqual(parseMidiClockMessage([0xfc]),{kind:'stop'});
 // LSB first, then MSB: 0x10 + (0x02 << 7) = 272 sixteenths.
 assert.deepEqual(parseMidiClockMessage([0xf2,0x10,0x02]),{kind:'song-position',sixteenths:272});
 assert.deepEqual(parseMidiClockMessage(new Uint8Array([0xf8])),{kind:'clock'});
});

test('parseMidiClockMessage ignores everything else',()=>{
 for(const bytes of [[0x90,60,100],[0xb0,1,64],[0xfe],[0xff],[0xf2,0x10],[0xf0,0x7e,0xf7],[],null,undefined]){
  assert.equal(parseMidiClockMessage(bytes),null);
 }
});

test('estimateMidiClockTempo: steady gaps give the exact tempo at 60, 120 and 200 BPM',()=>{
 for(const bpm of [60,120,200]){
  const result=estimateMidiClockTempo(timesFromGaps(Array(96).fill(tickMs(bpm))));
  near(result.bpm,bpm,1e-9,'bpm');
  near(result.jitterMs,0,1e-9,'jitter');
  assert.equal(result.used,96);
  assert.equal(result.rejected,0);
 }
});

test('estimateMidiClockTempo: whole-millisecond timestamps do not bias the tempo',()=>{
 // 120 BPM is 20.83 ms a clock: rounded timestamps give gaps of 20 and 21 ms.
 const times=Array.from({length:97},(_,i)=>Math.round(i*tickMs(120)));
 const gaps=times.slice(1).map((t,i)=>t-times[i]);
 assert.ok(gaps.every(ms=>ms===20||ms===21));
 near(estimateMidiClockTempo(times).bpm,120,0.1,'bpm');
});

test('estimateMidiClockTempo: gaps more than half a gap from the median are dropped',()=>{
 const gap=tickMs(120);
 const gaps=Array(48).fill(gap);
 gaps[10]=gap*1.9;gaps[11]=gap*0.1; // one late clock, then the catch-up
 const times=timesFromGaps(gaps);
 const result=estimateMidiClockTempo(times);
 near(result.bpm,120,1e-9,'bpm');
 // The newest clock was on time, so its fitted time is its timestamp.
 near(result.lastFitMs,times.at(-1),1e-6,'last fit');
 assert.equal(result.rejected,2);
 assert.equal(result.used,46);
});

test('estimateMidiClockTempo: nothing usable gives null',()=>{
 assert.equal(estimateMidiClockTempo([]),null);
 assert.equal(estimateMidiClockTempo([5]),null);
 assert.equal(estimateMidiClockTempo([5,5,5,NaN]),null);
 assert.equal(estimateMidiClockTempo([30,20,10]),null);
 assert.equal(estimateMidiClockTempo([0,20,41],{minIntervals:6}),null);
});

test('clock: no tempo until enough clocks arrived, then the right one',()=>{
 const clock=createMidiClock({minTicks:6});
 const {events}=sendClocks(clock,{count:30,bpm:120});
 // 6 gaps need 7 clocks.
 assert.equal(events[5].bpm,null);
 near(events[6].bpm,120,1e-6,'bpm');
 near(clock.snapshot().bpm,120,1e-6,'snapshot bpm');
 near(clock.snapshot().intervalMs,tickMs(120),1e-9,'interval');
});

test('clock: holds tempo within 0.5 BPM under ±2 ms jitter at 60, 120 and 200 BPM',()=>{
 for(const bpm of [60,120,200]){
  const random=seeded(bpm);
  const clock=createMidiClock();
  const {events}=sendClocks(clock,{count:24*16,bpm,warp:t=>t+(random()-0.5)*4});
  for(const event of events.slice(96))near(event.bpm,bpm,0.25,`bpm at ${bpm}`);
  assert.ok(clock.snapshot().jitterMs>0);
 }
});

test('clock: one late clock does not move the tempo',()=>{
 const clock=createMidiClock();
 const {events}=sendClocks(clock,{count:200,bpm:120,warp:(t,i)=>i===150?t+15:t});
 for(const event of events.slice(96))near(event.bpm,120,0.05,'bpm');
 assert.ok(clock.snapshot().rejected>=1);
});

test('clock: follows a tempo change within one window',()=>{
 const clock=createMidiClock({windowTicks:96});
 const first=sendClocks(clock,{count:200,bpm:100});
 near(first.events.at(-1).bpm,100,0.01,'before');
 const second=sendClocks(clock,{from:first.next,count:98,bpm:140});
 near(second.events.at(-1).bpm,140,0.01,'after one window');
 // Part-way through, the estimate is between the two.
 const midway=second.events[40].bpm;
 assert.ok(midway>100&&midway<140,`midway ${midway}`);
});

test('clock: follows a slow drift',()=>{
 const clock=createMidiClock();
 let at=0,last=null;
 // 120 → 126 BPM over 20 bars.
 for(let i=0;i<96*20;i++){
  const bpm=120+6*i/(96*20);
  last=clock.message(CLOCK,at);
  at+=tickMs(bpm);
 }
 near(last.bpm,126,0.5,'bpm at the end');
});

test('transport: start makes the next clock tick 0, with a quarter flag every 24 clocks',()=>{
 const clock=createMidiClock();
 // Clock before start: tempo is followed, no position.
 const idle=sendClocks(clock,{count:10,bpm:120});
 assert.ok(idle.events.every(event=>event.tick===null&&event.quarter===false&&event.running===false));
 assert.deepEqual(clock.message(START,idle.next),{kind:'start',at:idle.next,tick:0});
 const {events}=sendClocks(clock,{from:idle.next,count:60,bpm:120});
 assert.deepEqual(events.map(event=>event.tick),Array.from({length:60},(_,i)=>i));
 assert.deepEqual(events.filter(event=>event.quarter).map(event=>event.tick),[0,24,48]);
 assert.ok(events.every(event=>event.running));
 const snapshot=clock.snapshot();
 assert.equal(snapshot.transport,'running');
 assert.equal(snapshot.tick,59);
 assert.equal(snapshot.position,60);
 assert.equal(snapshot.sixteenth,10);
 assert.equal(snapshot.tempoOnly,false);
});

test('transport: stop holds the position, continue resumes it, start rewinds',()=>{
 const clock=createMidiClock();
 clock.message(START,0);
 const played=sendClocks(clock,{count:30,bpm:120});
 assert.deepEqual(clock.message(STOP,played.next),{kind:'stop',at:played.next,tick:30});
 // Many DAWs keep sending clock while stopped: tempo yes, position no.
 const stopped=sendClocks(clock,{from:played.next,count:12,bpm:120});
 assert.ok(stopped.events.every(event=>event.tick===null&&!event.running));
 assert.equal(clock.snapshot().transport,'stopped');
 assert.equal(clock.snapshot().position,30);
 assert.deepEqual(clock.message(CONTINUE,stopped.next),{kind:'continue',at:stopped.next,tick:30});
 const resumed=sendClocks(clock,{from:stopped.next,count:3,bpm:120});
 assert.deepEqual(resumed.events.map(event=>event.tick),[30,31,32]);
 clock.message(START,resumed.next);
 assert.equal(clock.message(CLOCK,resumed.next+1).tick,0);
});

test('transport: song position sets where continue resumes (6 clocks a sixteenth)',()=>{
 const clock=createMidiClock();
 clock.message(STOP,0);
 assert.deepEqual(clock.message([0xf2,8,0],1),{kind:'song-position',at:1,sixteenths:8,tick:48});
 clock.message(CONTINUE,2);
 const first=clock.message(CLOCK,3);
 assert.equal(first.tick,48);
 assert.equal(first.quarter,true);
 assert.equal(48%MIDI_CLOCK_TICKS_PER_QUARTER,0);
 assert.equal(clock.message(CLOCK,24).tick,49);
});

test('tempo-only source: clocks without start or stop report tempo and no position',()=>{
 const clock=createMidiClock();
 const {events,next}=sendClocks(clock,{count:60,bpm:97});
 const snapshot=clock.snapshot(next);
 assert.equal(snapshot.transport,'none');
 assert.equal(snapshot.tempoOnly,true);
 assert.equal(snapshot.present,true);
 assert.equal(snapshot.tick,null);
 near(snapshot.bpm,97,1e-6,'bpm');
 assert.ok(events.every(event=>event.tick===null));
});

test('lost clock: reported once after 500 ms of silence while running, tempo held',()=>{
 const clock=createMidiClock({lostAfterMs:500});
 clock.message(START,0);
 const {next}=sendClocks(clock,{count:48,bpm:120});
 const lastAt=next-tickMs(120);
 assert.equal(clock.poll(lastAt+499),null);
 assert.deepEqual(clock.poll(lastAt+501),{kind:'lost',at:lastAt+501});
 assert.equal(clock.poll(lastAt+900),null,'reported once');
 const snapshot=clock.snapshot(lastAt+900);
 assert.equal(snapshot.lost,true);
 assert.equal(snapshot.present,false);
 assert.equal(snapshot.lostCount,1);
 near(snapshot.bpm,120,1e-6,'held bpm');
});

test('lost clock: the first clock back is marked resumed and the gap does not poison the tempo',()=>{
 const clock=createMidiClock();
 clock.message(START,0);
 const before=sendClocks(clock,{count:48,bpm:120});
 clock.poll(before.next+2000);
 const after=sendClocks(clock,{from:before.next+3000,count:48,bpm:90});
 assert.equal(after.events[0].resumed,true);
 assert.ok(after.events.slice(1).every(event=>event.resumed===false));
 // Held at the old tempo until enough new clocks arrived, then the new tempo; never a blend with the gap.
 near(after.events[3].bpm,120,1e-6,'held');
 near(after.events.at(-1).bpm,90,1e-6,'new tempo');
 assert.equal(clock.snapshot().lost,false);
 assert.equal(clock.snapshot().lostCount,1);
 // Position carries on: a lost clock does not rewind the song.
 assert.equal(after.events[0].tick,48);
});

test('lost clock: a long gap nobody polled for is still not counted as a tempo',()=>{
 const clock=createMidiClock();
 const before=sendClocks(clock,{count:48,bpm:120});
 const after=sendClocks(clock,{from:before.next+5000,count:48,bpm:120});
 near(after.events.at(-1).bpm,120,1e-6,'bpm');
 assert.equal(clock.snapshot().rejected,0);
});

test('lost clock: silence after an explicit stop is not a loss',()=>{
 const clock=createMidiClock();
 clock.message(START,0);
 const {next}=sendClocks(clock,{count:48,bpm:120});
 clock.message(STOP,next);
 assert.equal(clock.poll(next+5000),null);
 const snapshot=clock.snapshot(next+5000);
 assert.equal(snapshot.lost,false);
 assert.equal(snapshot.lostCount,0);
 assert.equal(snapshot.present,false);
});

test('lost clock: a tempo-only source that goes quiet is a loss',()=>{
 const clock=createMidiClock();
 const {next}=sendClocks(clock,{count:48,bpm:120});
 assert.equal(clock.poll(next+1000)?.kind,'lost');
 assert.equal(clock.poll(0),null);
});

test('poll before any clock does nothing',()=>{
 const clock=createMidiClock();
 assert.equal(clock.poll(10000),null);
 assert.equal(clock.snapshot(10000).present,false);
 assert.equal(clock.snapshot().bpm,null);
 assert.equal(clock.smoothedTickTime(),null);
});

test('smoothedTickTime is closer to the true clock time than the raw timestamp under jitter',()=>{
 const random=seeded(7);
 const clock=createMidiClock();
 const step=tickMs(120);
 let rawError=0,smoothError=0,count=0;
 for(let i=0;i<24*16;i++){
  const truth=1000+i*step;
  const stamped=truth+(random()-0.5)*6;
  clock.message(CLOCK,stamped);
  if(i<96)continue;
  rawError+=Math.abs(stamped-truth);
  smoothError+=Math.abs(clock.smoothedTickTime()-truth);
  count++;
 }
 rawError/=count;smoothError/=count;
 assert.ok(smoothError<rawError/3,`smoothed ${smoothError.toFixed(3)} ms vs raw ${rawError.toFixed(3)} ms`);
});

test('messages that are not clock or transport return null and change nothing',()=>{
 const clock=createMidiClock();
 assert.equal(clock.message([0x90,60,100],5),null);
 assert.equal(clock.message([0xfe],6),null);
 assert.equal(clock.snapshot().ticksSeen,0);
 assert.equal(clock.snapshot().transport,'none');
 assert.equal(clock.snapshot().tempoOnly,false);
});

test('reset forgets everything',()=>{
 const clock=createMidiClock();
 clock.message(START,0);
 sendClocks(clock,{count:48,bpm:120});
 clock.reset();
 assert.deepEqual(clock.snapshot(),createMidiClock().snapshot());
});
