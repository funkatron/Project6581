import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {velocityGain,scaledVolumeNibble,createSlotLevels} from '../src/velocity-level.js';
import {UnisonSidController} from '../src/unison-sid-controller.js';
import {createWorkletNoteController,createNoteControllerProxy} from '../src/worklet-note-controller.js';
import {createDefaultEngines} from '../src/sid-engines.js';
import {validatePresetSettings} from '../src/preset-library.js';
import {FACTORY_PRESETS} from '../src/preset-library.js';

const engines=createDefaultEngines(6581);
const settings=slot=>({...engines[Math.floor(slot/3)].voice});

test('velocity gain, volume nibble and slot levels',()=>{
 for(const amount of [0,0.5,1])assert.equal(velocityGain(127,amount),1,'127 is always full level');
 assert.equal(velocityGain(1,0),1,'amount 0 ignores velocity');
 assert.ok(Math.abs(velocityGain(1,1)-1/127)<1e-9);
 assert.ok(Math.abs(velocityGain(64,0.5)-(1-0.5*(1-64/127)))<1e-9);
 assert.equal(scaledVolumeNibble(15,1),15);
 assert.equal(scaledVolumeNibble(15,0.5),8);
 assert.equal(scaledVolumeNibble(15,0.01),1,'a soft note never mutes the SID');
 assert.equal(scaledVolumeNibble(0,0.5),0,'a muted patch stays muted');
 const levels=createSlotLevels();
 assert.equal(levels.level(0),null);
 levels.gate(0,0.5);levels.gate(1,0.9);levels.gate(3,0.2);
 assert.equal(levels.level(0),0.9,'the loudest gated voice wins');
 assert.equal(levels.level(1),0.2);
 levels.release(1);
 assert.equal(levels.level(0),0.5);
});

/** A controller logging register writes and level changes in order. */
function logged(options){
 const log=[];
 const c=new UnisonSidController((r,v)=>log.push(['write',r,v]),{...options,onChipLevel:(chip,level)=>log.push(['level',chip,level])});
 return {c,log,levels:()=>log.filter(e=>e[0]==='level').map(e=>[e[1],Math.round(e[2]*100)/100])};
}

test('mono: the SID level is sent before the note\'s first write; envelopes never change',()=>{
 const soft=logged({voiceCount:1,unisonCount:1,mode:'mono'});
 soft.c.noteOn(60,settings,{velocity:64});
 const full=logged({voiceCount:1,unisonCount:1,mode:'mono'});
 full.c.noteOn(60,settings,{velocity:127});
 assert.deepEqual(soft.log[0][0],'level','level first');
 assert.deepEqual(soft.levels(),[[0,0.5]]);
 assert.deepEqual(soft.log.filter(e=>e[0]==='write'),full.log.filter(e=>e[0]==='write'),'same register writes (envelope included)');
});

test('poly on one SID: the loudest held note wins; a release-all lets the next note set it',()=>{
 const {c,levels}=logged({voiceCount:3,unisonCount:1,mode:'poly'});
 c.noteOn(60,settings,{velocity:64});
 c.noteOn(64,settings,{velocity:127});
 c.noteOn(67,settings,{velocity:40});
 assert.deepEqual(levels(),[[0,0.5],[0,1]],'a softer third note does not lower the SID');
 c.noteOff(64);
 assert.deepEqual(levels(),[[0,0.5],[0,1]],'note-off never changes the level');
 c.noteOff(60);c.noteOff(67);
 c.noteOn(72,settings,{velocity:40});
 assert.deepEqual(levels().at(-1),[0,0.31]);
});

test('patch Velocity 0 % ignores velocity; panic returns a lowered SID to full level',()=>{
 const off=logged({voiceCount:1,unisonCount:1,mode:'mono',velocityAmount:0});
 off.c.noteOn(60,settings,{velocity:10});
 assert.deepEqual(off.levels(),[[0,1]]);
 const {c,levels}=logged({voiceCount:9,unisonCount:3,mode:'mono'});
 c.noteOn(60,settings,{velocity:64});
 c.panic();
 assert.deepEqual(levels(),[[0,0.5],[0,1]],'only the SID that was lowered');
 c.configure({velocityAmount:0.5});
 c.noteOn(60,settings,{velocity:1});
 assert.deepEqual(levels().at(-1),[0,0.5]);
});

test('drum chips never take a velocity level (their hits use the lane level)',()=>{
 const {c,levels}=logged({voiceCount:9,unisonCount:1,mode:'poly'});
 c.noteOn(36,settings,{chipMask:[3],layerChip:3,drumSlot:0,velocity:20});
 assert.deepEqual(levels(),[]);
});

test('worklet note control sends the same levels as the page controller',()=>{
 const options={voiceCount:3,unisonCount:1,mode:'poly'};
 const page=logged(options);
 const workletLevels=[];
 const worklet=createWorkletNoteController({write(){},setChipLevel:(chip,level)=>workletLevels.push([chip,Math.round(level*100)/100])});
 const proxy=createNoteControllerProxy(op=>worklet.apply(structuredClone(op)),{...options,liveGetter:settings});
 for(const [note,velocity] of [[60,64],[64,100],[67,20]]){
  page.c.noteOn(note,settings,{velocity});
  proxy.noteOn(note,settings,{velocity});
 }
 assert.deepEqual(workletLevels,page.levels());
});

function workletHarness(){
 let Processor;const writes=[];
 const scope=vm.createContext({AudioWorkletProcessor:class{port={postMessage(){}}},
  sampleRate:48000,currentFrame:0,registerProcessor(_name,constructor){Processor=constructor}});
 vm.runInContext(readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8'),scope);
 const processor=new Processor();
 processor.exports=processor.scaleVolume({sid_write:(reg,value)=>writes.push([reg,value]),sid_render:n=>n,
  sid_pcm_ptr:()=>0,sid_init:()=>1,sid_reset(){},memory:{buffer:new ArrayBuffer(4096)}});
 return {processor,writes,send:data=>processor.port.onmessage({data}),render:()=>processor.process([],[[new Float32Array(128)]])};
}

test('worklet volume scaler: SID 1–3 $D418 ramps to the level; mode bits kept; drums untouched',()=>{
 const h=workletHarness();
 const p=h.processor;
 const ramp=blocks=>{for(let i=0;i<blocks;i++)p.rampChipLevels()};
 p.setChipLevel(0,0.5);ramp(20);
 assert.deepEqual(h.writes,[],'no base volume yet: nothing to rewrite');
 p.exports.sid_write(0x18,0x1f);
 assert.deepEqual(h.writes.at(-1),[0x18,0x18],'lowpass kept, volume 15 → 8');
 p.setChipLevel(0,1);
 assert.deepEqual(h.writes.at(-1),[0x18,0x18],'no jump at the note-on: the ramp moves it');
 ramp(1);assert.equal(h.writes.at(-1)[1]&15,12,'up 4 steps in one block');
 ramp(1);assert.equal(h.writes.at(-1)[1]&15,15);
 h.writes.length=0;
 p.setChipLevel(0,1/15);
 for(let i=0;i<20;i++)p.rampChipLevels();
 const steps=h.writes.filter(([r])=>r===0x18).map(([,v])=>v&15);
 assert.deepEqual(steps,[14,13,12,11,10,9,8,7,6,5,4,3,2,1],'down one volume step per block: no big DC step on the 6581');
 p.setChipLevel(3,0.1);
 p.exports.sid_write(0x78,0x1f);
 assert.deepEqual(h.writes.at(-1),[0x78,0x1f],'drum SID volume is never scaled');
 p.exports.sid_write(0x04,0x41);
 assert.deepEqual(h.writes.at(-1),[0x04,0x41],'other registers pass through');
 p.setChipLevel(1,0.5);ramp(20);
 p.exports.sid_reset();
 p.exports.sid_write(0x38,0x1f);
 assert.deepEqual(h.writes.at(-1),[0x38,0x1f],'a reset returns every SID to full level');
});

test('a queued chip-level takes effect from the next block, ramping',()=>{
 const h=workletHarness();
 h.send({type:'writes',writes:[[0x18,0x1f],{type:'chip-level',chip:0,level:0.5},[0x04,0x41]]});
 h.render();
 assert.deepEqual(h.writes.filter(([reg])=>reg===0x18||reg===0x04).slice(0,2),[[0x18,0x1f],[0x04,0x41]],'the note plays first');
 for(let i=0;i<10;i++)h.render();
 assert.equal(h.writes.filter(([reg])=>reg===0x18).at(-1)[1]&15,8,'then ramps to the level');
});

test('patch velocity amount: saved 0–100, missing means 100',()=>{
 const settingsOf=preset=>JSON.parse(JSON.stringify(preset.settings));
 const base=settingsOf(FACTORY_PRESETS[0]);
 delete base.sound.instrument.velocity;
 assert.equal(validatePresetSettings(base).sound.instrument.velocity,100);
 base.sound.instrument.velocity=40;
 assert.equal(validatePresetSettings(base).sound.instrument.velocity,40);
 base.sound.instrument.velocity=140;
 assert.throws(()=>validatePresetSettings(base),RangeError);
});

test('a pad hit\'s velocity sets the drum SID output level, never its $D418 volume (worklet drums)',async()=>{
 const {createWorkletDrums}=await import('../src/worklet-drums.js');
 const {emptyMirror,applyMirrorMessage}=await import('../src/sequencer-mirror.js');
 const {pageMirrorMessages}=await import('../scripts/drum-sequence-node-render.mjs');
 const mirror=pageMirrorMessages({sequence:{},bpm:120}).messages.reduce(applyMirrorMessage,emptyMirror());
 const hit=velocity=>createWorkletDrums({sampleRate:48000}).audition('kick',mirror,0,{velocity});
 const volume=commands=>commands.filter(c=>c.type==='write'&&c.register===0x78).at(-1).value&15;
 const level=commands=>commands.find(c=>c.type==='chip-level');
 // Raiden 2026-12-11: a volume change per hit stepped the chip's DC (a click).
 assert.equal(volume(hit(40)),volume(hit(127)),'same $D418 volume at any velocity');
 assert.deepEqual(level(hit(127)),{type:'chip-level',chip:3,level:1});
 assert.ok(Math.abs(level(hit(40)).level-40/127)<1e-9);
 assert.equal(hit(40)[0].type,'chip-level','the level is set before the hit\'s writes');
});
