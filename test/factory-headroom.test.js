// Headroom (Edward, 2026-12-20): no factory drum kit peaks above -6 dBFS before the effects, and
// the kits match each other in loudness (Edward, 2026-12-22). Measured on the engine's stems
// (the keys + drums the FX read), after the engine has settled: the start-up pop is a separate
// issue.
//
// Since the level retune (agents/level-retune-plan.md, L2) the kits' figures are dBFS at the
// output guard, as the PRE-FX meter reads: what the engine renders plus PRE_FX_OFFSET_DB (the
// bus gain and the output trim that follow the stems). SID 1–3 at full tilt is still checked on
// the engine's own scale: nine voices are well over full scale at the output, and the output
// guard takes that.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {loadWorklet,pageMirrorMessages} from '../scripts/drum-sequence-node-render.mjs';
import {FACTORY_PRESETS,PRESET_DRUM_PARTS} from '../src/preset-library.js';
import {FACTORY_DRUM_KITS,KIT_LOUDNESS_DB} from '../src/drum-kits.js';
import {FACTORY_GROOVES} from '../src/drum-grooves-factory.js';
import {PRE_FX_OFFSET_DB} from '../src/fx-chains.js';

/** The highest a factory kit may peak, in dBFS at the output guard. */
export const FACTORY_PEAK_CEILING_DB=-6;
/** Trims move in 0.1 dB steps, so a peak can sit half a step either side of the ceiling. */
const PEAK_TOLERANCE_DB=0.05;
/** The highest SID 1–3 can peak with every voice at full level, in dB of the engine's full scale. */
const ENGINE_FULL_TILT_DB=-6;
const SR=48000,BLOCK=128,BPM=120,SETTLE_MS=1500;
const wasmPath=new URL('../dist/residfp.wasm',import.meta.url);
const skip=!existsSync(wasmPath)&&'needs dist/residfp.wasm';
const dbfs=value=>20*Math.log10(Math.max(value,1e-9));
/** A rendered stem level in dBFS at the output guard. */
const outputDbfs=value=>dbfs(value)+PRE_FX_OFFSET_DB;

/** Loads the engine and returns {post, run(ms) → peak and RMS of the mixed stems}. */
async function engine(){
 const {node,scope,post}=loadWorklet({sampleRate:SR});
 post({type:'load',bytes:readFileSync(wasmPath),model:6581});
 for(let i=0;i<400&&!node.exports;i++)await new Promise(resolve=>setTimeout(resolve,5));
 assert.ok(node.exports,'engine loaded');
 const outputs=[0,1,2].map(()=>[new Float32Array(BLOCK),new Float32Array(BLOCK)]);
 let frame=0;
 return {post,run(ms,{measure=true,trim=0}={}){
  const drumGain=10**(trim/20);
  let peak=0,squares=0,count=0;
  const end=frame+Math.ceil(ms*SR/1000/BLOCK)*BLOCK;
  for(;frame<end;frame+=BLOCK){
   scope.currentFrame=frame;node.process([],outputs);
   if(!measure)continue;
   const e=node.exports,memory=e.memory.buffer;
   const keys=new Float32Array(memory,e.sid_keys_pcm_ptr(),BLOCK*2),drums=new Float32Array(memory,e.sid_drums_pcm_ptr(),BLOCK*2);
   for(let i=0;i<BLOCK*2;i++){const value=keys[i]+drums[i]*drumGain;peak=Math.max(peak,Math.abs(value));squares+=value*value;count++}
  }
  return {peak,rms:Math.sqrt(squares/Math.max(count,1)),frame};
 }};
}

test('factory synth patches hold no per-SID gain, so the engine holds them under the ceiling',()=>{
 for(const preset of FACTORY_PRESETS){
  assert.equal(preset.settings.sound.engines.some(engine=>'outputBoostDb' in engine),false,preset.id);
  // Factory sounds leave the drums alone (drum kits plan K6), so loading one never changes the Drums trim.
  for(const part of PRESET_DRUM_PARTS)assert.ok(!preset.settings.parts.includes(part),preset.id+' leaves out '+part);
 }
});

test('rendered: SID 1–3 at full tilt peak at or under -6 dB of the engine\'s full scale',{skip},async()=>{
 // The loudest a patch can be: all nine voices on a full-volume pulse, filter off, all three SIDs panned hard left.
 const {post,run}=await engine();
 for(let chip=0;chip<3;chip++){
  post({type:'set-pan',chip,pan:-100});
  const base=chip*0x20;
  for(let voice=0;voice<3;voice++){
   const r=base+voice*7;
   for(const [offset,value] of [[0,0],[1,0x1c],[2,0],[3,8],[5,0x00],[6,0xf0],[4,0x41]])post({type:'write',register:r+offset,value});
  }
  post({type:'write',register:base+0x17,value:0});
  post({type:'write',register:base+0x18,value:0x0f});
 }
 run(SETTLE_MS,{measure:false});
 const {peak}=run(1000);
 assert.ok(peak>0.1,'the voices sound (peak '+dbfs(peak).toFixed(1)+' dB)');
 assert.ok(dbfs(peak)<=ENGINE_FULL_TILT_DB+PEAK_TOLERANCE_DB,'peak '+dbfs(peak).toFixed(2)+' dB');
});

/**
 * Peak and RMS of one kit playing `grid` for two bars, before the effects: after the kit's Drums trim,
 * applied to the drums stem as the Drums chain does (`set-chip-gain` rounds to whole dB).
 */
async function kitLevels(kit,sequence){
 const {post,run}=await engine();
 const {messages,engines,trim}=pageMirrorMessages({sequence:{rate:4,...sequence,sync:true,localBpm:BPM},bpm:BPM,kit});
 for(let chip=0;chip<engines.length;chip++){
  post({type:'set-chip-model',chip,model:engines[chip].model});
  post({type:'set-pan',chip,pan:0});
  post({type:'set-chip-gain',chip,gainDb:0});
 }
 for(const message of messages)post({type:'sequencer-mirror',...message});
 run(SETTLE_MS,{measure:false});
 post({type:'sequencer-shadow',source:'drum',action:'run',play:true,run:1,step:0,firstAt:SETTLE_MS/1000});
 // Two bars at the groove's rate (steps per beat), plus the tails.
 return run(2*16*60/BPM/(sequence.rate??4)*1000+700,{trim});
}

const T=true,F=false;
/** Every lane, overlapping: kick and hats together, snare on 2 and 4, open hat at the end. */
const ALL_LANES=[[T,F,F,F,F,F,F,T,T,F,F,F,F,F,F,F],[F,F,F,F,T,F,F,F,F,F,F,F,T,F,F,F],[T,F,T,F,T,F,T,F,T,F,T,F,T,F,T,F],[F,F,F,F,F,F,F,F,F,F,F,F,F,F,T,F]];

/** The quietest a lane may peak, played alone (dBFS at the output guard): the closed hats are the quietest, near -33. */
const LANE_PEAK_FLOOR_DB=-36;
for(const kit of FACTORY_DRUM_KITS){
 test(`rendered: every lane of the ${kit.name} kit is audible on its own`,{skip},async()=>{
  for(let lane=0;lane<4;lane++){
   const {peak}=await kitLevels(kit,{grid:ALL_LANES.map((row,i)=>i===lane?row:row.map(()=>false))});
   assert.ok(outputDbfs(peak)>=LANE_PEAK_FLOOR_DB,`lane ${lane}: peak ${outputDbfs(peak).toFixed(1)} dBFS`);
  }
 });
 const grooves=FACTORY_GROOVES.filter(groove=>groove.drumKit?.name===kit.name);
 test(`rendered: the ${kit.name} kit peaks at or under -6 dBFS and matches the others in loudness before the effects`,{skip},async()=>{
  for(const [label,sequence] of [['all lanes',{grid:ALL_LANES}],...grooves.map(groove=>[groove.name,groove.drumSequence])]){
   const {peak,rms}=await kitLevels(kit,sequence);
   assert.ok(outputDbfs(peak)>-40,`${label}: the kit sounds`);
   assert.ok(outputDbfs(peak)<=FACTORY_PEAK_CEILING_DB+PEAK_TOLERANCE_DB,`${label}: peak ${outputDbfs(peak).toFixed(2)} dBFS`);
   // The trim sets the kit's loudness; off by more: set the kit's trim again (src/drum-kits.js).
   if(sequence.grid===ALL_LANES)assert.ok(Math.abs(outputDbfs(rms)-KIT_LOUDNESS_DB)<=0.5,`${label}: RMS ${outputDbfs(rms).toFixed(1)} dBFS, trim ${kit.trim} dB`);
  }
 });
}

test('rendered: the Factory 6581 kick has a body: it still sounds 60 to 100 ms after the hit',{skip},async()=>{
 const {post,run}=await engine();
 const {messages,engines,trim}=pageMirrorMessages({sequence:{rate:4,sync:true,localBpm:BPM,grid:ALL_LANES.map((row,i)=>row.map((_,step)=>i===0&&step===0))},bpm:BPM,kit:FACTORY_DRUM_KITS.find(kit=>kit.id==='factory-6581')});
 for(let chip=0;chip<engines.length;chip++){
  post({type:'set-chip-model',chip,model:engines[chip].model});
  post({type:'set-pan',chip,pan:0});
  post({type:'set-chip-gain',chip,gainDb:0});
 }
 for(const message of messages)post({type:'sequencer-mirror',...message});
 run(SETTLE_MS,{measure:false});
 post({type:'sequencer-shadow',source:'drum',action:'run',play:true,run:1,step:0,firstAt:SETTLE_MS/1000});
 const hit=run(60,{trim}),body=run(40,{trim});
 assert.ok(dbfs(body.rms)>dbfs(hit.rms)-12,`hit ${outputDbfs(hit.rms).toFixed(1)}, body ${outputDbfs(body.rms).toFixed(1)} dBFS`);
});
