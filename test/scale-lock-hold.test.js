import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createKeyGesture} from '../src/keyboard-input.js';
import {createTransportState} from '../src/transport-state.js';

const C_MAJOR_LOCKED={tonic:0,id:'major',lock:true};

/** Keys played directly (both arps off), with the pitches that sound. */
function directKeys(scale){
 const transport=createTransportState();
 transport.set({scale});
 const sounding=[];
 const gesture=createKeyGesture({audioTiming:{},sidEventLog:{enabled:false,add(){}},getSidContext:()=>({state:'running'}),
  sidMusicalInputBlocked:()=>false,armSidResume(){},hasController:()=>true,countKeyPress(){},
  activeNotes:()=>transport.activeNotes(),arp:{timer:null},game:{timer:null},gameEnabled:()=>false,arpEnabled:()=>false,
  latchOn:()=>false,directOwned:new Map(),
  play:pitch=>sounding.push(pitch),
  stop:pitch=>{const i=sounding.indexOf(pitch);if(i>=0)sounding.splice(i,1)},
  restartGenerators(){},stopGenerators(){},gameRestart(){},arpStopVoice(){},arpNotes:()=>[],isSeqPreview:()=>false,
  performanceNote:note=>transport.resolveNote(note),$:()=>({textContent:''}),transport});
 return {gesture,transport,sounding};
}

test('scale lock: two keys on one pitch share a note, which ends with the last key, in either order',()=>{
 for(const [first,second] of [[60,61],[61,60]]){
  const {gesture,sounding}=directKeys(C_MAJOR_LOCKED);
  gesture.keyDown(60);gesture.keyDown(61);
  assert.deepEqual(sounding,[60]);
  gesture.keyUp(first);
  assert.deepEqual(sounding,[60],'the other key still holds it');
  gesture.keyUp(second);
  assert.deepEqual(sounding,[]);
 }
});

test('a held key keeps its pitch through a scale change, and letting go ends it',()=>{
 const {gesture,transport,sounding}=directKeys({tonic:0,id:'chromatic',lock:false});
 gesture.keyDown(60);gesture.keyDown(61);
 transport.set({scale:C_MAJOR_LOCKED});
 assert.deepEqual(sounding,[60,61]);
 gesture.keyUp(61);
 assert.deepEqual(sounding,[60],'its own note, although both keys now play C');
 gesture.keyDown(61);
 assert.deepEqual(sounding,[60],'pressed again it shares the C');
 gesture.keyUp(60);gesture.keyUp(61);
 assert.deepEqual(sounding,[]);
});
