import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FX_PROBE_CASES,PROBE_CLICK_FRAME,setupChains,fillTestSignal,firstArrival,formatFxProbe,probeSettings,readLiveLoad,runFxProbe} from '../src/fx-probe.js';
import {validateMasterFx} from '../src/master-fx.js';

test('probe settings switch on only the named effects and stay valid',()=>{
 for(const probeCase of FX_PROBE_CASES.filter(item=>!item.setup)){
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
  constructor(...args){super(...args);if(++count===2)throw new Error('no context')}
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

test('setup cases: both chains and the master stage, all off, the page as it is, or everything on',()=>{
 const off=setupChains('off');
 for(const chain of [off.synth,off.drums])assert.ok(['distortion','phaser','delay','compressor','limiter'].every(name=>!chain[name].enabled));
 const all=setupChains('all');
 for(const chain of [all.synth,all.drums])assert.ok(['distortion','phaser','delay','compressor','limiter'].every(name=>chain[name].enabled));
 assert.ok(all.master.compressor.enabled&&all.master.limiter.enabled);
 assert.equal(setupChains('current'),null,'no page state: no current case');
 const drums=off.drums;drums.limiter.enabled=true;
 const current=setupChains('current',{chains:{synth:off.synth,drums,master:off.master},align:true});
 assert.ok(current.drums.limiter.enabled);
 assert.equal(current.align,true);
});

test('the probe runs the current case only when the page effects are given',async()=>{
 const seen=[];
 const cases=FX_PROBE_CASES.filter(item=>item.setup);
 const Off=class{constructor(c,frames,rate){this.sampleRate=rate;this.destination={}}
  createBuffer(){return {getChannelData:()=>new Float32Array(8)}}
  createBufferSource(){return {connect(){},start(){}}}
  startRendering(){return Promise.resolve({getChannelData:()=>new Float32Array(8)})}};
 const run=async current=>(await runFxProbe({OfflineContext:Off,seconds:1,passes:1,cases,now:()=>0,current,onProgress:l=>seen.push(l)})).rows.map(row=>row.id);
 assert.deepEqual(await run(null),['setup-off','setup-all']);
 assert.deepEqual(await run({chains:{},align:false}),['setup-off','setup-current','setup-all']);
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(studio,/getCurrent:\(\)=>\{try\{return \{chains:readFxChainsDom\(\$\),align:fxAlign\.enabled\}\}/);
});

test('a setup row reports its later chain as its latency and lists both chains',()=>{
 const text=formatFxProbe({sampleRate:48000,seconds:1,rows:[
  {id:'direct',label:'No bus (reference)',latencyMs:0,loadPercent:0.1,extraLoadPercent:0},
  {id:'setup-current',label:'Setup: current',latencyMs:12,chainLatencyMs:{synth:0,drums:12},loadPercent:3,extraLoadPercent:2.9}]});
 assert.match(text,/Setup: current +12\.00 ms/);
 assert.match(text,/Setup: current: Synth 0\.00 ms, Drums 12\.00 ms/);
});
