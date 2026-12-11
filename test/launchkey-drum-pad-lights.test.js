import test from 'node:test';
import assert from 'node:assert/strict';
import {createDrumPadLights,drumPadColours,DRUM_PAD_NOTES,DRUM_STATIC_LED,HIT_BLINK_MS} from '../src/launchkey-drum-pad-lights.js';
import {LANE_COLOURS,PLAYHEAD_ON} from '../src/launchkey-pad-sequencer.js';
import {profileForPort} from '../src/midi-controller-profiles.js';

const drumNotes=profileForPort('Launchkey MK3 37 LKMK3 MIDI In').drumNotes;

function harness({audible={}}={}){
 const sent=[],timers=[];
 let notify=null;
 const lights=createDrumPadLights({send:bytes=>sent.push(bytes),getDrumNotes:()=>drumNotes,
  isAudible:lane=>audible[lane]!==false,subscribe:fn=>{notify=fn;return ()=>{notify=null}},
  setTimer:(fn,ms)=>{timers.push({fn,ms});return timers.length-1},clearTimer:id=>{timers[id].fn=null}});
 const fire=()=>{for(const t of timers.splice(0))t.fn?.()};
 return {sent,lights,fire,notify:()=>notify?.()};
}
const colourOf=(sent,note)=>sent.filter(([,n])=>n===note).at(-1)?.[2];

test('every Drum-layout pad is painted on entry: lanes in their colours, the rest dark, on channel 10',()=>{
 const h=harness();
 h.lights.setActive(true);
 assert.equal(h.sent.length,16);
 assert.ok(h.sent.every(([status])=>status===DRUM_STATIC_LED));
 assert.deepEqual([...new Set(h.sent.map(([,note])=>note))].sort((a,b)=>a-b),[...DRUM_PAD_NOTES].sort((a,b)=>a-b));
 for(const [note,lane] of Object.entries(drumNotes))assert.equal(colourOf(h.sent,Number(note)),LANE_COLOURS[lane].on,lane);
 assert.equal(h.sent.filter(([,,colour])=>colour===0).length,16-Object.keys(drumNotes).length);
});

test('a hit blinks its pad white, then restores the lane colour; nothing is sent while inactive',()=>{
 const h=harness();
 assert.equal(h.lights.hit('kick'),false);
 assert.deepEqual(h.sent,[]);
 h.lights.setActive(true);h.sent.length=0;
 assert.equal(h.lights.hit('kick'),true);
 assert.deepEqual(h.sent,[[DRUM_STATIC_LED,40,PLAYHEAD_ON]],'only the kick pad changes');
 h.fire();
 assert.deepEqual(h.sent.at(-1),[DRUM_STATIC_LED,40,LANE_COLOURS.kick.on]);
 assert.equal(HIT_BLINK_MS>0,true);
});

test('a second hit during the blink restarts it; turning off cancels pending blinks',()=>{
 const h=harness();
 h.lights.setActive(true);
 h.lights.hit('ch');h.lights.hit('ch');
 h.sent.length=0;
 h.fire();
 assert.deepEqual(h.sent,[[DRUM_STATIC_LED,42,LANE_COLOURS.ch.on]],'one restore, from the second hit');
 h.lights.hit('oh');h.lights.setActive(false);h.sent.length=0;h.fire();
 assert.deepEqual(h.sent,[]);
});

test('a muted or solo-silenced lane is dim, repainted on mute/solo changes',()=>{
 const audible={};
 const h=harness({audible});
 h.lights.setActive(true);h.sent.length=0;
 audible.sn=false;h.notify();
 assert.deepEqual(h.sent,[[DRUM_STATIC_LED,41,LANE_COLOURS.sn.off]]);
 assert.equal(drumPadColours({drumNotes:null}).get(40),0,'no pad map: every pad dark');
});
