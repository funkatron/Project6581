import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {repairWithDefaults} from '../src/repair-with-defaults.js';
import {defaultMasterFx,validateMasterFx} from '../src/master-fx.js';
import {defaultPresetSettings,validatePresetSettings} from '../src/preset-library.js';

test('a valid value passes through with nothing repaired',()=>{
 const fx={...defaultMasterFx(),distortion:{...defaultMasterFx().distortion,voice:'fuzz',drive:20}};
 const {value,repaired}=repairWithDefaults(fx,defaultMasterFx(),validateMasterFx);
 assert.deepEqual(value,validateMasterFx(fx));
 assert.deepEqual(repaired,[]);
});

test('a bad distortion voice falls back to its default and the good fields stay',()=>{
 const fx=defaultMasterFx();
 fx.distortion={...fx.distortion,enabled:true,voice:'',drive:20};
 fx.delay={...fx.delay,mix:0.6};
 assert.throws(()=>validateMasterFx(fx));
 const {value,repaired}=repairWithDefaults(fx,defaultMasterFx(),validateMasterFx);
 assert.equal(value.distortion.voice,defaultMasterFx().distortion.voice);
 assert.equal(value.distortion.enabled,true);
 assert.equal(value.distortion.drive,20);
 assert.equal(value.delay.mix,0.6);
 assert.deepEqual(repaired,['distortion.voice']);
});

test('several bad fields each fall back on their own',()=>{
 const fx=defaultMasterFx();
 fx.distortion.tone=0;
 fx.limiter.release=Number.NaN;
 fx.compressor.ratio=8;
 const {value,repaired}=repairWithDefaults(fx,defaultMasterFx(),validateMasterFx);
 assert.equal(value.distortion.tone,defaultMasterFx().distortion.tone);
 assert.equal(value.limiter.release,defaultMasterFx().limiter.release);
 assert.equal(value.compressor.ratio,8);
 assert.deepEqual(repaired.sort(),['distortion.tone','limiter.release']);
});

test('a value that is not an object gives the defaults',()=>{
 const {value}=repairWithDefaults('nonsense',defaultMasterFx(),validateMasterFx);
 assert.deepEqual(value,validateMasterFx(defaultMasterFx()));
});

test('preset settings keep the sound when a performance select is empty',()=>{
 const settings=defaultPresetSettings();
 settings.performance.arp.pattern='';
 settings.performance.game.style='';
 settings.performance.masterBpm=133;
 settings.sound.engines[0].filter.cutoff=2500;
 const {value,repaired}=repairWithDefaults(settings,defaultPresetSettings(),validatePresetSettings);
 assert.equal(value.performance.arp.pattern,defaultPresetSettings().performance.arp.pattern);
 assert.equal(value.performance.game.style,defaultPresetSettings().performance.game.style);
 assert.equal(value.performance.masterBpm,133);
 assert.equal(value.sound.engines[0].filter.cutoff,2500);
 assert.deepEqual(repaired.sort(),['performance.arp.pattern','performance.game.style']);
});

test('a field checked against another survives once that field is in',()=>{
 const settings=defaultPresetSettings();
 settings.sound.instrument={...settings.sound.instrument,voiceCount:6,unisonCount:3,mode:'poly'};
 settings.performance.arp.pattern='';
 const {value}=repairWithDefaults(settings,defaultPresetSettings(),validatePresetSettings);
 assert.equal(value.sound.instrument.voiceCount,6);
 assert.equal(value.sound.instrument.unisonCount,3);
});

test('defaults that fail their own check still throw',()=>{
 assert.throws(()=>repairWithDefaults({},{bad:true},()=>{throw new Error('no');}));
});

test('the studio reads the effect chains and preset snapshots leniently',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 const body=name=>studio.slice(studio.indexOf('function '+name+'('),studio.indexOf('\n}\n',studio.indexOf('function '+name+'(')));
 assert.match(body('readFxChainsFromDom'),/readPageState\('fx-chains'/);
 assert.match(body('snapshotPresetSettings'),/readPageState\('preset'/);
 assert.match(body('readPageState'),/repairWithDefaults\(/);
});
