// Synth notes on time on rested voices (synthVoices in src/residfp-worklet.js), and with
// dist/residfp.wasm the rendered timing of live notes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {loadWorklet} from '../scripts/drum-sequence-node-render.mjs';
import {measureNoteTiming,LIVE_TIMING_CASES} from '../scripts/synth-note-timing.mjs';
import {hitOnTime} from '../scripts/drum-hit-timing.mjs';

const RATE=48000,BLOCK=128,SAW=0x20;
function setup(){
 const {node,scope}=loadWorklet({sampleRate:RATE});
 const writes=[];
 const engine={sid_write:(register,value)=>writes.push([register,value]),sid_init:()=>1,sid_reset(){}};
 const e=node.synthVoices(node.trackReleases(engine));
 return {e,writes,at(ms){scope.currentFrame=Math.ceil(ms*RATE/1000/BLOCK)*BLOCK;node.runSynthVoices()},
  nextBlock(){scope.currentFrame+=BLOCK;node.runSynthVoices()}};
}
const reg=(voice,offset)=>Math.floor(voice/3)*0x20+voice%3*7+offset;
/** A note as SidRegisters.noteOn writes it. */
function noteOn(e,voice,{ad=0x28,sr=0x84}={}){
 e.sid_write(reg(voice,0),0x34);e.sid_write(reg(voice,1),0x12);
 e.sid_write(reg(voice,5),ad);e.sid_write(reg(voice,6),sr);
 e.sid_write(reg(voice,4),SAW);e.sid_write(reg(voice,4),SAW|1);
}
const noteOff=(e,voice)=>e.sid_write(reg(voice,4),SAW);
/** What the engine's envelope registers hold when the gate opens or closes, and at the end. */
function envelopes(writes,voice){
 const held={5:0,6:0},gates=[];let gate=0;
 for(const [register,value] of writes){
  const offset=register-reg(voice,0);
  if(offset===5||offset===6)held[offset]=value;
  if(offset===4&&(value&1)!==gate){gate=value&1;gates.push([gate?'on':'off',held[5],held[6]])}
 }
 return {gates,now:[held[5],held[6]]};
}

test('the gate opens with decay = attack and sustain 15; the real AD and SR follow one block later',()=>{
 for(const voice of [0,4,8]){
  const {e,writes,at,nextBlock}=setup();
  at(100);noteOn(e,voice);
  assert.deepEqual(envelopes(writes,voice),{gates:[['on',0x22,0xf4]],now:[0x22,0xf4]});
  at(100);
  assert.deepEqual(envelopes(writes,voice).now,[0x22,0xf4],'not in the block of the gate');
  nextBlock();
  assert.deepEqual(envelopes(writes,voice).now,[0x28,0x84]);
  const sent=writes.length;nextBlock();
  assert.equal(writes.length,sent,'once');
 }
});

test('a note let go in the block it started in releases with its own envelope',()=>{
 const {e,writes,nextBlock}=setup();
 noteOn(e,2);noteOff(e,2);
 assert.deepEqual(envelopes(writes,2).gates,[['on',0x22,0xf4],['off',0x28,0x84]]);
 const sent=writes.length;nextBlock();
 assert.equal(writes.length,sent);
});

test('envelope changes reach a held note, also one made in the block of its gate',()=>{
 const {e,writes,nextBlock}=setup();
 noteOn(e,1);e.sid_write(reg(1,6),0xa6);
 assert.deepEqual(envelopes(writes,1).now,[0x22,0xf4]);
 nextBlock();
 assert.deepEqual(envelopes(writes,1).now,[0x28,0xa6]);
 e.sid_write(reg(1,5),0x39);
 assert.deepEqual(envelopes(writes,1).now,[0x39,0xa6]);
});

test('a voice rests at AD and SR 0 once its release has ended, and the next note gets its own envelope',()=>{
 const {e,writes,at}=setup();
 at(10);noteOn(e,3);at(200);noteOff(e,3);// release 4: 114 ms
 at(310);
 assert.deepEqual(envelopes(writes,3).now,[0x28,0x84],'still releasing');
 at(400);
 assert.deepEqual(envelopes(writes,3).now,[0,0]);
 // A patch change must not wake it.
 e.sid_write(reg(3,5),0x5a);e.sid_write(reg(3,6),0xc9);
 assert.deepEqual(envelopes(writes,3).now,[0,0]);
 noteOn(e,3,{ad:0x5a,sr:0xc9});at(500);
 assert.deepEqual(envelopes(writes,3).now,[0x5a,0xc9]);
});

test('a longer release set during the release is played to its end',()=>{
 const {e,writes,at}=setup();
 noteOn(e,0);at(100);noteOff(e,0);
 at(150);e.sid_write(reg(0,6),0x89);// release 9: 750 ms
 at(600);
 assert.deepEqual(envelopes(writes,0).now,[0x28,0x89]);
 at(1200);
 assert.deepEqual(envelopes(writes,0).now,[0,0]);
});

test('a new note during the release keeps the voice from resting while it is held',()=>{
 const {e,writes,at}=setup();
 noteOn(e,0);at(100);noteOff(e,0);at(120);noteOn(e,0);
 at(2000);
 assert.deepEqual(envelopes(writes,0).now,[0x28,0x84]);
});

test('drum SIDs, filter registers and wave changes under an open gate pass unchanged',()=>{
 const {e,writes,nextBlock}=setup();
 const passed=[[0x65,0x08],[0x66,0x02],[0x64,0x81],[0x15,3],[0x18,0x1f],[0x37,0xf1],[0x59,128]];
 for(const [register,value] of passed)e.sid_write(register,value);
 assert.deepEqual(writes,passed);
 noteOn(e,0);nextBlock();writes.length=0;
 e.sid_write(reg(0,4),0x41);
 assert.deepEqual(writes,[[reg(0,4),0x41]]);
});

test('sid_init and sid_reset forget what was playing',()=>{
 for(const restart of ['sid_init','sid_reset']){
  const {e,writes,at}=setup();
  noteOn(e,0);noteOn(e,1);noteOff(e,1);
  e[restart](6581,RATE);writes.length=0;
  at(2000);
  assert.deepEqual(writes,[]);
  noteOn(e,0);
  assert.deepEqual(envelopes(writes,0).gates,[['on',0x22,0xf4]]);
 }
});

// ── Rendered: the real processor and engine (skipped without the WASM) ──
const wasmPath=new URL('../dist/residfp.wasm',import.meta.url);
const skip=!existsSync(wasmPath)&&'needs dist/residfp.wasm';
for(const {id,...options} of LIVE_TIMING_CASES){
 test('rendered: live notes on a rested voice start at once: '+id,{skip},async()=>{
  const onsets=await measureNoteTiming({wasmBytes:readFileSync(wasmPath),...options});
  // Before synthVoices 19 or 20 of these 20 notes were about 33 ms late.
  assert.equal(onsets.length,options.notes);
  assert.deepEqual(onsets.filter(onset=>!hitOnTime(onset)),[]);
 });
}
