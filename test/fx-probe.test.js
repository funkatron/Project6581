import test from 'node:test';
import assert from 'node:assert/strict';
import {FX_PROBE_CASES,PROBE_CLICK_FRAME,fillTestSignal,firstArrival,formatFxProbe,probeSettings,readLiveLoad,runFxProbe} from '../src/fx-probe.js';
import {validateMasterFx} from '../src/master-fx.js';

test('probe settings switch on only the named effects and stay valid',()=>{
 for(const probeCase of FX_PROBE_CASES){
  const fx=validateMasterFx(probeSettings(probeCase.effects));
  for(const name of ['distortion','compressor','delay','limiter'])
   assert.equal(fx[name].enabled,probeCase.effects.includes(name),probeCase.id+' '+name);
  assert.equal(fx.phaser.enabled,probeCase.effects.includes('phaser')||probeCase.effects.includes('flanger'));
 }
 assert.equal(probeSettings(['flanger']).phaser.mode,'flanger');
});

test('first arrival is the first sample above 1% of the peak',()=>{
 const samples=new Float32Array(100);
 samples[40]=0.001;samples[50]=0.2;samples[60]=1;
 assert.equal(firstArrival(samples),50);
 assert.equal(firstArrival(new Float32Array(10)),-1);
});

test('the test signal is repeatable and stays inside full scale',()=>{
 const a=[new Float32Array(48000),new Float32Array(48000)],b=[new Float32Array(48000),new Float32Array(48000)];
 fillTestSignal(a[0],a[1],48000);fillTestSignal(b[0],b[1],48000);
 assert.deepEqual(a[0],b[0]);
 assert.ok(a[0].some(value=>value!==0));
 assert.ok(a[0].every(value=>Math.abs(value)<1)&&a[1].every(value=>Math.abs(value)<1));
});

/** A stand-in OfflineAudioContext that plays the source back `delay` frames late. */
function fakeOffline(delayFor){
 return class{
  constructor(channels,frames,sampleRate){this.frames=frames;this.sampleRate=sampleRate;this.destination={};this.currentTime=0}
  createBuffer(channels,frames){const data=[new Float32Array(frames),new Float32Array(frames)];return {getChannelData:i=>data[i]}}
  createBufferSource(){const source={buffer:null,start(){},connect(){}};this.source=source;return source}
  async startRendering(){
   const input=this.source.buffer.getChannelData(0),out=new Float32Array(this.frames),delay=delayFor();
   for(let i=delay;i<this.frames;i++)out[i]=input[i-delay];
   return {getChannelData:()=>out};
  }
 };
}

test('the probe reports latency from the click and load from the render time',async()=>{
 let clock=0;
 const cases=[{id:'direct',label:'Reference',effects:[],direct:true},{id:'late',label:'Late',effects:[],direct:true}];
 let current=null;
 const report=await runFxProbe({OfflineContext:fakeOffline(()=>current==='Late'?480:0),sampleRate:48000,seconds:2,passes:2,cases,
  onProgress:label=>{current=label},
  now:()=>{clock+=current==='Late'?30:10;return clock}});
 const [direct,late]=report.rows;
 assert.equal(direct.latencyMs,0);
 assert.equal(late.latencyMs,10);
 assert.equal(direct.renderMsPerSecond,5);
 assert.equal(late.renderMsPerSecond,15);
 assert.ok(Math.abs(late.extraLoadPercent-1)<1e-9);
 assert.equal(typeof formatFxProbe(report),'string');
 assert.equal(typeof formatFxProbe(report,{averageLoad:0.2,peakLoad:0.4,underrunRatio:0}),'string');
 assert.equal(PROBE_CLICK_FRAME%128,0);
});

test('a case that fails is reported and the rest still run',async()=>{
 let count=0;
 const Broken=class extends fakeOffline(()=>0){
  constructor(...args){super(...args);if(++count===1)throw new Error('no context')}
 };
 const cases=[{id:'direct',label:'A',effects:[],direct:true},{id:'b',label:'B',effects:[],direct:true}];
 const report=await runFxProbe({OfflineContext:Broken,seconds:1,passes:1,cases,now:()=>0});
 assert.ok(report.rows[0].error);
 assert.equal(report.rows[1].error,undefined);
 await assert.rejects(runFxProbe({OfflineContext:null}));
});

test('live load: null without renderCapacity, a reading where it exists, null on timeout',async()=>{
 assert.equal(await readLiveLoad({}),null);
 const listeners=[];
 const capacity={start(){queueMicrotask(()=>listeners.forEach(fn=>fn({averageLoad:0.25,peakLoad:0.5,underrunRatio:0})))},stop(){},
  addEventListener:(type,fn)=>listeners.push(fn),removeEventListener(){}};
 assert.deepEqual(await readLiveLoad({renderCapacity:capacity},{setTimer(){}}),{averageLoad:0.25,peakLoad:0.5,underrunRatio:0});
 const silent={start(){},stop(){},addEventListener(){},removeEventListener(){}};
 assert.equal(await readLiveLoad({renderCapacity:silent},{setTimer:fn=>fn()}),null);
});
