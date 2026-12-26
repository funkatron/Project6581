import test from 'node:test';
import assert from 'node:assert/strict';
import {FACTORY_DRUM_KITS,factoryDrumKit,kitPatch,matchKit,validateKitDefinition} from '../src/drum-kits.js';
import {defaultPresetSettings} from '../src/preset-library.js';
import {defaultDrumsFxChain} from '../src/fx-chains.js';
import {renderDrumFixture,listFixtures} from '../scripts/drum-sequence-node-render.mjs';

const DRUM_CHIPS=[3,4,5];

function defaults(){
 const settings=defaultPresetSettings();
 return {
  drumKit:settings.performance.drumKit,
  engines:settings.sound.engines,
  drumBuses:settings.sound.drumBuses,
  drumLfos:settings.sound.drumLfos,
  fx:settings.sound.fx
 };
}

function factoryKitCopy(){
 return structuredClone(factoryDrumKit('factory-6581'));
}

test('every factory kit validates and has its own id and name',()=>{
 assert.ok(FACTORY_DRUM_KITS.length>=1);
 for(const kit of FACTORY_DRUM_KITS)assert.deepEqual(validateKitDefinition(structuredClone(kit)),kit);
 assert.equal(new Set(FACTORY_DRUM_KITS.map(kit=>kit.id)).size,FACTORY_DRUM_KITS.length);
 assert.equal(new Set(FACTORY_DRUM_KITS.map(kit=>kit.name)).size,FACTORY_DRUM_KITS.length);
});

test('Factory 6581 writes exactly the default patch drum settings',()=>{
 const patch=kitPatch(factoryDrumKit('factory-6581'));
 const d=defaults();
 assert.deepEqual(patch.drumKit,d.drumKit);
 assert.deepEqual(patch.engines,DRUM_CHIPS.map(chip=>({model:d.engines[chip].model,filter:d.engines[chip].filter})));
 assert.equal(patch.trim,d.fx.drums.trim,'the default Drums trim');
 assert.deepEqual(patch.engines.map(engine=>engine.filter),d.drumBuses.map(bus=>bus.filter),'bus filters and SID 4–6 filters agree');
 assert.deepEqual(patch.drumLfos,d.drumLfos);
});

test('the default patch matches Factory 6581, not edited',()=>{
 const d=defaults();
 assert.deepEqual(matchKit(d.drumKit,d.engines,d.drumLfos),{id:'factory-6581',edited:false});
 assert.deepEqual(matchKit(d.drumKit,DRUM_CHIPS.map(chip=>d.engines[chip]),d.drumLfos),{id:'factory-6581',edited:false},'three drum engines work too');
});

test('lane, model, filter, drum LFO and Drums trim changes mark the kit edited',()=>{
 const edits={
  'lane level':d=>{d.drumKit.lanes.kick.level=50},
  'lane sound':d=>{d.drumKit.lanes.sn.presetId='noise-clap'},
  'cutoff':d=>{d.engines[4].filter.cutoff+=100},
  'filter mode':d=>{d.engines[5].filter.mode='lowpass'},
  'model':d=>{d.engines[3].model=6581},
  'drum LFO':d=>{d.drumLfos[1].enabled=true},
  'Drums trim':d=>{d.fx.drums.trim=12}
 };
 for(const [label,edit] of Object.entries(edits)){
  const d=defaults();
  edit(d);
  assert.deepEqual(matchKit(d.drumKit,d.engines,d.drumLfos,undefined,d.fx.drums),{id:'factory-6581',edited:true},label);
 }
 const d=defaults();
 assert.deepEqual(matchKit(d.drumKit,d.engines,d.drumLfos,undefined,d.fx.drums),{id:'factory-6581',edited:false},'the default patch is not edited');
});

test('pan and the melodic SIDs do not count as kit edits',()=>{
 const d=defaults();
 d.engines[3].pan=-40;
 d.engines[5].pan=60;
 d.engines[0].filter.cutoff=200;
 d.engines[0].model=8580;
 assert.deepEqual(matchKit(d.drumKit,d.engines,d.drumLfos),{id:'factory-6581',edited:false});
});

test('a kit name that is not a factory kit matches nothing',()=>{
 const d=defaults();
 d.drumKit.name='My kit';
 assert.equal(matchKit(d.drumKit,d.engines,d.drumLfos),null);
});

test('a kit patch is a fresh copy: editing it leaves the factory kit alone',()=>{
 const patch=kitPatch(factoryDrumKit('factory-6581'));
 patch.drumKit.lanes.kick.level=1;
 patch.drumKit.lanes.kick.voice.pitchEnvelope.points[0].semitones=12;
 patch.engines[0].filter.cutoff=100;
 patch.drumLfos[0].depth=1;
 assert.deepEqual(kitPatch(factoryDrumKit('factory-6581')),kitPatch(factoryKitCopy()));
 assert.equal(factoryDrumKit('factory-6581').lanes.kick.level,100);
 assert.equal(factoryDrumKit('no-such-kit'),null);
});

test('invalid kits throw',()=>{
 const cases={
  'bad model':kit=>{kit.sids[0].model=6582},
  'bad old boost':kit=>{kit.sids[1].outputBoostDb=7},
  'bad trim':kit=>{kit.trim=40},
  'four SIDs':kit=>{kit.sids.push(structuredClone(kit.sids[0]))},
  'missing lane':kit=>{delete kit.lanes.oh},
  'missing LFO':kit=>{delete kit.sids[2].lfo},
  'bad LFO target':kit=>{kit.sids[0].lfo.target='detune'},
  'missing filter':kit=>{delete kit.sids[0].filter},
  'bad id':kit=>{kit.id='Factory 6581'},
  'no name':kit=>{kit.name=' '}
 };
 for(const [label,breakKit] of Object.entries(cases)){
  const kit=factoryKitCopy();
  breakKit(kit);
  assert.throws(()=>validateKitDefinition(kit),error=>error instanceof TypeError||error instanceof RangeError,label);
 }
});

// Stand-in for dist/residfp.wasm: a gated voice sounds a square wave, so the WAV
// changes if any drum lane, bus filter, model or gain differs.
function fakeWebAssembly(){
 const regs=new Uint8Array(6*32);
 const memory={buffer:new ArrayBuffer(1<<20)};
 let phase=0;
 const exports={
  memory,_initialize(){},sid_init:()=>1,sid_reset(){},sid_set_chip_model:()=>1,sid_set_pan(){},sid_set_chip_gain(){},
  sid_write(register,value){regs[register]=value},
  sid_pcm_ptr:()=>0,
  sid_render(frames){
   const pcm=new Int16Array(memory.buffer,0,frames*2);
   let sum=0;
   for(let i=0;i<regs.length;i++)sum=(sum+regs[i]*(i+1))&0x7fff;
   for(let i=0;i<frames;i++){phase++;const s=((phase>>4)&1?1:-1)*sum;pcm[i*2]=s;pcm[i*2+1]=s}
   return frames;
  }
 };
 return {instantiate:async()=>({instance:{exports}})};
}

test('the factory groove renders the same PCM with and without Factory 6581 applied',async()=>{
 const fixture=listFixtures(new Set(['kick-four-on-floor']))[0].data;
 const render=kit=>renderDrumFixture({wasmBytes:new Uint8Array(8),fixture,bpm:120,bars:1,WebAssemblyImpl:fakeWebAssembly(),kit});
 const before=await render(null);
 const after=await render(factoryDrumKit('factory-6581'));
 assert.deepEqual(before.errors,[]);
 assert.deepEqual(after.errors,[]);
 assert.ok(before.frames>0);
 assert.ok(Buffer.from(before.wav).equals(Buffer.from(after.wav)),'identical WAV');
 const edited=factoryKitCopy();
 edited.sids[0].filter.cutoff=200;
 const changed=await render(edited);
 assert.ok(!Buffer.from(before.wav).equals(Buffer.from(changed.wav)),'the render does follow the kit');
});

// ── K2: the four factory kits ───────────────────────────────────────────────
import {existsSync,readFileSync} from 'node:fs';
import {FACTORY_PRESETS} from '../src/preset-library.js';
import {DRUM_LANE_IDS,defaultDrumSequence} from '../src/drum-step-sequencer.js';
import {decodeWavMonoPcm} from '../src/drum-audio-analysis.js';
import {stepMilliseconds} from '../src/arp-composition.js';
import {SAMPLE_RATE} from '../scripts/drum-sequence-node-render.mjs';

test('factory kits: the four K2 kits, eight game and industrial kits, then Tracker',()=>{
 assert.deepEqual(FACTORY_DRUM_KITS.map(kit=>kit.id),['factory-6581','clean-8580','electro','percussion',
  'arcade-blaster','boss-fight','space-march','lofi-noise','factory-floor','power-station','scrapyard','glitch-bot','tracker','demo-scene']);
});

test('the Tracker kit plays wave steps on kick, snare and open hat; the kick holds its last step',()=>{
 const kit=FACTORY_DRUM_KITS.find(k=>k.id==='tracker');
 for(const id of ['kick','sn','oh'])assert.equal(kit.lanes[id].voice.waveSteps.enabled,true,id);
 assert.equal(kit.lanes.kick.voice.waveSteps.then,'hold');
 assert.equal(kit.lanes.kick.voice.pitchEnvelope.enabled,false,'no pitch envelope under the steps');
});

test('Demo Scene plays wave steps on every lane',()=>{
 const kit=FACTORY_DRUM_KITS.find(k=>k.id==='demo-scene');
 for(const id of DRUM_LANE_IDS)assert.equal(kit.lanes[id].voice.waveSteps.enabled,true,id);
});

test('the clap and flam lanes use gate gaps to retrigger inside one hit',()=>{
 for(const [kitId,lane] of [['power-station','sn'],['lofi-noise','sn'],['space-march','sn'],['boss-fight','sn']]){
  const voice=FACTORY_DRUM_KITS.find(k=>k.id===kitId).lanes[lane].voice;
  const used=voice.waveSteps.steps.slice(0,voice.waveSteps.count);
  assert.ok(used.some(step=>!step.gate)&&used.some(step=>step.gate),kitId+' '+lane);
 }
});

test('Arcade Blaster and Glitch Bot play wave steps; Glitch Bot steps carry the pitch alone',()=>{
 const kit=id=>FACTORY_DRUM_KITS.find(k=>k.id===id);
 for(const id of ['kick','sn'])assert.equal(kit('arcade-blaster').lanes[id].voice.waveSteps.enabled,true,'arcade '+id);
 for(const id of ['kick','sn','oh']){
  const voice=kit('glitch-bot').lanes[id].voice;
  assert.equal(voice.waveSteps.enabled,true,'glitch '+id);
  assert.equal(voice.pitchEnvelope.enabled,false,'glitch '+id+' has no pitch envelope under the steps');
 }
});

test('every kit lane plays a factory Drums sound and every drum SID is an 8580',()=>{
 for(const kit of FACTORY_DRUM_KITS){
  for(const id of DRUM_LANE_IDS){
   const preset=FACTORY_PRESETS.find(p=>p.id===kit.lanes[id].presetId);
   assert.equal(preset?.category,'Drums',kit.id+' '+id);
  }
  assert.deepEqual(kit.sids.map(sid=>sid.model),[8580,8580,8580],kit.id);
 }
});

// A lane's sound is its factory sound plus any voice changes (wave, ADSR, pitch envelope…).
const laneSound=lane=>JSON.stringify([lane.presetId,lane.voice??null]);
test('each pair of kits differs in at least two lane sounds',()=>{
 for(let a=0;a<FACTORY_DRUM_KITS.length;a++)for(let b=a+1;b<FACTORY_DRUM_KITS.length;b++){
  const [x,y]=[FACTORY_DRUM_KITS[a],FACTORY_DRUM_KITS[b]];
  const differing=DRUM_LANE_IDS.filter(id=>laneSound(x.lanes[id])!==laneSound(y.lanes[id])).length;
  assert.ok(differing>=2,x.id+' vs '+y.id+': '+differing+' lanes differ');
 }
});

// A gate-tracking stand-in for dist/residfp.wasm: records control-register writes with their frame.
function gateTrackingWebAssembly(){
 const memory={buffer:new ArrayBuffer(1<<20)};
 let frame=0;
 const writes=[];
 const exports={
  memory,_initialize(){},sid_init:()=>1,sid_reset(){},sid_set_chip_model:()=>1,sid_set_pan(){},sid_set_chip_gain(){},
  sid_write(register,value){writes.push([register,value,frame])},
  sid_pcm_ptr:()=>0,
  sid_render(frames){new Int16Array(memory.buffer,0,frames*2).fill(0);frame+=frames;return frames}
 };
 return {writes,impl:{instantiate:async()=>({instance:{exports}})}};
}

test('every kit plays the factory groove with each lane gated on its steps',async()=>{
 const {grid,rate}=defaultDrumSequence();
 const stepFrames=stepMilliseconds(120,rate)*SAMPLE_RATE/1000;
 // SID 4 = kick, SID 5 = snare, SID 6 = both hats; control registers of the three voices of each chip.
 const controls=chip=>[0,1,2].map(voice=>chip*32+voice*7+4);
 for(const kit of FACTORY_DRUM_KITS){
  const {writes,impl}=gateTrackingWebAssembly();
  const fixture={sequence:{grid,rate}};
  const {errors}=await renderDrumFixture({wasmBytes:new Uint8Array(8),fixture,bpm:120,bars:1,WebAssemblyImpl:impl,kit});
  assert.deepEqual(errors,[],kit.id);
  const gateFrames=chip=>writes.filter(([register,value])=>controls(chip).includes(register)&&(value&1)).map(([,,at])=>at);
  for(const [chip,lane] of [[3,0],[4,1]]){
   const steps=grid[lane].map((on,i)=>on?i:-1).filter(i=>i>=0);
   const gates=gateFrames(chip);
   assert.ok(gates.length>=steps.length,kit.id+' SID '+(chip+1)+' gates every step');
   const first=gates[0];
   // Writes apply at 128-frame block boundaries.
   steps.forEach((step,i)=>assert.ok(gates.some(at=>Math.abs(at-first-(step-steps[0])*stepFrames)<=128),kit.id+' SID '+(chip+1)+' hit '+(i+1)+' on time'));
  }
  assert.ok(gateFrames(5).length>0,kit.id+' SID 6 plays the hats');
 }
});

// ── Rendered with the real engine (skipped without dist/residfp.wasm) ───────
const wasmPath=new URL('../dist/residfp.wasm',import.meta.url);
const noWasm=!existsSync(wasmPath)&&'needs dist/residfp.wasm';
const rmsDb=samples=>{let sum=0;for(const s of samples)sum+=s*s;return 20*Math.log10(Math.sqrt(sum/samples.length)||1e-9)};
// The render plays a kit at its Drums trim. With the level retune (agents/level-retune-plan.md, L2)
// the trims came down 18.5 dB and these recordings about 14 dB (at the old level the 16-bit
// recording clipped), so both floors came down with them.
/** A lane played alone over one bar is audible above this RMS (dBFS); the quietest are near -48. */
const LANE_AUDIBLE_RMS_DB=-58;
/** A 1 ms window counts as sounding above this RMS (dBFS). */
const SOUNDING_FLOOR_DB=-60;
// Zero crossings per ms while the drum sounds: 1 ms windows above SOUNDING_FLOOR_DB (silence between hits is not counted).
const crossingsPerMs=samples=>{
 const win=Math.round(SAMPLE_RATE/1000),floor=10**(SOUNDING_FLOOR_DB/20);let n=0,ms=0;
 for(let start=1;start+win<=samples.length;start+=win){
  let sum=0,count=0;
  for(let i=start;i<start+win;i++){sum+=samples[i]*samples[i];if((samples[i]>=0)!==(samples[i-1]>=0))count++}
  if(Math.sqrt(sum/win)<floor)continue;
  n+=count;ms++;
 }
 return ms?n/ms:0;
};

// Levels are checked in test/factory-headroom.test.js: this render includes the start-up pop,
// which clips and swamps a quiet lane's level.
test('rendered: every kit renders each lane, and kits differ in brightness',{skip:noWasm},async()=>{
 const wasmBytes=readFileSync(wasmPath);
 const {grid,rate}=defaultDrumSequence();
 const profile={};
 for(const kit of FACTORY_DRUM_KITS){
  const lanes={};
  for(const [i,id] of DRUM_LANE_IDS.entries()){
   const solo=grid.map((row,j)=>j===i?row:row.map(()=>false));
   const r=await renderDrumFixture({wasmBytes,fixture:{sequence:{grid:solo,rate}},bpm:120,bars:1,kit});
   assert.deepEqual(r.errors,[],kit.id+' '+id);
   const {samples}=decodeWavMonoPcm(Buffer.from(r.wav));
    lanes[id]={rms:rmsDb(samples),zcr:crossingsPerMs(samples)};
   assert.ok(lanes[id].rms>LANE_AUDIBLE_RMS_DB,kit.id+' '+id+' is audible ('+lanes[id].rms.toFixed(1)+' dB)');
  }
  profile[kit.id]=lanes;
 }
 if(process.env.KIT_PROFILE)console.log(JSON.stringify(Object.fromEntries(Object.entries(profile).map(([id,l])=>[id,Object.fromEntries(Object.entries(l).map(([k,v])=>[k,[+v.rms.toFixed(1),+v.zcr.toFixed(1)]]))]))));
 // Brightness (zero crossings per ms): some lane differs by more than 25 % between any two kits.
 const ids=Object.keys(profile);
 for(let a=0;a<ids.length;a++)for(let b=a+1;b<ids.length;b++){
  const spread=Math.max(...DRUM_LANE_IDS.map(lane=>{
   const [x,y]=[profile[ids[a]][lane].zcr,profile[ids[b]][lane].zcr];
   return Math.abs(x-y)/Math.max(x,y,1e-9);
  }));
  assert.ok(spread>0.25,ids[a]+' vs '+ids[b]+' differ in brightness ('+(spread*100).toFixed(0)+' %)');
 }
});

test('after applying any kit, matchKit names that kit, not edited',()=>{
 for(const kit of FACTORY_DRUM_KITS){
  const patch=kitPatch(kit);
  const engines=defaults().engines.map((engine,chip)=>chip>=3?{...engine,...patch.engines[chip-3]}:engine);
  assert.deepEqual(matchKit(patch.drumKit,engines,patch.drumLfos),{id:kit.id,edited:false});
 }
});

// Drums effect chain in kits (fx-chains plan X1b).
function chainWithDelay(){
 const chain=defaultDrumsFxChain();
 chain.delay.enabled=true;
 return chain;
}

test('a kit without effects has no fx: its patch leaves the Drums chain alone',()=>{
 for(const kit of FACTORY_DRUM_KITS){
  assert.equal('fx' in kit,false,kit.id);
  assert.equal('fx' in kitPatch(kit),false,kit.id);
 }
 assert.equal('fx' in validateKitDefinition({...factoryKitCopy(),fx:null}),false);
});

test('a kit keeps its Drums chain, also when every effect is off',()=>{
 const off=validateKitDefinition({...factoryKitCopy(),fx:defaultDrumsFxChain()});
 assert.deepEqual(off.fx,defaultDrumsFxChain());
 const on=kitPatch({...factoryKitCopy(),fx:chainWithDelay()});
 assert.equal(on.fx.delay.enabled,true);
 assert.throws(()=>validateKitDefinition({...factoryKitCopy(),fx:'loud'}));
});

test('the Drums chain marks a kit edited only when the kit holds one',()=>{
 const d=defaults();
 const plain=[factoryKitCopy()];
 assert.deepEqual(matchKit(d.drumKit,d.engines,d.drumLfos,plain,chainWithDelay()),{id:'factory-6581',edited:false});
 const withFx=[{...factoryKitCopy(),fx:defaultDrumsFxChain()}];
 assert.deepEqual(matchKit(d.drumKit,d.engines,d.drumLfos,withFx,defaultDrumsFxChain()),{id:'factory-6581',edited:false});
 assert.deepEqual(matchKit(d.drumKit,d.engines,d.drumLfos,withFx,chainWithDelay()),{id:'factory-6581',edited:true});
 assert.deepEqual(matchKit(d.drumKit,d.engines,d.drumLfos,withFx),{id:'factory-6581',edited:false},'no current chain given: not compared');
});

test('Electro claps through a high-pass on SID 5 (the "Snap" clap, Edward 2026-12-20)',()=>{
 const electro=FACTORY_DRUM_KITS.find(kit=>kit.id==='electro');
 assert.equal(electro.lanes.sn.presetId,'noise-clap');
 assert.deepEqual(electro.sids[1].filter,{cutoff:1000,resonance:50,volume:90,mode:'highpass'});
});

test('a kit keeps its Drums EQ (agents/fx-eq-plan.md, E1)',()=>{
 const eq={enabled:true,lowGain:-3,lowFreq:90,lowQ:1.4,midGain:-4.5,midFreq:2500,midQ:2.5,highGain:1.5,highFreq:8000,highQ:0.4};
 const kit=validateKitDefinition({...structuredClone(FACTORY_DRUM_KITS[0]),id:'user-eq',name:'EQ kit',fx:{...defaultDrumsFxChain(),eq}});
 assert.deepEqual(kit.fx.eq,eq);
 assert.deepEqual(validateKitDefinition(structuredClone(kit)),kit);
});
