import test from 'node:test';
import assert from 'node:assert/strict';
import {compressorAudioParams,defaultMasterFx,delayAudioParams,delayTimeSeconds,distortionAudioParams,distortionCompensation,distortionCurve,distortionProcess,distortionShape,floatFrameToPcm16,validateMasterFx} from '../src/master-fx.js';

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

function bandEnergy(samples,highHz,lowHz,sampleRate,skip){
 const highMix=1-Math.exp(-2*Math.PI*highHz/sampleRate);
 const lowMix=1-Math.exp(-2*Math.PI*lowHz/sampleRate);
 let highState=0;
 let lowState=0;
 let energy=0;
 for(let i=0;i<samples.length;i++){
  highState+=(samples[i]-highState)*highMix;
  const high=samples[i]-highState;
  lowState+=(high-lowState)*lowMix;
  if(i<skip)continue;
  energy+=lowState*lowState;
 }
 return energy;
}

test('default drive bites a pulse and lifts the top end',()=>{
 const params=distortionAudioParams({enabled:true,drive:12,tone:14000,mix:1,level:0});
 assert.equal(params.drive,1);
 assert.equal(params.wet,1);
 assert.equal(params.dry,0);
 assert.ok(params.edge>14);
 assert.ok(params.scoop<-14);
 assert.ok(params.presence>10);
 assert.equal(params.tone,14000);
 assert.equal(defaultMasterFx().distortion.tone,14000);
 const sampleRate=44100;
 const period=Math.round(sampleRate/110);
 const count=period*4;
 const input=new Float32Array(count);
 for(let i=0;i<input.length;i++){
  input[i]=i%period<period/2?0.22:-0.22;
 }
 const processed=distortionProcess(input,12,14000,sampleRate);
 const wet=new Float32Array(processed.length);
 for(let i=0;i<processed.length;i++)wet[i]=processed[i]*params.level;
 const highDry=bandEnergy(input,4000,18000,sampleRate,period);
 const highWet=bandEnergy(wet,4000,18000,sampleRate,period);
 const midDry=bandEnergy(input,400,1200,sampleRate,period);
 const midWet=bandEnergy(wet,400,1200,sampleRate,period);
 assert.ok(Math.sqrt(highWet/highDry)>3);
 assert.ok(Math.sqrt(midWet/midDry)<0.85);
 let dry=0;
 let level=0;
 for(let i=period;i<count;i++){
  dry+=input[i]*input[i];
  level+=wet[i]*wet[i];
 }
 const loudness=Math.sqrt(level/dry);
 assert.ok(loudness<1.15);
 assert.ok(loudness>0.85);
 assert.ok(Math.abs(distortionCompensation(0)-1)<0.15);
});

test('the clip is quiet at zero drive and asymmetric at the default',()=>{
 const clean=distortionCurve(0);
 assert.equal(clean[(clean.length-1)/2],0);
 assert.ok(Math.abs(clean[Math.round((clean.length-1)*0.6)]-Math.tanh(0.2))<0.02);
 const driven=distortionCurve(12);
 assert.equal(driven[(driven.length-1)/2],0);
 const up=distortionShape(0.05,12);
 const down=distortionShape(-0.05,12);
 assert.ok(up>0.8);
 assert.ok(Math.abs(down)<up-0.2);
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
