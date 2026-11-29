import test from 'node:test';
import assert from 'node:assert/strict';
import {compressorAudioParams,defaultMasterFx,floatFrameToPcm16,validateMasterFx} from '../src/master-fx.js';

test('a missing master FX block is a bypassed compressor',()=>{
 const fx=validateMasterFx(undefined);
 assert.deepEqual(fx,defaultMasterFx());
 assert.equal(fx.compressor.enabled,false);
 const params=compressorAudioParams(fx.compressor);
 assert.equal(params.dry,1);
 assert.equal(params.wet,0);
 assert.equal(params.ratio,1);
});

test('an enabled compressor uses the wet path and makeup gain',()=>{
 const fx=validateMasterFx({compressor:{enabled:true,threshold:-24,ratio:4,makeup:6}});
 const params=compressorAudioParams(fx.compressor);
 assert.equal(params.dry,0);
 assert.equal(params.wet,1);
 assert.equal(params.threshold,-24);
 assert.equal(params.ratio,4);
 assert.ok(Math.abs(params.makeup-10**(6/20))<1e-9);
});

test('compressor settings outside the sliders are rejected',()=>{
 assert.throws(()=>validateMasterFx({compressor:{enabled:true,threshold:-80,ratio:4,makeup:0}}),RangeError);
 assert.throws(()=>validateMasterFx({compressor:{enabled:true,threshold:-12,ratio:0,makeup:0}}),RangeError);
});

test('the WAV tap converts a stereo frame to one 16-bit sample',()=>{
 assert.equal(floatFrameToPcm16(1,-1),0);
 assert.equal(floatFrameToPcm16(1,1),32767);
 assert.equal(floatFrameToPcm16(-2,0),-32767);
});
