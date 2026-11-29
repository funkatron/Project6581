import test from 'node:test';
import assert from 'node:assert/strict';
import {compressorAudioParams,defaultMasterFx,delayAudioParams,delayTimeSeconds,distortionAudioParams,distortionCurve,distortionShape,floatFrameToPcm16,validateMasterFx} from '../src/master-fx.js';

test('a missing master FX block bypasses distortion and the compressor',()=>{
 const fx=validateMasterFx(undefined);
 assert.deepEqual(fx,defaultMasterFx());
 assert.equal(fx.distortion.enabled,false);
 assert.equal(fx.compressor.enabled,false);
 const shaped=distortionAudioParams(fx.distortion);
 assert.equal(shaped.dry,1);
 assert.equal(shaped.wet,0);
 const params=compressorAudioParams(fx.compressor);
 assert.equal(params.dry,1);
 assert.equal(params.wet,0);
 assert.equal(params.ratio,1);
});

test('a compressor-only preset gains bypassed distortion and delay',()=>{
 const fx=validateMasterFx({compressor:{enabled:true,threshold:-24,ratio:4,makeup:6}});
 assert.equal(fx.distortion.enabled,false);
 assert.equal(fx.delay.enabled,false);
 assert.equal(fx.compressor.enabled,true);
});

test('synced delay follows the master tempo and keeps the dry sound',()=>{
 const delay={enabled:true,sync:true,division:0.75,timeMs:375,feedback:0.4,mix:0.35};
 const at120=delayAudioParams(delay,120);
 assert.equal(at120.dry,1);
 assert.equal(at120.wet,0.35);
 assert.equal(at120.send,1);
 assert.equal(at120.feedback,0.4);
 assert.ok(Math.abs(at120.time-0.375)<1e-9);
 assert.ok(Math.abs(delayTimeSeconds(delay,60)-0.75)<1e-9);
 const free=delayAudioParams({...delay,sync:false,timeMs:500},120);
 assert.equal(free.time,0.5);
});

test('a bypassed delay closes the send',()=>{
 const params=delayAudioParams(defaultMasterFx().delay,120);
 assert.equal(params.dry,1);
 assert.equal(params.wet,0);
 assert.equal(params.send,0);
 assert.equal(params.feedback,0);
});

test('default drive folds a pulse instead of only making it louder',()=>{
 const params=distortionAudioParams({enabled:true,drive:12,tone:2000,mix:1,level:0});
 assert.equal(params.drive,1);
 assert.equal(params.wet,1);
 assert.equal(params.dry,0);
 assert.ok(params.pre<1500);
 assert.ok(params.pre>400);
 assert.equal(params.tone,2000);
 const sr=44100;
 const mix=1-Math.exp(-2*Math.PI*params.pre/sr);
 const period=200;
 let state=0;
 const dry=[];
 const wet=[];
 for(let i=0;i<period*3;i++){
  const x=i%period<period/2?0.25:-0.25;
  state+=(x-state)*mix;
  const y=distortionShape(state,12)*params.level;
  if(i>=period){dry.push(x);wet.push(y)}
 }
 let input=0,output=0,dot=0;
 for(let i=0;i<dry.length;i++){
  input+=dry[i]*dry[i];
  output+=wet[i]*wet[i];
  dot+=dry[i]*wet[i];
 }
 const scale=dot/input;
 let error=0;
 for(let i=0;i<dry.length;i++){
  const delta=wet[i]-dry[i]*scale;
  error+=delta*delta;
 }
 assert.ok(error/output>0.1);
 const loudness=Math.sqrt(output/input);
 assert.ok(loudness<1.15);
 assert.ok(loudness>0.85);
});

test('the fold curve is quiet at zero drive and bends back on itself at the default',()=>{
 const clean=distortionCurve(0);
 assert.equal(clean[(clean.length-1)/2],0);
 assert.ok(Math.abs(clean[Math.round((clean.length-1)*0.6)]-Math.sin(0.2))<0.02);
 const folded=distortionCurve(12);
 assert.equal(folded[(folded.length-1)/2],0);
 let turns=0;
 for(let i=2;i<folded.length;i++){
  const previous=folded[i-1]-folded[i-2];
  const next=folded[i]-folded[i-1];
  if(previous*next<0)turns++;
 }
 assert.ok(turns>8);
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

test('distortion settings outside the sliders are rejected',()=>{
 assert.throws(()=>validateMasterFx({distortion:{enabled:true,drive:40,tone:5000,mix:1,level:0}}),RangeError);
 assert.throws(()=>validateMasterFx({distortion:{enabled:true,drive:6,tone:5000,mix:2,level:0}}),RangeError);
});

test('delay settings outside the note values are rejected',()=>{
 assert.throws(()=>validateMasterFx({delay:{enabled:true,sync:true,division:3,timeMs:375,feedback:0.2,mix:0.2}}),RangeError);
 assert.throws(()=>validateMasterFx({delay:{enabled:true,sync:false,division:0.75,timeMs:10,feedback:0.2,mix:0.2}}),RangeError);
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
