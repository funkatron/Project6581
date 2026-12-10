import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPadSequencer,stepForNote,noteForStep,padColours,LANE_COLOURS,PLAYHEAD_ON,PLAYHEAD_OFF} from '../src/launchkey-pad-sequencer.js';
import {defaultFactoryDrumGrid} from '../src/drum-step-sequencer.js';

test('Session pads map to steps: top row 1–8, bottom row 9–16',()=>{
 assert.deepEqual([96,103,112,119].map(stepForNote),[0,7,8,15]);
 assert.deepEqual([95,104,111,120,40].map(stepForNote),[-1,-1,-1,-1,-1]);
 for(let step=0;step<16;step++)assert.equal(stepForNote(noteForStep(step)),step);
});

test('pad colours: lane colour on, darker shade off, white playhead, a muted lane dark',()=>{
 const row=[true,false,true,...new Array(13).fill(false)];
 const red=LANE_COLOURS.kick;
 assert.deepEqual(padColours({row,lane:'kick'}).slice(0,4),[red.on,red.off,red.on,red.off]);
 assert.deepEqual(padColours({row,lane:'kick',playhead:0}).slice(0,2),[PLAYHEAD_ON,red.off]);
 assert.equal(padColours({row,lane:'kick',playhead:1})[1],PLAYHEAD_OFF);
 assert.deepEqual(padColours({row,lane:'kick',muted:true}).slice(0,3),[red.off,0,red.off]);
});

function rig(){
 const grid=defaultFactoryDrumGrid();
 const sent=[],toggles=[],lanes=[],listeners=new Set();
 let audible=true;
 const seq=createPadSequencer({send:b=>sent.push(b),getGrid:()=>grid,isAudible:()=>audible,
  toggleStep:(lane,step)=>{toggles.push([lane,step]);const row=grid[['kick','sn','ch','oh'].indexOf(lane)];row[step]=!row[step]},
  onLane:l=>lanes.push(l),subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn)}});
 const change=()=>{for(const fn of listeners)fn()};
 return {grid,sent,toggles,lanes,listeners,change,seq,mute:on=>{audible=!on;change()}};
}

test('entering step mode lights all 16 pads for Kick; then only changed pads are sent',()=>{
 const r=rig();
 r.seq.render();
 assert.equal(r.sent.length,0,'inactive: nothing');
 r.seq.setActive(true);
 assert.equal(r.sent.length,16);
 assert.deepEqual(r.sent[0],[0x90,96,LANE_COLOURS.kick.on],'factory kick on step 1');
 assert.deepEqual(r.sent[3],[0x90,99,LANE_COLOURS.kick.off]);
 assert.deepEqual(r.lanes,['kick']);
 r.sent.length=0;
 r.seq.setPlayhead(3);
 assert.deepEqual(r.sent,[[0x90,99,PLAYHEAD_OFF]]);
 r.seq.setPlayhead(4);
 assert.deepEqual(r.sent.slice(1),[[0x90,99,LANE_COLOURS.kick.off],[0x90,100,PLAYHEAD_OFF]]);
});

test('a pad press toggles its step in the selected lane; release does nothing',()=>{
 const r=rig();
 r.seq.setActive(true);r.sent.length=0;
 assert.equal(r.seq.pad(113,100),true);// step 10
 assert.equal(r.seq.pad(113,0),false);
 assert.deepEqual(r.toggles,[['kick',9]]);
 assert.deepEqual(r.sent,[[0x90,113,LANE_COLOURS.kick.on]]);
 r.seq.setActive(false);
 assert.equal(r.seq.pad(113,100),false,'not in step mode');
});

test('pads ▲ ▼ change lane (Kick → Snare → Closed hat → Open hat) and repaint',()=>{
 const r=rig();
 r.seq.setActive(true);
 assert.equal(r.seq.stepLane(-1),false,'already the first lane');
 r.sent.length=0;
 r.seq.stepLane(1);
 assert.equal(r.seq.lane,'sn');
 assert.deepEqual(r.sent.find(m=>m[1]===100),[0x90,100,LANE_COLOURS.sn.on],'factory snare on step 5');
 r.seq.stepLane(1);r.seq.stepLane(1);
 assert.equal(r.seq.stepLane(1),false);
 assert.deepEqual(r.lanes,['kick','sn','ch','oh']);
 r.seq.pad(96,127);
 assert.deepEqual(r.toggles.at(-1),['oh',0]);
});

test('while active, transport changes repaint the pads (edits on screen, mutes); leaving unsubscribes',()=>{
 const r=rig();
 assert.equal(r.listeners.size,0,'no listener until step mode');
 r.seq.setActive(true);r.sent.length=0;
 assert.equal(r.listeners.size,1);
 r.grid[0][3]=true;r.change();// tapped on screen (step 4)
 assert.deepEqual(r.sent,[[0x90,99,LANE_COLOURS.kick.on]]);
 r.change();
 assert.equal(r.sent.length,1,'no change, nothing sent');
 r.mute(true);
 assert.ok(r.sent.length>1&&r.sent.slice(1).every(m=>m[2]===LANE_COLOURS.kick.off||m[2]===0));
 r.seq.setActive(false);
 assert.equal(r.listeners.size,0);
 assert.deepEqual(r.lanes.at(-1),null);
});

test('the studio wires step mode to the Session pad layout, ▲ ▼ and the DRUMS grid',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(studio,/midiPadSequencer\?\.setActive\(state\.active&&state\.padMode==='session'\)/);
 assert.match(studio,/toggleStep:\(lane,step\)=>document\.querySelector\('\.drum-cell\[data-lane="'\+lane\+'"\]\[data-step="'\+step\+'"\]'\)\?\.click\(\)/);
 assert.match(studio,/for\(const \[action,delta\] of \[\['lane-prev',-1\],\['lane-next',1\]\]\)\{\n midiButtons\[action\]=\(\)=>\{\n  if\(!midiPadSequencer\.active\)return;\n  if\(midiPadSequencer\.stepLane\(delta\)\)announceStatus\('Pads edit: '\+LANE_LABELS\[midiPadSequencer\.lane\]\);/);
 assert.doesNotMatch(studio,/patch\(\);return/,'▲ ▼ never change the patch');
 assert.match(studio,/subscribe:fn=>transport\.subscribe\(fn\),/);
 assert.match(studio,/onStep:index=>\{drumPanelUi\.setActiveStep\(index\);midiPadSequencer\?\.setPlayhead\(index\)\}/);
 assert.match(readFileSync(new URL('../src/ui2/pages.css',import.meta.url),'utf8'),/\[data-pad-lane="kick"\] \.drum-cell\[data-lane="kick"\]/);
});
