import test from 'node:test';
import assert from 'node:assert/strict';
import {compressorAudioParams,defaultMasterFx,delayAudioParams,delayTimeSeconds,distortionAudioParams,distortionCompensation,distortionCurve,distortionEdgeDb,distortionPresenceDefault,distortionProcess,distortionScoopDb,distortionShape,floatFrameToPcm16,fxBypassed,limiterAudioParams,limiterCeilingCurve,phaserAudioParams,sweepFeedbackGain,sweepScreamCurve,validateMasterFx} from '../src/master-fx.js';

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

test('a compressor-only preset gains bypassed distortion and delay, both inputs on',()=>{
 const fx=validateMasterFx({compressor:{enabled:true,threshold:-24,ratio:4,makeup:6}});
 assert.deepEqual(fx.input,{keys:true,drums:true});
 assert.deepEqual(Object.keys(fx).sort(),['compressor','delay','distortion','input','limiter','phaser']);
 assert.equal(fx.limiter.enabled,false,'older patches gain a limiter that is off');
 assert.equal(fx.distortion.enabled,false);
 assert.equal(fx.delay.enabled,false);
 assert.equal(fx.phaser.enabled,false);
 assert.equal(fx.compressor.enabled,true);
});

test('an old split patch loads as the one shared chain from its top-level inserts',()=>{
 const fx=validateMasterFx({
  bus:'split',
  distortion:{enabled:false,drive:3,tone:14000,presence:14,mix:1,level:0},
  keys:{distortion:{enabled:true,drive:9,tone:9000,presence:2,mix:1,level:0}},
  drums:{distortion:{enabled:true,drive:18,tone:8000,presence:2,mix:1,level:-2}},
  compressor:{enabled:true,threshold:-20,ratio:3,makeup:2}
 });
 assert.deepEqual(fx.input,{keys:true,drums:true});
 assert.equal(fx.distortion.enabled,false);
 assert.equal(fx.distortion.drive,3);
 assert.equal(fx.compressor.ratio,3);
 assert.ok(!('bus' in fx)&&!('keys' in fx)&&!('drums' in fx));
 // Any old bus name is ignored now that there is one chain.
 assert.deepEqual(validateMasterFx({bus:'aux'}),defaultMasterFx());
});

test('fx input: per bus on/off, both off is Bypass; bad values are rejected',()=>{
 assert.deepEqual(validateMasterFx({input:{keys:false}}).input,{keys:false,drums:true});
 assert.equal(fxBypassed(validateMasterFx({input:{keys:false,drums:false}})),true);
 assert.equal(fxBypassed(validateMasterFx({})),false);
 assert.throws(()=>validateMasterFx({input:{keys:'yes'}}),TypeError);
 assert.throws(()=>validateMasterFx({input:true}),TypeError);
 const again=validateMasterFx(JSON.parse(JSON.stringify(validateMasterFx({input:{keys:true,drums:false}}))));
 assert.deepEqual(again.input,{keys:true,drums:false},'round trip');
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

test('a bypassed phaser is a straight wire and an old preset gains one',()=>{
 const params=phaserAudioParams(defaultMasterFx().phaser);
 assert.equal(params.dry,1);
 assert.equal(params.wet,0);
 assert.equal(params.phaser,0);
 assert.equal(params.flanger,0);
 assert.equal(params.feedback,0);
 const legacy=validateMasterFx({compressor:{enabled:true,threshold:-18,ratio:4,makeup:0}});
 assert.equal(legacy.phaser.enabled,false);
 assert.equal(legacy.phaser.mode,'phaser');
 assert.equal(legacy.phaser.stereo,false);
});

test('phaser and flanger share the knobs and stereo flips the right side',()=>{
 const phase=phaserAudioParams({enabled:true,mode:'phaser',stereo:false,rate:0.5,depth:1,feedback:1,mix:0.4});
 assert.equal(phase.dry,1);
 assert.equal(phase.wet,0.4);
 assert.equal(phase.phaser,1);
 assert.equal(phase.flanger,0);
 assert.equal(phase.feedback,sweepFeedbackGain(1));
 assert.equal(phase.rightSign,1);
 assert.equal(phase.phaseDepth,1100);
 const flange=phaserAudioParams({enabled:true,mode:'flanger',stereo:true,rate:3,depth:0.5,feedback:0.8,mix:0.7});
 assert.equal(flange.phaser,0);
 assert.equal(flange.flanger,1);
 assert.equal(flange.rightSign,-1);
 assert.equal(flange.flangeDepth,0.00125);
 assert.ok(Math.abs(flange.feedback-1.2)<1e-9);
});

test('the scream clip is quiet at zero and flattens before it runs away',()=>{
 const curve=sweepScreamCurve();
 assert.equal(curve[(curve.length-1)/2],0);
 assert.ok(Math.abs(curve[curve.length-1]-Math.tanh(1))<1e-6);
 assert.ok(curve[Math.round((curve.length-1)*0.75)]>0.4);
});

test('phaser settings outside the sliders are rejected',()=>{
 assert.throws(()=>validateMasterFx({phaser:{mode:'chorus',enabled:true,stereo:false,rate:0.4,depth:0.5,feedback:0.2,mix:0.5}}),RangeError);
 assert.throws(()=>validateMasterFx({phaser:{mode:'phaser',enabled:true,stereo:false,rate:0.4,depth:0.5,feedback:1.2,mix:0.5}}),RangeError);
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
 const processed=distortionProcess(input,12,14000,params.presence,'metal',sampleRate);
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
 assert.ok(Math.abs(distortionCompensation(0,0,'metal')-1)<0.15);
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

test('a saved distortion block gains Metal and its presence starting point',()=>{
 const fx=validateMasterFx({distortion:{enabled:true,drive:12,tone:14000,mix:1,level:0}});
 assert.equal(fx.distortion.voice,'metal');
 assert.equal(fx.distortion.presence,14);
 const crunch=validateMasterFx({distortion:{voice:'crunch',enabled:true,drive:12,tone:14000,mix:1,level:0}});
 assert.equal(crunch.distortion.presence,distortionPresenceDefault('crunch'));
 assert.equal(crunch.distortion.presence,6);
});

test('the three voices clip and scoop differently',()=>{
 const metal=distortionScoopDb(12,'metal');
 const crunch=distortionScoopDb(12,'crunch');
 assert.ok(metal<-14);
 assert.ok(crunch<0);
 assert.ok(crunch>metal);
 assert.equal(distortionScoopDb(12,'fuzz'),0);
 assert.ok(distortionEdgeDb(12,'metal')>distortionEdgeDb(12,'crunch'));
 assert.ok(distortionEdgeDb(12,'crunch')>distortionEdgeDb(12,'fuzz'));
 const fuzzUp=distortionShape(0.2,12,'fuzz');
 const fuzzDown=distortionShape(-0.2,12,'fuzz');
 assert.ok(Math.abs(fuzzUp+fuzzDown)<0.02);
});

test('presence adds top end without changing the clip',()=>{
 const sampleRate=44100;
 const period=Math.round(sampleRate/110);
 const count=period*4;
 const input=new Float32Array(count);
 for(let i=0;i<input.length;i++){
  input[i]=i%period<period/2?0.22:-0.22;
 }
 const open=distortionProcess(input,12,14000,14,'metal',sampleRate);
 const shut=distortionProcess(input,12,14000,0,'metal',sampleRate);
 const openGain=distortionCompensation(12,14,'metal');
 const shutGain=distortionCompensation(12,0,'metal');
 const openWet=new Float32Array(open.length);
 const shutWet=new Float32Array(shut.length);
 for(let i=0;i<open.length;i++){
  openWet[i]=open[i]*openGain;
  shutWet[i]=shut[i]*shutGain;
 }
 const openHigh=bandEnergy(openWet,4000,18000,sampleRate,period);
 const shutHigh=bandEnergy(shutWet,4000,18000,sampleRate,period);
 assert.ok(Math.sqrt(openHigh/shutHigh)>1.4);
});

test('distortion settings outside the sliders are rejected',()=>{
 assert.throws(()=>validateMasterFx({distortion:{enabled:true,drive:40,tone:5000,mix:1,level:0}}),RangeError);
 assert.throws(()=>validateMasterFx({distortion:{enabled:true,drive:6,tone:5000,mix:2,level:0}}),RangeError);
 assert.throws(()=>validateMasterFx({distortion:{voice:'wah',drive:6,tone:5000,mix:1,level:0}}),RangeError);
 assert.throws(()=>validateMasterFx({distortion:{presence:30,drive:6,tone:5000,mix:1,level:0}}),RangeError);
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

test('limiter: defaults, ranges, audio params',()=>{
 assert.deepEqual(defaultMasterFx().limiter,{enabled:false,input:0,ceiling:-0.3,release:120});
 assert.deepEqual(validateMasterFx({limiter:{enabled:true,input:6}}).limiter,{enabled:true,input:6,ceiling:-0.3,release:120});
 for(const bad of [{input:13},{input:-1},{ceiling:0.5},{ceiling:-13},{release:5},{release:2000},{enabled:'on'}])
  assert.throws(()=>validateMasterFx({limiter:bad}),JSON.stringify(bad));
 const off=limiterAudioParams({enabled:false});
 assert.equal(off.dry,1);assert.equal(off.wet,0);
 const on=limiterAudioParams({enabled:true,input:6,ceiling:-1,release:200});
 assert.equal(on.dry,0);assert.equal(on.wet,1);
 assert.ok(Math.abs(on.inputGain-10**(6/20))<1e-12);
 assert.equal(on.threshold,-1);assert.equal(on.ratio,20);assert.equal(on.knee,0);assert.equal(on.release,0.2);
 const again=validateMasterFx(JSON.parse(JSON.stringify(validateMasterFx({limiter:{enabled:true,ceiling:-2}}))));
 assert.equal(again.limiter.ceiling,-2,'round trip');
});

test('limiter clip curve never goes above the ceiling and is unity below it',()=>{
 for(const db of [-12,-6,-1,-0.3,0]){
  const c=10**(db/20);
  const curve=limiterCeilingCurve(c);
  let max=0;
  for(const v of curve)max=Math.max(max,Math.abs(v));
  assert.ok(max<=c,db+' dB: peak '+max+' > '+c);
  // Linear interpolation between points stays between them, so never above max either.
  const mid=Math.floor(curve.length/2);
  assert.equal(curve[mid],0);
  const i=mid+Math.floor((curve.length-1)/2*c*0.5);
  const x=i*2/(curve.length-1)-1;
  assert.ok(Math.abs(curve[i]-x)<1e-6,'unity below the ceiling');
 }
});
