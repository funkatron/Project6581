// Level retune (agents/level-retune-plan.md, L2.4): Drums trims saved before it come down
// DRUMS_TRIM_SHIFT_DB (18.5) when read, once, and data saved with the old drum Boost is left to
// the boost conversion, which lowers it itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import {hasBoost,lowerOldGroove,lowerOldKit,lowerOldPresetSettings} from '../src/drums-trim-shift.js';
import {FACTORY_DRUM_KITS,validateKitDefinition} from '../src/drum-kits.js';
import {buildDrumGroove,validateDrumGroove} from '../src/drum-groove.js';
import {defaultPresetSettings,validatePresetSettings} from '../src/preset-library.js';
import {defaultDrumsFxChain} from '../src/fx-chains.js';
import {createDefaultEngines} from '../src/sid-engines.js';

const OLD=27,NEW=8.5,BOOST=24,DEFAULT=5.5;
const clone=value=>structuredClone(value);
const withBoost=rows=>rows.map(row=>({...row,outputBoostDb:BOOST}));
const sidRow=()=>({model:8580,filter:{cutoff:3000,resonance:20,volume:100,mode:'lowpass'}});

test('hasBoost: true only when a row carries outputBoostDb',()=>{
 assert.equal(hasBoost([sidRow(),sidRow(),sidRow()]),false);
 assert.equal(hasBoost([sidRow(),{...sidRow(),outputBoostDb:0},sidRow()]),true);
 assert.equal(hasBoost(undefined),false);
 assert.equal(hasBoost([null,undefined]),false);
});

test('a kit: an explicit trim and its chain\'s trim drop 18.5; the kit given is not changed',()=>{
 const kit={...clone(FACTORY_DRUM_KITS[1]),trim:OLD,fx:{...defaultDrumsFxChain(),trim:OLD}};
 const lowered=lowerOldKit(kit);
 assert.equal(lowered.trim,NEW);
 assert.equal(lowered.fx.trim,NEW);
 assert.equal(kit.trim,OLD);assert.equal(kit.fx.trim,OLD);
 const safe=validateKitDefinition(lowered);
 assert.equal(safe.trim,NEW);
 assert.deepEqual(validateKitDefinition(safe),safe,'validating again changes nothing');
});

test('a kit with boosts is left alone; its validated trim is the old trim plus the top boost, less 18.5',()=>{
 const base=clone(FACTORY_DRUM_KITS[1]);
 const {trim:_trim,...rest}=base;
 const old={...rest,sids:withBoost(base.sids),fx:{...defaultDrumsFxChain(),trim:-3}};
 assert.equal(lowerOldKit(old),old);
 const safe=validateKitDefinition(lowerOldKit(old));
 assert.equal(safe.trim,-3+BOOST-18.5);
 assert.equal(safe.fx.trim,-3+BOOST-18.5);
 assert.deepEqual(validateKitDefinition(safe),safe);
});

test('a kit without a trim keeps none and validates to the default',()=>{
 const {trim:_trim,...untrimmed}=clone(FACTORY_DRUM_KITS[1]);
 const lowered=lowerOldKit(untrimmed);
 assert.equal('trim' in lowered,false);
 assert.equal(validateKitDefinition(lowered).trim,DEFAULT);
});

test('a groove: drumTrim, or its chain\'s trim, drops 18.5',()=>{
 const groove=buildDrumGroove({name:'g',drumSids:[sidRow(),sidRow(),sidRow()],drumTrim:OLD});
 assert.equal(lowerOldGroove(groove).drumTrim,NEW);
 assert.equal(groove.drumTrim,OLD);
 const withFx={...groove,drumTrim:null,drumFx:{...defaultDrumsFxChain(),trim:OLD}};
 const lowered=lowerOldGroove(withFx);
 assert.equal(lowered.drumFx.trim,NEW);
 assert.equal(lowered.drumTrim,null,'no trim stays no trim');
 assert.equal(withFx.drumFx.trim,OLD);
});

test('a version 1 groove is lowered by its validator and comes back as version 2, so a second pass changes nothing',()=>{
 const groove=buildDrumGroove({name:'g',drumSids:[sidRow(),sidRow(),sidRow()],drumTrim:OLD});
 assert.equal(groove.version,2);
 assert.equal(groove.drumTrim,OLD,'a current groove keeps its trim');
 const safe=validateDrumGroove({...groove,version:1});
 assert.equal(safe.drumTrim,NEW);
 assert.equal(safe.version,2);
 assert.deepEqual(validateDrumGroove(safe),safe);
 const fx=validateDrumGroove({...groove,version:1,drumTrim:null,drumFx:{...defaultDrumsFxChain(),trim:OLD}});
 assert.equal(fx.drumFx.trim,NEW);
 assert.throws(()=>validateDrumGroove({...groove,version:3}),RangeError);
});

test('a groove with boosts is left alone: on its three SID rows, or on SID 4\'s slice when it has no rows',()=>{
 const groove=buildDrumGroove({name:'g',drumSids:[sidRow(),sidRow(),sidRow()]});
 const old={...groove,version:1,drumSids:withBoost(groove.drumSids),drumFx:{...defaultDrumsFxChain(),trim:-3}};
 assert.equal(lowerOldGroove(old),old);
 const safe=validateDrumGroove(old);
 assert.equal(safe.drumFx.trim,-3+BOOST-18.5);
 assert.deepEqual(validateDrumGroove(safe),safe);
 const legacy={...groove,version:1,drumSids:null,drumEngine:{...createDefaultEngines(6581)[3],outputBoostDb:BOOST}};
 assert.equal(lowerOldGroove(legacy),legacy);
 assert.equal(validateDrumGroove(legacy).drumTrim,DEFAULT,'the default boost becomes the default trim');
});

function settingsWithDrums(trim){
 const settings=defaultPresetSettings();
 if(trim===undefined)delete settings.sound.fx.drums.trim;
 else settings.sound.fx.drums.trim=trim;
 return settings;
}

test('preset settings: the Drums trim drops 18.5, the Synth trim stays',()=>{
 const settings=settingsWithDrums(OLD);
 settings.sound.fx.synth.trim=-4;
 const lowered=lowerOldPresetSettings(settings);
 assert.equal(lowered.sound.fx.drums.trim,NEW);
 assert.equal(lowered.sound.fx.synth.trim,-4);
 assert.equal(settings.sound.fx.drums.trim,OLD,'the settings given are not changed');
 const safe=validatePresetSettings(lowered);
 assert.equal(safe.sound.fx.drums.trim,NEW);
 assert.deepEqual(validatePresetSettings(safe),safe);
});

test('preset settings with boosts are left alone; the validated trim is the old trim plus the top boost, less 18.5',()=>{
 const settings=settingsWithDrums(-3);
 settings.sound.engines.forEach((engine,i)=>{engine.outputBoostDb=i<3?0:BOOST});
 assert.equal(lowerOldPresetSettings(settings),settings);
 const safe=validatePresetSettings(lowerOldPresetSettings(settings));
 assert.equal(safe.sound.fx.drums.trim,-3+BOOST-18.5);
 assert.deepEqual(validatePresetSettings(safe),safe);
});

test('preset settings: a boost on a synth SID only does not stop the lowering (only SID 4–6 boosts are converted)',()=>{
 const settings=settingsWithDrums(OLD);
 settings.sound.engines[0].outputBoostDb=0;
 assert.equal(validatePresetSettings(lowerOldPresetSettings(settings)).sound.fx.drums.trim,NEW);
});

test('preset settings without a Drums trim, without a Drums chain, or with effects from before v7 are returned as they are',()=>{
 const missing=settingsWithDrums(undefined);
 assert.equal('trim' in lowerOldPresetSettings(missing).sound.fx.drums,false);
 assert.equal(validatePresetSettings(lowerOldPresetSettings(missing)).sound.fx.drums.trim,DEFAULT);
 const noDrums=defaultPresetSettings();
 delete noDrums.sound.fx.drums;
 assert.equal(lowerOldPresetSettings(noDrums),noDrums);
 const noFx=defaultPresetSettings();
 delete noFx.sound.fx;
 assert.equal(lowerOldPresetSettings(noFx),noFx);
 assert.equal(lowerOldPresetSettings(null),null);
});
