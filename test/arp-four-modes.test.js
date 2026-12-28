import test from 'node:test';
import assert from 'node:assert/strict';
import {createKeyGesture} from '../src/keyboard-input.js';
import {createTransportState} from '../src/transport-state.js';

function makeHarness({gameOn=false,arpOn=false,latch=false,seqPreview=false}={}){
 const arp={step:0,root:null,timer:null,last:null};
 const transport=createTransportState();
 transport.set({arp:{latch}});
 const generators={running:false};
 const directOwned=new Map();
 const calls={play:[],stop:[],restart:0,stopGen:0,gameRestart:0,arpStop:0};
 const dom={};
 const $=id=>dom[id]??{checked:false,value:'4'};
 const gesture=createKeyGesture({
  audioTiming:{},sidEventLog:{enabled:false,add:()=>{}},
  getSidContext:()=>({state:'running'}),sidMusicalInputBlocked:()=>false,
  armSidResume:()=>{},hasController:()=>true,countKeyPress:()=>{},
  activeNotes:()=>transport.activeNotes(),
  arp,generatorsRunning:()=>generators.running,
  gameEnabled:()=>gameOn,arpEnabled:()=>arpOn,directOwned,
  play:(n,src)=>calls.play.push([n,src??'keyboard']),stop:n=>calls.stop.push(n),
  restartGenerators:()=>{calls.restart++},
  stopGenerators:()=>{calls.stopGen++},
  gameRestart:()=>{calls.gameRestart++},
  arpStopVoice:()=>{calls.arpStop++},
  arpNotes:()=>transport.held,
  isSeqPreview:()=>seqPreview,
  performanceNote:note=>note,
  $,transport
 });
 return {gesture,arp,generators,calls,transport};
}

test('mode: both off plays and releases directly',()=>{
 const {gesture,calls}=makeHarness();
 gesture.keyDown(60);
 assert.deepEqual(calls.play,[[60,'keyboard']]);
 assert.equal(calls.restart,0);
 gesture.keyUp(60);
 assert.deepEqual(calls.stop,[60]);
});

test('mode: Game Arp only starts generators without direct play',()=>{
 const {gesture,calls}=makeHarness({gameOn:true});
 gesture.keyDown(60);
 assert.equal(calls.play.length,0);
 assert.equal(calls.restart,1);
 gesture.keyUp(60);
 assert.equal(calls.stopGen,1);
});

test('mode: Root Arp only starts generators without direct play',()=>{
 const {gesture,calls}=makeHarness({arpOn:true});
 gesture.keyDown(64);
 assert.equal(calls.play.length,0);
 assert.equal(calls.restart,1);
});

test('mode: both on defers sound to generator clocks',()=>{
 const {gesture,calls}=makeHarness({gameOn:true,arpOn:true});
 gesture.keyDown(60);
 gesture.keyDown(64);
 assert.equal(calls.play.length,0);
 assert.ok(calls.restart>=1,'restarts idle arp/game timers when adding keys');
});

test('mode: Game Arp only does not restart clocks on every additional key',()=>{
 const {gesture,generators,calls}=makeHarness({gameOn:true});
 gesture.keyDown(60);
 assert.equal(calls.restart,1);
 generators.running=true;
 gesture.keyDown(64);
 assert.equal(calls.restart,1);
});

test('mode: Game Arp only does not restart clocks when releasing one key of a chord',()=>{
 const {gesture,generators,calls}=makeHarness({gameOn:true});
 gesture.keyDown(60);
 gesture.keyDown(64);
 generators.running=true;
 calls.restart=0;
 gesture.keyUp(64);
 assert.equal(calls.restart,0);
 assert.equal(calls.gameRestart,0);
});

test('mode: last key release with latch off stops generator clocks',()=>{
 const {gesture,calls}=makeHarness({gameOn:true,arpOn:true});
 gesture.keyDown(60);
 gesture.keyUp(60);
 assert.equal(calls.stopGen,1);
});