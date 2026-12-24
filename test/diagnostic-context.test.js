// Diagnostics bundle helpers (src/diagnostic-context.js) and where the studio uses them.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultFxChain,defaultMasterStage} from '../src/fx-chains.js';
import {fxDiagnostics,storageUsage,storedSettings,traceStorageFailures} from '../src/diagnostic-context.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
function memoryStorage(data){
 const keys=Object.keys(data);
 return {get length(){return keys.length},key:i=>keys[i]??null,getItem:k=>data[k]??null};
}

test('effects: what is on in each chain, in running order, with delays, mutes and Align chains',()=>{
 const drums=defaultFxChain();drums.order=['limiter','compressor','distortion','phaser','delay'];
 drums.compressor.enabled=true;drums.limiter.enabled=true;
 const synth=defaultFxChain();synth.distortion.enabled=true;
 const master=defaultMasterStage();master.limiter.enabled=true;
 const fx=fxDiagnostics({synth,drums,master},{drums:{mute:true}},{align:true});
 assert.deepEqual(fx.drums.on,['limiter','compressor'],'in the order they run');
 assert.equal(fx.drums.latencyMs,12);
 assert.equal(fx.drums.mute,true);
 assert.deepEqual(fx.synth.on,['distortion']);
 assert.deepEqual(fx.master.on,['limiter']);
 assert.equal(fx.align.enabled,true);
 assert.ok(Math.abs(fx.align.delayMs.synth-9.2)<1e-9);
 assert.equal(fx.align.delayMs.drums,0);
 assert.deepEqual(fxDiagnostics(null,null).align.delayMs,{synth:0,drums:0},'nothing set: defaults, Align off');
});

test('settings: every short stored value of the studio, libraries left out; storage use by key',()=>{
 const storage=memoryStorage({'project6581.fx-align':'on','project6581.release-silence':'off',
  'project6581.user-presets':'x'.repeat(5000),'other-app.key':'1'});
 assert.deepEqual(storedSettings(storage),{'fx-align':'on','release-silence':'off'});
 const use=storageUsage(storage);
 assert.equal(use.keys,3,'only the studio keys');
 assert.equal(Object.keys(use.largest)[0],'user-presets');
 const broken={get length(){throw new Error('denied')}};
 assert.ok(storedSettings(broken).error&&storageUsage(broken).error,'unreadable storage is reported, not thrown');
});

test('a failed storage write is logged and still throws for the caller',()=>{
 const proto={setItem(){const e=new Error('full');e.name='QuotaExceededError';throw e}},logged=[];
 const undo=traceStorageFailures(proto,(type,details)=>logged.push([type,details]));
 assert.throws(()=>proto.setItem('project6581.user-presets','abc'),/full/);
 assert.deepEqual(logged,[['storage-write-failed',{key:'project6581.user-presets',chars:3,error:'QuotaExceededError'}]]);
 undo();
 assert.throws(()=>proto.setItem('k','v'));
 assert.equal(logged.length,1,'undone');
});

test('the studio puts effects, settings, storage and startup failures in the bundle, and logs MIDI devices',()=>{
 const studio=read('src/sid-studio.js');
 assert.match(studio,/fx:\(\(\)=>\{try\{return fxDiagnostics\(readFxChainsDom\(\$\),readFxMutesDom\(\$\)/);
 assert.match(studio,/preferences:storedSettings\(globalThis\.localStorage\),storage:storageUsage\(globalThis\.localStorage\)/);
 assert.match(studio,/startupFailures:guard\.failed\(\)/);
 assert.match(studio,/traceStorageFailures\(globalThis\.Storage\.prototype,/);
 assert.match(studio,/onDevice:port=>\{if\(port\)traceStudio\('midi-device',/);
 assert.match(read('src/midi-input.js'),/function onStateChange\(event\)\{\n  onDevice\(event\?\.port\?\?null\);/);
});

test('effects: the EQ is one of the six, and is listed when it is on (agents/fx-eq-plan.md, E4)',()=>{
 const synth=defaultFxChain();
 synth.eq.enabled=true;synth.compressor.enabled=true;
 const fx=fxDiagnostics({synth,drums:defaultFxChain(),master:defaultMasterStage()},null);
 assert.deepEqual(fx.synth.on,['eq','compressor'],'in the order they run');
 assert.equal(fx.synth.latencyMs,6,'the EQ adds none');
 assert.equal(fx.effects.length,6);
 assert.ok(fx.effects.includes('eq'));
 assert.equal(fx.synth.order.length,6);
});
