import test from 'node:test';
import assert from 'node:assert/strict';
import {
 DEFAULT_FX_ORDER,FX_EFFECTS,defaultFxChain,defaultMasterStage,fxAlignDelaysMs,fxChainActive,fxChainLatencyMs,migrateMasterFx,moveFxEffect,
 validateFxChain,validateFxOrder,validateMasterStage,validatePresetFxChains
,defaultFxMutes,validateFxMutes,fxOutputGains,FX_LEVEL_MIN_DB,FX_LEVEL_MAX_DB,fxSignalPath,placeFxEffect} from '../src/fx-chains.js';
import {defaultMasterFx} from '../src/master-fx.js';
import {defaultFxEq} from '../src/fx-eq.js';
import {FX_COPIES,FX_SLOT_NAMES,fxEffectOf,fxSlotChoices,pickFxEffect,validateFxEffect} from '../src/fx-chains.js';
import {FX_EFFECT_LATENCY_MS,bypassFxChains,validateDrumsFxChain,validateFxChains} from '../src/fx-chains.js';

const withOn=(...names)=>{const fx=defaultMasterFx();for(const name of names)fx[name].enabled=true;return fx};

test('order: the six effects, each once; missing is the default',()=>{
 assert.deepEqual(FX_EFFECTS,['distortion','phaser','delay','eq','compressor','limiter']);
 assert.deepEqual(validateFxOrder(undefined),[...DEFAULT_FX_ORDER]);
 const reversed=[...FX_EFFECTS].reverse();
 assert.deepEqual(validateFxOrder(reversed),reversed);
 assert.notEqual(validateFxOrder(reversed),reversed,'a copy');
 assert.throws(()=>validateFxOrder(['delay']));
 assert.throws(()=>validateFxOrder(['delay','delay','phaser','compressor','limiter']));
 assert.throws(()=>validateFxOrder(['delay','delay','phaser','eq','compressor','limiter']),RangeError,'six names with one twice');
 assert.throws(()=>validateFxOrder(['distortion','phaser','delay','eq','compressor','limiter','eq']),RangeError,'seven names');
 assert.throws(()=>validateFxOrder('delay'));
});

test('order: one saved before the EQ (five names) gets the EQ right before its compressor',()=>{
 assert.deepEqual(validateFxOrder(['distortion','phaser','delay','compressor','limiter']),[...DEFAULT_FX_ORDER]);
 assert.deepEqual(validateFxOrder(['compressor','delay','distortion','limiter','phaser']),['eq','compressor','delay','distortion','limiter','phaser']);
 assert.deepEqual(validateFxOrder(['limiter','delay','distortion','phaser','compressor']),['limiter','delay','distortion','phaser','eq','compressor']);
 const older=['delay','phaser','distortion','compressor','limiter'];
 validateFxOrder(older);
 assert.equal(older.length,5,'the input is not changed');
 assert.throws(()=>validateFxOrder(['distortion','phaser','delay','eq','limiter']),RangeError,'five names with the EQ: one is missing');
 assert.deepEqual(validateFxChain({order:['delay','phaser','distortion','compressor','limiter']}).order,['delay','phaser','distortion','eq','compressor','limiter']);
});

test('chain: defaults are all off in the default order; values are checked',()=>{
 const chain=defaultFxChain();
 assert.deepEqual(chain.order,[...DEFAULT_FX_ORDER]);
 assert.equal(fxChainActive(chain),false);
 assert.deepEqual(validateFxChain(null),chain);
 assert.deepEqual(validateFxChain({}),chain);
 assert.equal('input' in chain,false,'a chain has no input switch');
 const edited=validateFxChain({order:[...FX_EFFECTS].reverse(),delay:{...chain.delay,enabled:true}});
 assert.equal(edited.delay.enabled,true);assert.equal(edited.order[0],'limiter');
 assert.equal(fxChainActive(edited),true);
 assert.throws(()=>validateFxChain({compressor:{ratio:99}}));
 assert.throws(()=>validateFxChain([]));
});

test('master stage and preset effects: compressor and limiter only, off by default',()=>{
 assert.deepEqual(Object.keys(defaultMasterStage()),['level','compressor','limiter']);
 assert.deepEqual(validateMasterStage(undefined),defaultMasterStage());
 assert.equal(validateMasterStage({limiter:{enabled:true}}).limiter.enabled,true);
 const preset=validatePresetFxChains(undefined);
 assert.deepEqual(preset,{synth:defaultFxChain(),master:defaultMasterStage()});
 assert.equal(validatePresetFxChains({synth:{delay:{enabled:true}}}).synth.delay.enabled,true);
 assert.throws(()=>validatePresetFxChains('x'));
});

test('latency: only the effects that are on count',()=>{
 assert.equal(fxChainLatencyMs(defaultFxChain()),0);
 assert.equal(fxChainLatencyMs(validateFxChain(withOn('phaser','delay'))),0);
 assert.ok(Math.abs(fxChainLatencyMs(validateFxChain(withOn('distortion','compressor','limiter')))-14.8)<1e-9);
});

test('move: one step earlier or later, staying inside the chain',()=>{
 assert.deepEqual(moveFxEffect(DEFAULT_FX_ORDER,'delay',-1),['distortion','delay','phaser','eq','compressor','limiter']);
 assert.deepEqual(moveFxEffect(DEFAULT_FX_ORDER,'delay',1),['distortion','phaser','eq','delay','compressor','limiter']);
 assert.deepEqual(moveFxEffect(DEFAULT_FX_ORDER,'eq',1),['distortion','phaser','delay','compressor','eq','limiter']);
 assert.deepEqual(moveFxEffect(DEFAULT_FX_ORDER,'distortion',-1),[...DEFAULT_FX_ORDER]);
 assert.deepEqual(moveFxEffect(DEFAULT_FX_ORDER,'limiter',1),[...DEFAULT_FX_ORDER]);
 assert.throws(()=>moveFxEffect(DEFAULT_FX_ORDER,'reverb',1));
});

test('migration: one group through the effects keeps all five on that chain',()=>{
 const fx={...withOn('distortion','compressor','limiter'),input:{keys:true,drums:false}};
 const {synth,drums,master}=migrateMasterFx(fx);
 assert.equal(drums,null,'the Drums chain is left alone');
 assert.ok(synth.distortion.enabled&&synth.compressor.enabled&&synth.limiter.enabled);
 assert.deepEqual(master,defaultMasterStage());
 const drumsOnly=migrateMasterFx({...fx,input:{keys:false,drums:true}});
 assert.equal(fxChainActive(drumsOnly.synth),false);
 assert.ok(drumsOnly.drums.distortion.enabled&&drumsOnly.drums.limiter.enabled);
});

test('migration: both groups put the compressor and limiter on the master stage',()=>{
 const fx=withOn('distortion','delay','compressor','limiter');
 fx.compressor.ratio=8;
 const {synth,drums,master}=migrateMasterFx(fx);
 for(const chain of [synth,drums]){
  assert.ok(chain.distortion.enabled&&chain.delay.enabled);
  assert.ok(!chain.compressor.enabled&&!chain.limiter.enabled);
  assert.equal(chain.compressor.ratio,8,'the settings are kept for when it is switched on');
 }
 assert.notEqual(synth.delay,drums.delay,'the chains do not share objects');
 assert.ok(master.compressor.enabled&&master.limiter.enabled);
 assert.equal(master.compressor.ratio,8);
});

test('migration: bypass and a missing block switch everything off',()=>{
 const bypass=migrateMasterFx({...withOn('delay'),input:{keys:false,drums:false}});
 assert.equal(fxChainActive(bypass.synth),false);
 assert.equal(bypass.drums,null);
 assert.equal(bypass.synth.delay.mix,defaultMasterFx().delay.mix,'settings survive');
 const missing=migrateMasterFx(undefined);
 assert.equal(fxChainActive(missing.synth),false);
 assert.equal(fxChainActive(missing.drums),false);
});

test('level: 0 dB by default, kept in the chain and the master stage, range checked',()=>{
 assert.equal(defaultFxChain().level,0);
 assert.equal(validateFxChain({level:-6}).level,-6);
 assert.equal(validateMasterStage({level:3}).level,3);
 assert.throws(()=>validateFxChain({level:FX_LEVEL_MAX_DB+1}),RangeError);
 assert.throws(()=>validateMasterStage({level:FX_LEVEL_MIN_DB-1}),RangeError);
 assert.throws(()=>validateFxChain({level:'loud'}),RangeError);
});

test('mute and solo: a muted chain is silent, a solo silences the other chain, the master has a mute',()=>{
 const chains={synth:{level:0},drums:{level:-6},master:{level:6}};
 const near=(a,b)=>Math.abs(a-b)<1e-3;
 let gains=fxOutputGains(chains,defaultFxMutes());
 assert.ok(near(gains.synth,1)&&near(gains.drums,0.501)&&near(gains.master,1.995));
 gains=fxOutputGains(chains,{synth:{mute:true}});
 assert.equal(gains.synth,0);assert.ok(gains.drums>0);
 gains=fxOutputGains(chains,{drums:{solo:true}});
 assert.equal(gains.synth,0);assert.ok(near(gains.drums,0.501));
 gains=fxOutputGains(chains,{synth:{solo:true},drums:{solo:true}});
 assert.ok(gains.synth>0&&gains.drums>0,'both soloed: both play');
 gains=fxOutputGains(chains,{synth:{solo:true,mute:true}});
 assert.equal(gains.synth,0,'mute wins over solo');assert.equal(gains.drums,0);
 assert.equal(fxOutputGains(chains,{master:{mute:true}}).master,0);
 assert.deepEqual(validateFxMutes({synth:{mute:1}}),defaultFxMutes(),'only true counts');
 assert.deepEqual(fxOutputGains(null,null),{synth:1,drums:1,master:1});
});

test('signal path: the DC blocker follows the last of distortion, phaser and delay, wherever the EQ is',()=>{
 assert.deepEqual(fxSignalPath(),['distortion','phaser','delay','dc','eq','compressor','limiter']);
 assert.deepEqual(fxSignalPath(['eq','distortion','phaser','delay','compressor','limiter']),['eq','distortion','phaser','delay','dc','compressor','limiter']);
 assert.deepEqual(fxSignalPath(['compressor','delay','distortion','limiter','phaser','eq']),['compressor','delay','distortion','limiter','phaser','dc','eq']);
 assert.deepEqual(fxSignalPath(['phaser','compressor','eq','limiter','delay','distortion']).at(-1),'dc');
});
test('placing an effect moves it to a position and keeps the others in order',()=>{
 const order=['distortion','phaser','delay','eq','compressor','limiter'];
 assert.deepEqual(placeFxEffect(order,'limiter',0),['limiter','distortion','phaser','delay','eq','compressor']);
 assert.deepEqual(placeFxEffect(order,'distortion',3),['phaser','delay','eq','distortion','compressor','limiter']);
 assert.deepEqual(placeFxEffect(order,'delay',9),['distortion','phaser','eq','compressor','limiter','delay']);
 assert.deepEqual(placeFxEffect(order,'eq',0),['eq','distortion','phaser','delay','compressor','limiter']);
 assert.deepEqual(placeFxEffect(placeFxEffect(order,'eq',0),'compressor',5).indexOf('eq'),0,'the EQ stays where it was put when the compressor moves');
 assert.deepEqual(placeFxEffect(order,'delay',2),order);
 assert.deepEqual(order,['distortion','phaser','delay','eq','compressor','limiter'],'the input is not changed');
 assert.throws(()=>placeFxEffect(order,'reverb',0),RangeError);
});

test('Align chains: off adds nothing; on, the chain with less effect delay waits the difference',()=>{
 const drums=validateFxChain(withOn('compressor','limiter')),synth=validateFxChain(withOn('distortion'));
 assert.deepEqual(fxAlignDelaysMs(synth,drums,false),{synth:0,drums:0});
 const on=fxAlignDelaysMs(synth,drums,true);
 assert.ok(Math.abs(on.synth-9.2)<1e-9);
 assert.equal(on.drums,0);
 assert.deepEqual(fxAlignDelaysMs(defaultFxChain(),defaultFxChain(),true),{synth:0,drums:0});
});

test('trim: 0 dB by default (a fresh Drums chain has the Factory 6581 trim), −24 to +36 dB or refused, and kept by bypass',async()=>{
 const {fxInputGains,FX_TRIM_MIN_DB,FX_TRIM_MAX_DB,bypassFxChains,DEFAULT_DRUMS_TRIM_DB,defaultDrumsFxChain,validateDrumsFxChain,defaultFxChains}=await import('../src/fx-chains.js');
 assert.deepEqual([FX_TRIM_MIN_DB,FX_TRIM_MAX_DB,DEFAULT_DRUMS_TRIM_DB],[-24,36,5.5]);
 assert.equal(defaultDrumsFxChain().trim,11.7);
 assert.equal(defaultFxChains().drums.trim,11.7);
 assert.equal(defaultFxChains().synth.trim,0);
 assert.equal(validateDrumsFxChain({...defaultFxChain(),trim:undefined}).trim,5.5,'a Drums chain without a trim loads at the default');
 assert.equal(defaultFxChain().trim,0);
 assert.equal(validateFxChain({...defaultFxChain(),trim:undefined}).trim,0,'an older chain loads at 0 dB');
 assert.equal(validateFxChain({...defaultFxChain(),trim:-6}).trim,-6);
 assert.equal(validateFxChain({...defaultFxChain(),trim:FX_TRIM_MIN_DB}).trim,FX_TRIM_MIN_DB);
 assert.equal(validateFxChain({...defaultFxChain(),trim:FX_TRIM_MAX_DB}).trim,FX_TRIM_MAX_DB);
 for(const bad of [FX_TRIM_MIN_DB-1,FX_TRIM_MAX_DB+1,NaN,'3'])assert.throws(()=>validateFxChain({...defaultFxChain(),trim:bad}),RangeError);
 assert.equal(migrateMasterFx(defaultMasterFx()).synth.trim,0);
 const chains={synth:{...defaultFxChain(),trim:-6},drums:{...defaultFxChain(),trim:3},master:defaultMasterStage()};
 const bypassed=bypassFxChains(chains);
 assert.equal(bypassed.synth.trim,-6);assert.equal(bypassed.drums.trim,3);
 const gains=fxInputGains(chains);
 assert.ok(Math.abs(gains.synth-0.5011872)<1e-6);
 assert.ok(Math.abs(gains.drums-10**(3/20))<1e-9);
 const empty=fxInputGains({});
 assert.equal(empty.synth,1);
 assert.ok(Math.abs(empty.drums-10**(5.5/20))<1e-9,'no Drums chain: the default trim');
});

test('EQ data: every chain carries an EQ, off and flat unless given (plan E1)',()=>{
 assert.deepEqual(defaultFxChain().eq,defaultFxEq());
 assert.deepEqual(validateFxChain(undefined).eq,defaultFxEq());
 assert.deepEqual(validateFxChain({}).eq,defaultFxEq());
 assert.deepEqual(validateFxChain({eq:{enabled:true,midGain:-6}}).eq,{...defaultFxEq(),enabled:true,midGain:-6});
 assert.deepEqual(validateDrumsFxChain({eq:{highGain:3}}).eq,{...defaultFxEq(),highGain:3});
 assert.throws(()=>validateFxChain({eq:{midGain:13}}),RangeError);
});

test('EQ data: a v6 preset migrates with an EQ on each chain it returns',()=>{
 assert.deepEqual(migrateMasterFx(null).synth.eq,defaultFxEq());
 const both=migrateMasterFx({...defaultMasterFx(),input:{keys:true,drums:true}});
 assert.deepEqual(both.synth.eq,defaultFxEq());
 assert.deepEqual(both.drums.eq,defaultFxEq());
 assert.notEqual(both.synth.eq,both.drums.eq);
});

test('EQ in the chain: no delay, in the order, covered by Bypass and by "is the chain in use"; the master stage has none',()=>{
 assert.equal(FX_EFFECT_LATENCY_MS.eq,0);
 assert.equal(validateFxOrder(undefined).indexOf('eq'),3);
 assert.equal('eq' in validateFxChains(undefined).master,false);
 assert.equal('eq' in validateMasterStage({eq:{enabled:true}}),false);
 const only=validateFxChain({eq:{enabled:true,midGain:-6}});
 assert.equal(fxChainActive(only),true);
 assert.equal(fxChainLatencyMs(only),0);
 assert.equal(fxChainActive(validateFxChain({eq:{midGain:-6}})),false);
 const chains={synth:only,drums:validateDrumsFxChain({eq:{enabled:true,highGain:3}}),master:defaultMasterStage()};
 const off=bypassFxChains(chains);
 assert.equal(off.synth.eq.enabled,false);
 assert.equal(off.drums.eq.enabled,false);
 assert.equal(off.synth.eq.midGain,-6,'settings stay');
 assert.equal(chains.synth.eq.enabled,true,'the input is not changed');
});

test('level retune: an old Drums trim comes down 18.5 dB, within the trim range; the PRE-FX offset is the bus gain plus the output trim',async()=>{
 const {lowerOldDrumsTrim,DRUMS_TRIM_SHIFT_DB,PRE_FX_OFFSET_DB,FX_TRIM_MIN_DB}=await import('../src/fx-chains.js');
 assert.equal(DRUMS_TRIM_SHIFT_DB,18.5);
 assert.equal(lowerOldDrumsTrim(30.2),11.7);
 assert.equal(lowerOldDrumsTrim(27),8.5);
 assert.equal(lowerOldDrumsTrim(-20),FX_TRIM_MIN_DB,'not under the range');
 assert.equal(lowerOldDrumsTrim(undefined),undefined,'a missing trim stays missing');
 assert.equal(lowerOldDrumsTrim('3'),'3','a bad trim is left for the validator');
 assert.ok(Math.abs(PRE_FX_OFFSET_DB-18.57)<1e-9);
});

// Two of an effect in a chain (agents/fx-slot-picker-plan.md, P2).
const WITH_DELAY_2=['distortion','delay2','delay','eq','compressor','limiter'];

test('two of an effect: an order is any six different names out of the effects and their second copies',()=>{
 assert.deepEqual(validateFxOrder(WITH_DELAY_2),WITH_DELAY_2);
 assert.deepEqual(validateFxOrder([...FX_COPIES]),[...FX_COPIES],'copies alone');
 assert.throws(()=>validateFxOrder(['distortion','delay','delay','eq','compressor','limiter']),RangeError);
 assert.throws(()=>validateFxOrder(['delay2','delay2','delay','eq','compressor','limiter']),RangeError);
 assert.throws(()=>validateFxOrder([...FX_EFFECTS,'delay2']),RangeError,'seven names');
 assert.throws(()=>validateFxOrder(['distortion','delay3','delay','eq','compressor','limiter']),RangeError,'no third copy');
 assert.deepEqual(FX_SLOT_NAMES.map(fxEffectOf),[...FX_EFFECTS,...FX_EFFECTS]);
 assert.equal(new Set(FX_SLOT_NAMES).size,12);
});

test('two of an effect: a chain without copies is saved exactly as before',()=>{
 // What 0.204.0 wrote for a new chain.
 const before='{"order":["distortion","phaser","delay","eq","compressor","limiter"],"level":0,"trim":0,'
  +'"distortion":{"enabled":false,"voice":"metal","drive":12,"tone":14000,"presence":14,"mix":1,"level":0,"gate":-80},'
  +'"phaser":{"enabled":false,"mode":"phaser","stereo":false,"rate":0.4,"depth":0.65,"feedback":0.35,"mix":0.5},'
  +'"delay":{"enabled":false,"sync":true,"division":0.75,"timeMs":375,"feedback":0.35,"mix":0.35},'
  +'"compressor":{"enabled":false,"threshold":-18,"ratio":4,"makeup":0},"limiter":{"enabled":false,"input":0,"ceiling":-0.3,"release":120},'
  +'"eq":{"enabled":false,"lowGain":0,"lowFreq":120,"lowQ":0.7,"midGain":0,"midFreq":1000,"midQ":1,"highGain":0,"highFreq":6000,"highQ":0.7}}';
 assert.equal(JSON.stringify(validateFxChain(null)),before);
 assert.equal(JSON.stringify(validateFxChain(JSON.parse(before))),before);
});

test('two of an effect: a copy is kept while it is in the order or its settings are not the defaults',()=>{
 const placed=validateFxChain({order:WITH_DELAY_2});
 assert.deepEqual(placed.delay2,validateFxEffect('delay'),'in the order without settings: the defaults, off');
 assert.deepEqual(FX_COPIES.filter(name=>name in placed),['delay2']);
 const unused=validateFxChain({delay2:validateFxEffect('delay'),eq2:{}});
 assert.deepEqual(FX_COPIES.filter(name=>name in unused),[],'default settings and no slot: left out');
 const kept=validateFxChain({delay2:{timeMs:500},eq2:{midGain:-6}});
 assert.equal(kept.delay2.timeMs,500);assert.equal(kept.eq2.midGain,-6);
 assert.deepEqual(kept.order,DEFAULT_FX_ORDER);
 assert.deepEqual(validateFxChain(structuredClone(kept)),kept,'checked again, the same');
 assert.throws(()=>validateFxChain({delay2:{timeMs:1e6}}),RangeError,'a copy is checked like its effect');
 assert.throws(()=>validateFxChain({eq2:{midGain:99}}),RangeError);
});

test('two of an effect: a replaced effect keeps its settings, and one that is on neither delays nor counts as in use',()=>{
 const chain=validateFxChain({order:['delay2','phaser','delay','eq','compressor','limiter'],
  distortion:{enabled:true,drive:20},limiter2:{enabled:true}});
 assert.equal(chain.distortion.drive,20);assert.equal(chain.distortion.enabled,true);
 assert.equal(fxChainActive(chain),false);
 assert.equal(fxChainLatencyMs(chain),0);
 const both=validateFxChain({order:['compressor','compressor2','delay','eq','phaser','limiter'],compressor:{enabled:true},compressor2:{enabled:true}});
 assert.equal(fxChainActive(both),true);
 assert.equal(fxChainLatencyMs(both),2*FX_EFFECT_LATENCY_MS.compressor);
 const off=bypassFxChains({synth:both});
 assert.equal(off.synth.compressor2.enabled,false,'Bypass covers the copy');
 assert.equal(fxChainActive(off.synth),false);
});

test('two of an effect: the DC blocker follows the last distortion, phaser or delay of either copy; with none it comes first',()=>{
 assert.deepEqual(fxSignalPath(['delay','eq','delay2','compressor','limiter','eq2']),['delay','eq','delay2','dc','compressor','limiter','eq2']);
 assert.deepEqual(fxSignalPath(['eq','compressor','limiter','eq2','compressor2','limiter2']),['dc','eq','compressor','limiter','eq2','compressor2','limiter2']);
});

const choicesFor=(chain,index)=>fxSlotChoices(validateFxChain(chain),index);
const choice=(rows,name)=>rows.find(row=>row.name===name);

test('slot list: one row for each effect, with the one in the slot marked',()=>{
 const rows=choicesFor(null,1);
 assert.deepEqual(rows.map(row=>fxEffectOf(row.name)),[...FX_EFFECTS]);
 assert.deepEqual(rows.filter(row=>row.current).map(row=>row.name),['phaser']);
 assert.ok(rows.every(row=>!row.disabled));
});

test('slot list: an effect that is in the chain is offered as its second copy, one that is out by its own name',()=>{
 const rows=choicesFor({order:WITH_DELAY_2},0);
 assert.ok(choice(rows,'distortion').current);
 assert.ok(choice(rows,'phaser'),'the phaser is out');
 assert.ok(choice(rows,'eq2')&&!choice(rows,'eq'));
});

test('slot list: with both copies in other slots an effect cannot be picked; in the slot of a copy that copy is the current one',()=>{
 const other=choice(choicesFor({order:WITH_DELAY_2},0),'delay');
 assert.equal(other.disabled,true);assert.equal(other.current,false);
 const own=choicesFor({order:WITH_DELAY_2},1).filter(row=>fxEffectOf(row.name)==='delay');
 assert.deepEqual(own,[{name:'delay2',current:true,disabled:false}]);
});

test('slot list: with both copies out, the second has a row of its own only when it holds settings',()=>{
 const order=['distortion','eq2','phaser','eq','compressor','limiter'];
 const delays=chain=>choicesFor(chain,0).filter(row=>fxEffectOf(row.name)==='delay').map(row=>row.name);
 assert.deepEqual(delays({order}),['delay']);
 assert.deepEqual(delays({order,delay2:{timeMs:500}}),['delay','delay2']);
});

test('picking an effect puts it in the slot and changes no other; a name from another slot is refused',()=>{
 const order=[...DEFAULT_FX_ORDER];
 assert.deepEqual(pickFxEffect(order,1,'delay2'),WITH_DELAY_2);
 assert.deepEqual(order,DEFAULT_FX_ORDER,'the input is not changed');
 assert.deepEqual(pickFxEffect(order,1,'phaser'),order,'the one that is there');
 assert.throws(()=>pickFxEffect(order,1,'delay'),RangeError);
 assert.throws(()=>pickFxEffect(order,1,'reverb'),RangeError);
 for(const index of [-1,6,1.5])assert.throws(()=>pickFxEffect(order,index,'delay2'),RangeError);
});
