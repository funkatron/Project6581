import test from 'node:test';
import assert from 'node:assert/strict';
import {createGridTimer} from '../src/grid-timer.js';
import {
 createMidiClockFollower,ticksPerStep,readTempoSource,writeTempoSource,readClockOffsetMs,writeClockOffsetMs,
 TEMPO_SOURCE_KEY,CLOCK_OFFSET_KEY,CLOCK_TRANSPORT_KEY,readClockTransport,writeClockTransport,effectiveMasterBpm,formatBpm
} from '../src/midi-clock-follow.js';
import {fakeClock} from './fixtures/fake-dom.mjs';

const CLOCK=[0xf8],START=[0xfa],CONTINUE=[0xfb],STOP=[0xfc];
const tickMs=bpm=>60000/bpm/24;
const near=(actual,expected,tolerance,label)=>
 assert.ok(Math.abs(actual-expected)<=tolerance,(label??'value')+' '+actual+' not within '+tolerance+' of '+expected);

/** A fake world: one page clock, a follower, and helpers to send MIDI clock on it. */
function world({enabled=true,offsetMs=0,transport=true,jitter=()=>0}={}){
 const clock=fakeClock();
 const events=[];
 const state={enabled,offsetMs,transport};
 const follower=createMidiClockFollower({
  enabled:()=>state.enabled,offsetMs:()=>state.offsetMs,transport:()=>state.transport,
  onStart:e=>events.push(['start',e.count,e.at]),
  onContinue:e=>events.push(['continue',e.count,e.tick]),
  onStop:()=>events.push(['stop'])
 });
 let next=0;// time of the next clock
 const sent=[];
 return {
  clock,follower,events,state,sent,
  send(bytes){follower.message(bytes,clock.now())},
  /** Sends `ticks` clocks, `gap` ms apart (plus jitter on the timestamp only). */
  run(ticks,bpm){
   const gap=tickMs(bpm);
   for(let i=0;i<ticks;i++){
    if(next>clock.now())clock.advance(next-clock.now());
    sent.push(next);
    follower.message(CLOCK,next+jitter());
    next+=gap;
   }
  },
  skip(ms){clock.advance(ms);next=clock.now()},
  grid({rate=4,ms=125,immediate=true}={}){
   const steps=[];
   const timer=createGridTimer(clock);
   timer.start({ms,immediate,onStep:step=>steps.push({n:step.n,at:clock.now()})});
   return {timer,steps,rate};
  }
 };
}

test('tempo source and offset are saved per machine, with safe defaults',()=>{
 const data=new Map();
 const storage={getItem:key=>data.has(key)?data.get(key):null,setItem:(key,value)=>data.set(key,String(value))};
 assert.equal(readTempoSource(storage),'internal');
 assert.equal(readClockOffsetMs(storage),0);
 assert.equal(writeTempoSource(storage,'midi-clock'),'midi-clock');
 assert.equal(data.get(TEMPO_SOURCE_KEY),'midi-clock');
 assert.equal(readTempoSource(storage),'midi-clock');
 assert.equal(writeTempoSource(storage,'nonsense'),'internal');
 assert.equal(writeClockOffsetMs(storage,80),50);
 assert.equal(data.get(CLOCK_OFFSET_KEY),'50');
 assert.equal(writeClockOffsetMs(storage,-12.5),-12.5);
 assert.equal(readClockOffsetMs(storage),-12.5);
 data.set(CLOCK_OFFSET_KEY,'abc');
 assert.equal(readClockOffsetMs(storage),0);
 const broken={getItem(){throw new Error('blocked')},setItem(){throw new Error('blocked')}};
 assert.equal(readTempoSource(broken),'internal');
 assert.equal(readClockOffsetMs(broken),0);
 assert.equal(readTempoSource(null),'internal');
});

test('clocks per step follow the rate',()=>{
 assert.equal(ticksPerStep(4),6);
 assert.equal(ticksPerStep(1),24);
 assert.equal(ticksPerStep(32),0.75);
 assert.throws(()=>ticksPerStep(0),RangeError);
});

test('step length comes from the clock once it has a tempo, and is held after stop and loss',()=>{
 const w=world();
 assert.equal(w.follower.stepMs(4),null);
 w.run(48,120);
 near(w.follower.stepMs(4),125,0.01,'1/16 at 120');
 near(w.follower.stepMs(1),500,0.05,'1/4 at 120');
 w.send(STOP);
 near(w.follower.stepMs(4),125,0.01,'held after stop');
 const lost=world();
 lost.run(48,120);
 lost.clock.advance(800);
 assert.equal(lost.follower.poll(lost.clock.now())?.kind,'lost');
 near(lost.follower.stepMs(4),125,0.01,'held after loss');
 assert.equal(lost.follower.snapshot(lost.clock.now()).lostCount,1);
});

test('a grid the player started is adopted at its phase and takes the clock tempo',()=>{
 const w=world();
 w.run(30,120);                              // tempo known; clocks at 0, 20.83, …
 w.clock.advance(7);                         // start off the clock grid
 const startedAt=w.clock.now();
 const grid=w.grid({ms:130});                // internal tempo a little slow
 w.follower.follow('drum',grid.timer,4);
 w.run(24*8,120);
 const times=grid.steps.map(step=>step.at);
 // Phase kept: the step already scheduled keeps its time; the clock tempo follows from there.
 near(times[1],startedAt+130,0.01,'second step');
 for(let n=2;n<times.length;n++)near(times[n]-times[n-1],125,0.5,'gap before step '+n);
 assert.ok(times.length>=15,'steps kept coming: '+times.length);
 assert.deepEqual(w.follower.snapshot().following,['drum']);
});

test('a pinned grid has step n on clock count0 + 6n, with clean and jittered clocks',()=>{
 for(const [label,jitter,tolerance] of [['clean',()=>0,0.01],['jitter',(()=>{let i=0;return()=>[1.7,-2,0.4,-1.1,2,-0.6][i++%6]})(),1]]){
  const w=world({jitter});
  w.run(24,120);
  const grid=w.grid();
  w.follower.follow('drum',grid.timer,4);
  w.follower.pin('drum',30);                 // step 0 on clock 30
  w.run(24*6,120);
  const steps=grid.steps.filter(step=>step.at>w.sent[30]-1);
  assert.ok(steps.length>=10,label+': '+steps.length+' steps');
  for(const step of steps){
   const count=Math.round((step.at-w.sent[30])/tickMs(120));
   assert.equal(count%6,0,label+': step at clock '+(30+count));
   near(step.at,w.sent[30+count],tolerance,label+' step on clock '+(30+count));
  }
 }
});

test('a tempo change is followed from the next quarter note; steps stay on the clocks',()=>{
 const w=world();
 w.send(START);
 w.run(1,120);
 const grid=w.grid();
 w.follower.follow('drum',grid.timer,4);
 w.follower.pin('drum',0);
 w.run(95,120);
 w.run(96*3,90);                             // three bars at 90: the tempo window has turned over
 near(w.follower.stepMs(4),166.667,0.05,'1/16 at 90');
 const late=grid.steps.slice(-4);
 for(let n=1;n<late.length;n++)near(late[n].at-late[n-1].at,166.667,0.5,'gap at 90');
 // Still on a clock: the last step sits on a multiple of 6 clocks from start.
 const index=w.sent.findIndex(at=>Math.abs(at-late.at(-1).at)<1);
 assert.ok(index>0&&index%6===0,'last step on clock '+index);
});

test('offset moves every step; it is clamped to ±50 ms',()=>{
 const w=world({offsetMs:20});
 w.run(24,120);
 const grid=w.grid();
 w.follower.follow('drum',grid.timer,4);
 w.follower.pin('drum',30);
 w.run(24*4,120);
 const step=grid.steps.at(-1);
 const count=Math.round((step.at-20-w.sent[30])/tickMs(120));
 near(step.at,w.sent[30+count]+20,0.01,'step 20 ms after its clock');
 assert.equal(w.follower.snapshot().offsetMs,20);
 w.state.offsetMs=400;
 assert.equal(w.follower.snapshot().offsetMs,50);
});

test('start fires on the first clock after it; continue reports the song position; stop fires at once',()=>{
 const w=world();
 w.run(12,120);
 w.send(START);
 assert.deepEqual(w.events,[]);
 w.run(1,120);
 assert.equal(w.events.length,1);
 assert.deepEqual(w.events[0].slice(0,2),['start',12]);
 w.run(30,120);
 w.send(STOP);
 assert.deepEqual(w.events.at(-1),['stop']);
 w.send([0xf2,8,0]);                         // song position: sixteenth 8 = clock 48
 w.send(CONTINUE);
 assert.equal(w.events.length,2);
 w.run(1,120);
 assert.deepEqual(w.events.at(-1),['continue',43,48]);
 // A stop before the next clock cancels a pending start.
 w.send(START);w.send(STOP);w.run(2,120);
 assert.deepEqual(w.events.slice(3).map(e=>e[0]),['stop']);
});

test('start and a lost clock drop the grid positions; grids are adopted again',()=>{
 const w=world();
 w.run(24,120);
 const grid=w.grid();
 w.follower.follow('drum',grid.timer,4);
 w.follower.pin('drum',30);
 w.run(48,120);
 const before=w.follower.snapshot().reanchors;
 w.skip(900);                                // the clock pauses; the grid free-runs at the held tempo
 const held=grid.steps.slice(-3);
 near(held[2].at-held[1].at,125,0.01,'held tempo while lost');
 w.run(60,120);                              // back, on a new phase
 assert.ok(w.follower.snapshot().reanchors>before);
 const after=grid.steps.slice(-3);
 near(after[2].at-after[1].at,125,0.5,'tempo after the clock returned');
});

test('a tempo-only clock re-anchors every 24 clocks',()=>{
 const w=world();
 w.run(24*4+8,120);
 const snapshot=w.follower.snapshot(w.clock.now());
 assert.equal(snapshot.tempoOnly,true);
 assert.equal(snapshot.transport,'none');
 // First reference on the 7th clock (6 gaps), then every 24.
 assert.equal(snapshot.reanchors,1+Math.floor((24*4+8-7)/24));
});

test('with the tempo source internal nothing is driven, but the clock is still read',()=>{
 const w=world({enabled:false});
 w.run(24,120);
 const grid=w.grid({ms:130});
 w.follower.follow('drum',grid.timer,4);
 assert.equal(w.follower.pin('drum',30),true);
 w.send(START);
 w.run(24*4,120);
 w.send(STOP);
 assert.equal(w.follower.stepMs(4),null);
 assert.deepEqual(w.events,[]);
 const times=grid.steps.map(step=>step.at);
 for(let n=1;n<times.length;n++)near(times[n]-times[n-1],130,1e-9,'internal gap');
 const snapshot=w.follower.snapshot(w.clock.now());
 assert.equal(snapshot.source,'internal');
 near(snapshot.bpm,120,0.05,'measured bpm');
 // Turned on later: the running grid is picked up on the next quarter note.
 w.state.enabled=true;
 w.run(60,120);
 const last=grid.steps.slice(-2);
 near(last[1].at-last[0].at,125,0.5,'gap once enabled');
 assert.equal(w.follower.snapshot().source,'midi-clock');
});

test('messages that are not clock or transport are not taken; released grids are left alone',()=>{
 const w=world();
 assert.equal(w.follower.message([0x90,60,100],0),false);
 assert.equal(w.follower.message(CLOCK,0),true);
 w.run(24,120);
 const grid=w.grid({ms:130});
 w.follower.follow('drum',grid.timer,4);
 w.follower.release('drum');
 assert.equal(w.follower.pin('drum',30),false);
 w.run(96*3,90);
 const last=grid.steps.slice(-2);
 near(last[1].at-last[0].at,125,0.01,'a released grid no longer follows tempo changes');
});

// Step A3c1: the clock's BPM for the master tempo, Follow start and stop, reset.
test('bpm(): the clock tempo while enabled, held after loss; null before a tempo or when internal',()=>{
 const w=world();
 assert.equal(w.follower.bpm(),null,'no clock yet');
 w.run(48,127.5);
 near(w.follower.bpm(),127.5,0.05,'bpm');
 w.skip(800);
 assert.equal(w.follower.poll(w.clock.now())?.kind,'lost');
 near(w.follower.bpm(),127.5,0.05,'held after loss');
 w.state.enabled=false;
 assert.equal(w.follower.bpm(),null,'internal');
});

test('Follow start and stop off: start, continue and stop are ignored; the tempo still drives the grids',()=>{
 const w=world({transport:false});
 w.run(24,120);
 const g=w.grid();
 w.follower.follow('drum',g.timer,4);
 w.send(START);w.run(2,120);
 w.send(STOP);
 w.send(CONTINUE);w.run(2,120);
 assert.deepEqual(w.events,[]);
 near(w.follower.stepMs(4),125,0.01,'stepMs');
 w.run(120,90);
 near(g.timer.ms,166.667,0.1,'the grid follows the new tempo');
 w.state.transport=true;
 w.send(STOP);
 assert.deepEqual(w.events,[['stop']],'on again: stop fires');
});

test('reset(): forgets the reference and a pending start, keeps the held tempo',()=>{
 const w=world();
 w.run(24,120);
 w.send(START);
 w.follower.reset();
 w.run(1,120);
 assert.deepEqual(w.events,[],'the start before the reset is dropped');
 near(w.follower.stepMs(4),125,0.01,'held');
 near(w.follower.bpm(),120,0.05,'held bpm');
 assert.equal(w.follower.snapshot(w.clock.now()).ticksSeen,1,'the clock starts again');
});

test('Follow start and stop is saved per machine, on by default',()=>{
 const data=new Map();
 const storage={getItem:key=>data.has(key)?data.get(key):null,setItem:(key,value)=>data.set(key,String(value))};
 assert.equal(readClockTransport(storage),true);
 assert.equal(writeClockTransport(storage,false),false);
 assert.equal(data.get(CLOCK_TRANSPORT_KEY),'off');
 assert.equal(readClockTransport(storage),false);
 assert.equal(writeClockTransport(storage,true),true);
 assert.equal(readClockTransport(storage),true);
 assert.equal(readClockTransport({getItem(){throw new Error('blocked')}}),true);
});

test('effective master BPM and its display form',()=>{
 assert.equal(effectiveMasterBpm(100,null),100);
 assert.equal(effectiveMasterBpm(100,127.5),127.5);
 assert.equal(effectiveMasterBpm(100,Number.NaN),100);
 assert.equal(effectiveMasterBpm(100,250),250,'outside the slider range: used as it is');
 assert.equal(formatBpm(120),'120');
 assert.equal(formatBpm(127.4999),'127.5');
 assert.equal(formatBpm(119.96),'120');
});
