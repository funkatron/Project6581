import test from 'node:test';
import assert from 'node:assert/strict';
import {FACTORY_DRUM_KITS,factoryDrumKit,kitPatch,matchKit,validateKitDefinition} from '../src/drum-kits.js';
import {defaultPresetSettings} from '../src/preset-library.js';
import {renderDrumFixture,listFixtures} from '../scripts/drum-sequence-node-render.mjs';

const DRUM_CHIPS=[3,4,5];

function defaults(){
 const settings=defaultPresetSettings();
 return {
  drumKit:settings.performance.drumKit,
  engines:settings.sound.engines,
  drumBuses:settings.sound.drumBuses,
  drumLfos:settings.sound.drumLfos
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
 assert.deepEqual(patch.engines,DRUM_CHIPS.map(chip=>({model:d.engines[chip].model,outputBoostDb:d.engines[chip].outputBoostDb,filter:d.engines[chip].filter})));
 assert.deepEqual(patch.engines.map(engine=>engine.filter),d.drumBuses.map(bus=>bus.filter),'bus filters and SID 4–6 filters agree');
 assert.deepEqual(patch.drumLfos,d.drumLfos);
});

test('the default patch matches Factory 6581, not edited',()=>{
 const d=defaults();
 assert.deepEqual(matchKit(d.drumKit,d.engines,d.drumLfos),{id:'factory-6581',edited:false});
 assert.deepEqual(matchKit(d.drumKit,DRUM_CHIPS.map(chip=>d.engines[chip]),d.drumLfos),{id:'factory-6581',edited:false},'three drum engines work too');
});

test('lane, model, boost, filter and drum LFO changes mark the kit edited',()=>{
 const edits={
  'lane level':d=>{d.drumKit.lanes.kick.level=50},
  'lane sound':d=>{d.drumKit.lanes.sn.presetId='noise-clap'},
  'cutoff':d=>{d.engines[4].filter.cutoff+=100},
  'filter mode':d=>{d.engines[5].filter.mode='lowpass'},
  'model':d=>{d.engines[3].model=6581},
  'boost':d=>{d.engines[3].outputBoostDb=12},
  'drum LFO':d=>{d.drumLfos[1].enabled=true}
 };
 for(const [label,edit] of Object.entries(edits)){
  const d=defaults();
  edit(d);
  assert.deepEqual(matchKit(d.drumKit,d.engines,d.drumLfos),{id:'factory-6581',edited:true},label);
 }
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
  'bad boost':kit=>{kit.sids[1].outputBoostDb=7},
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
