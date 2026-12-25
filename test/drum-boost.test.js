// Reading data saved with the old per-drum-SID Boost (agents/drum-boost-removal-plan.md): the
// boosts become the Drums trim and lower bus volumes. Since the level retune
// (agents/level-retune-plan.md, L2.3) that trim is also DRUMS_TRIM_SHIFT_DB lower, as every Drums
// trim is, so old data keeps its balance with the factory kits.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {convertDrumBoosts,convertDrumRow,convertedDrumsTrim,oldDrumBoosts} from '../src/drum-boost.js';
import {FACTORY_DRUM_KITS,validateKitDefinition} from '../src/drum-kits.js';
import {defaultPresetSettings,validatePresetSettings} from '../src/preset-library.js';
import {buildDrumGroove,validateDrumGroove} from '../src/drum-groove.js';
import {DEFAULT_DRUMS_TRIM_DB,DRUMS_TRIM_SHIFT_DB,defaultDrumsFxChain} from '../src/fx-chains.js';
import {loadWorklet,pageMirrorMessages} from '../scripts/drum-sequence-node-render.mjs';
import {createDefaultEngines} from '../src/sid-engines.js';

const row=(volume,outputBoostDb)=>({model:8580,...(outputBoostDb===undefined?{}:{outputBoostDb}),filter:{cutoff:3000,resonance:20,volume,mode:'lowpass'}});

test('old boosts: found only on rows that carry one; a missing boost was +24 dB',()=>{
 assert.equal(oldDrumBoosts([row(100),row(100),row(100)]),null,'new data');
 assert.deepEqual(oldDrumBoosts([row(100,18),row(100),row(100,0)]),[18,24,0]);
 assert.throws(()=>oldDrumBoosts([row(100,7),row(100),row(100)]),RangeError);
});

test('the highest boost becomes the trim; lower ones turn the bus volume down',()=>{
 const {rows,top}=convertDrumBoosts([row(100,18),row(85,24),row(100,12)]);
 assert.equal(top,24);
 assert.deepEqual(rows.map(r=>r.filter.volume),[50.1,85,25.1],'0.1 % steps');
 assert.equal(rows.some(r=>'outputBoostDb' in r),false);
 assert.deepEqual(convertDrumRow(row(80,24),24,24),row(80));
 assert.equal(convertedDrumsTrim(undefined,24),5.5,'no old trim: the boost less the retune shift');
 assert.equal(convertedDrumsTrim(-6,24),-0.5);
 assert.equal(convertedDrumsTrim(36,24),36,'kept in range');
 assert.equal(convertedDrumsTrim(-24,0),-24,'kept in range');
 assert.equal(convertedDrumsTrim(6.2,24),11.7,'one decimal');
 assert.equal(convertDrumBoosts([row(100),row(100),row(100)]),null);
 // The kick plays bus volume × 1.1 capped at 100 %: at level 100 the cap held the old kick at
 // 100 %, so the new volume gives 100 % × −6 dB after the × 1.1. At level 50 there was no cap.
 const kick=level=>convertDrumBoosts([row(100,18),row(85,24),row(100,24)],{kickLane:{level}}).rows[0].filter.volume;
 assert.equal(kick(100),45.6);
 assert.equal(kick(50),50.1);
});

/** A factory kit as it was saved with boosts (SID bus volumes before the conversion). */
function oldKit(id,boosts,volumes){
 const kit=structuredClone(FACTORY_DRUM_KITS.find(k=>k.id===id));
 const {trim:_trim,...rest}=kit;
 return {...rest,sids:kit.sids.map((sid,i)=>({...sid,outputBoostDb:boosts[i],filter:{...sid.filter,volume:volumes[i]}}))};
}

test('an old kit loads as the factory kit it became, at its old level',()=>{
 for(const [id,boosts,volumes] of [['clean-8580',[18,24,24],[100,85,100]],['electro',[12,24,24],[100,90,100]],['lofi-noise',[24,24,24],[100,90,100]],['boss-fight',[24,24,18],[100,90,100]]]){
  const kit=FACTORY_DRUM_KITS.find(k=>k.id===id);
  assert.deepEqual(validateKitDefinition(oldKit(id,boosts,volumes)),{...kit,trim:5.5},id);
 }
});

test('an old kit with a Drums chain: the chain trim adds to the top boost; new kits keep their trim',()=>{
 const old=oldKit('clean-8580',[18,24,24],[100,85,100]);
 const kit=validateKitDefinition({...old,fx:{...defaultDrumsFxChain(),trim:-3}});
 assert.equal(kit.trim,2.5);
 assert.equal(kit.fx.trim,2.5);
 const fresh=validateKitDefinition({...structuredClone(FACTORY_DRUM_KITS[1]),trim:6});
 assert.equal(fresh.trim,6);
 const {trim:_trim,...untrimmed}=structuredClone(FACTORY_DRUM_KITS[1]);
 assert.equal(validateKitDefinition(untrimmed).trim,DEFAULT_DRUMS_TRIM_DB,'a kit saved without a trim');
});

test('an old preset: boosts become its Drums trim and lower SID and bus volumes',()=>{
 const settings=defaultPresetSettings();
 settings.sound.engines.forEach((engine,i)=>{engine.outputBoostDb=i<3?0:[18,24,12][i-3]});
 settings.sound.engines[3].filter.volume=100;settings.sound.drumBuses[0].filter.volume=100;
 settings.sound.engines[5].filter.volume=100;settings.sound.drumBuses[2].filter.volume=100;
 settings.sound.fx.drums.trim=-6;
 const result=validatePresetSettings(settings);
 assert.equal(result.sound.engines.some(engine=>'outputBoostDb' in engine),false);
 assert.equal(result.sound.fx.drums.trim,-0.5);
 assert.deepEqual([result.sound.engines[3].filter.volume,result.sound.engines[5].filter.volume],[45.6,25.1],'the kick SID allows for the kick cap');
 assert.deepEqual([result.sound.drumBuses[0].filter.volume,result.sound.drumBuses[2].filter.volume],[45.6,25.1]);
 assert.deepEqual(validatePresetSettings(result),result,'a converted preset reads back unchanged');
});

test('an old groove: with a Drums chain its trim takes the boost, without one drumTrim does',()=>{
 const groove=buildDrumGroove({name:'g',drumSids:[row(100),row(100),row(100)]});
 assert.equal(groove.drumTrim,null,'new groove: no trim of its own');
 const old={...groove,drumSids:[row(100,18),row(100,24),row(100,24)]};
 const loaded=validateDrumGroove(old);
 assert.deepEqual(loaded.drumSids.map(r=>r.filter.volume),[45.6,100,100]);
 assert.equal(loaded.drumTrim,5.5);
 assert.equal(loaded.drumFx,null);
 const withFx=validateDrumGroove({...old,drumFx:{...defaultDrumsFxChain(),trim:0}});
 assert.equal(withFx.drumFx.trim,5.5);
 assert.equal(withFx.drumTrim,null);
 const legacy=validateDrumGroove({...groove,drumSids:null,drumEngine:{...createDefaultEngines(6581)[3],outputBoostDb:12}});
 assert.equal(legacy.drumTrim,-6.5);
 assert.equal('outputBoostDb' in legacy.drumEngine,false);
});

// Rendered: old kit (boosts on the chips) against the converted kit (Drums trim on every chip,
// as drum-sequence-node-render.mjs stands it in), each lane alone, peaks within 0.6 dB once the
// retune's shift is put back on the converted kit.
const wasmPath=new URL('../dist/residfp.wasm',import.meta.url);
const skip=!existsSync(wasmPath)&&'needs dist/residfp.wasm';
const SR=48000,BLOCK=128,BPM=120,SETTLE_MS=1500;
const dbfs=value=>20*Math.log10(Math.max(value,1e-9));
async function lanePeak(kit,gains,lane){
 const {node,scope,post}=loadWorklet({sampleRate:SR});
 post({type:'load',bytes:readFileSync(wasmPath),model:6581});
 for(let i=0;i<400&&!node.exports;i++)await new Promise(resolve=>setTimeout(resolve,5));
 const grid=[0,1,2,3].map(i=>Array.from({length:16},(_,step)=>i===lane&&step%4===0));
 const {messages,engines}=pageMirrorMessages({sequence:{rate:4,grid,sync:true,localBpm:BPM},bpm:BPM,kit});
 for(let chip=0;chip<engines.length;chip++){
  post({type:'set-chip-model',chip,model:engines[chip].model});
  post({type:'set-pan',chip,pan:0});
  post({type:'set-chip-gain',chip,gainDb:chip>=3?gains[chip-3]:0});
 }
 for(const message of messages)post({type:'sequencer-mirror',...message});
 const outputs=[0,1,2].map(()=>[new Float32Array(BLOCK),new Float32Array(BLOCK)]);
 let frame=0,peak=0;
 const run=(ms,measure)=>{
  const end=frame+Math.ceil(ms*SR/1000/BLOCK)*BLOCK;
  for(;frame<end;frame+=BLOCK){
   scope.currentFrame=frame;node.process([],outputs);
   if(!measure)continue;
   const e=node.exports,drums=new Float32Array(e.memory.buffer,e.sid_drums_pcm_ptr(),BLOCK*2);
   for(let i=0;i<BLOCK*2;i++)peak=Math.max(peak,Math.abs(drums[i]));
  }
 };
 run(SETTLE_MS,false);
 post({type:'sequencer-shadow',source:'drum',action:'run',play:true,run:1,step:0,firstAt:SETTLE_MS/1000});
 run(16*60/BPM/4*1000+700,true);
 return dbfs(peak);
}
test('rendered: a converted kit plays each lane within 0.6 dB of the old one',{skip},async()=>{
 for(const [id,boosts,volumes] of [['clean-8580',[18,24,24],[100,85,100]],['electro',[12,24,24],[100,90,100]],['boss-fight',[24,24,18],[100,90,100]]]){
  const old=oldKit(id,boosts,volumes);
  const oldPlain={...old,sids:old.sids.map(({outputBoostDb:_b,...sid})=>sid)};
  const converted=validateKitDefinition(old);
  for(let lane=0;lane<4;lane++){
   const before=await lanePeak(oldPlain,boosts,lane);
   const gain=converted.trim+DRUMS_TRIM_SHIFT_DB;
   const after=await lanePeak(converted,[gain,gain,gain],lane);
   assert.ok(before>-60,id+' lane '+lane+' sounds');
   assert.ok(Math.abs(after-before)<=0.6,id+' lane '+lane+': '+before.toFixed(2)+' → '+after.toFixed(2)+' dB');
  }
 }
});
