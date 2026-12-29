import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FX_PROBE_CASES,PROBE_CLICK_FRAME,PROBE_EQ,setupChains,fillTestSignal,firstArrival,formatFxProbe,formatLiveView,partCases,probeSettings,readLiveLoad,runFxProbe,setupLatencyMs,watchLiveLoad} from '../src/fx-probe.js';
import {mountFxProbe} from '../src/fx-probe-ui.js';
import {validateMasterFx} from '../src/master-fx.js';
import {FX_EFFECT_LATENCY_MS,validateFxChain} from '../src/fx-chains.js';

test('probe settings switch on only the named effects and stay valid',()=>{
 for(const probeCase of FX_PROBE_CASES.filter(item=>!item.setup&&!item.parts)){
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
 for(const chain of [off.synth,off.drums])assert.ok(['distortion','phaser','delay','eq','compressor','limiter'].every(name=>!chain[name].enabled));
 const all=setupChains('all');
 for(const chain of [all.synth,all.drums])assert.ok(['distortion','phaser','delay','eq','compressor','limiter'].every(name=>chain[name].enabled));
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
 assert.match(formatFxProbe({sampleRate:48000,seconds:1,rows:[]},null,'iPad · Safari 27.0.1'),/^Effects cost at 48000 Hz on iPad · Safari 27\.0\.1/);
});

/** A setup with distortion and delay on the Synth chain, nothing on Drums, the master limiter on. */
function sampleSetup(align=false){
 const off=setupChains('off');
 off.synth.distortion.enabled=true;off.synth.delay.enabled=true;off.master.limiter.enabled=true;
 return {chains:{synth:off.synth,drums:off.drums,master:off.master},align};
}

test('part cases: each chain and the master stage alone, then each effect that is on',()=>{
 assert.deepEqual(partCases(null),[]);
 const cases=partCases(sampleSetup());
 assert.deepEqual(cases.map(item=>item.label),['Synth chain','Synth: Distortion','Synth: Delay','Master stage']);
 const [chain,distortion]=cases;
 assert.ok(chain.chains.synth.distortion.enabled&&chain.chains.synth.delay.enabled);
 assert.ok(!chain.chains.master.limiter.enabled,'a chain part has the master stage off');
 assert.ok(distortion.chains.synth.distortion.enabled&&!distortion.chains.synth.delay.enabled);
 assert.ok(cases[3].chains.master.limiter.enabled&&!cases[3].chains.synth.distortion.enabled);
 assert.ok(cases.every(item=>item.label.length<=21&&item.setup==='current'));
 assert.deepEqual(partCases({chains:{},align:false}),[],'nothing on: no parts');
});

test('the probe lists the parts after the setup rows and says when nothing is on',async()=>{
 const Off=class{constructor(c,frames,rate){this.sampleRate=rate;this.destination={}}
  createBuffer(){return {getChannelData:()=>new Float32Array(8)}}
  createBufferSource(){return {connect(){},start(){}}}
  startRendering(){return Promise.resolve({getChannelData:()=>new Float32Array(8)})}};
 const cases=FX_PROBE_CASES.filter(item=>item.parts);
 const report=await runFxProbe({OfflineContext:Off,seconds:1,passes:1,cases,now:()=>0,current:sampleSetup()});
 assert.equal(report.parts,4);
 assert.ok(report.rows.every(row=>row.part));
 assert.match(formatFxProbe(report),/Your setup, part by part \(the rest off\)\nSynth chain/);
 const none=await runFxProbe({OfflineContext:Off,seconds:1,passes:1,cases,now:()=>0,current:{chains:{},align:false}});
 assert.equal(none.parts,0);
 assert.match(formatFxProbe(none),/part by part: no effects are on/);
 assert.equal((await runFxProbe({OfflineContext:Off,seconds:1,passes:1,cases,now:()=>0})).parts,null);
});

test('setup latency is worked out from the settings, with Align chains',()=>{
 assert.equal(setupLatencyMs(null),null);
 const plain=setupLatencyMs(sampleSetup());
 assert.equal(plain.synth,2.8);assert.equal(plain.drums,0);assert.equal(plain.master,6);
 assert.ok(Math.abs(plain.total-8.8)<1e-9);
 assert.deepEqual(plain.on,{synth:['Distortion','Delay'],drums:[],master:['Limiter']});
 const aligned=setupLatencyMs(sampleSetup(true));
 assert.equal(aligned.drums,2.8,'Align chains delays the drums to match');
});

test('the live view reads load, keeping up and the effects delay',()=>{
 const setup=setupLatencyMs(sampleSetup());
 const text=formatLiveView({load:{averageLoad:0.2,peakLoad:0.5,underrunRatio:0},clockRatio:0.9,setup,outputMs:10});
 assert.match(text,/20\.0% average, 50\.0% peak, no late blocks/);
 assert.match(text,/Audio keeping up: 90\.0% +\(falling behind/);
 assert.match(text,/Synth chain +2\.8 ms +Distortion, Delay/);
 assert.match(text,/Drums chain +0\.0 ms +off/);
 assert.match(text,/Effects delay: 8\.8 ms \+ device output 10\.0 ms = 18\.8 ms/);
 assert.match(formatLiveView({load:false}),/does not report it/);
 assert.match(formatLiveView({running:false}),/not running/);
});

test('watching live load reports every update and stops',()=>{
 assert.equal(watchLiveLoad({},()=>{}),null);
 const listeners=new Set();let stopped=false;
 const capacity={start(){},stop(){stopped=true},addEventListener:(t,fn)=>listeners.add(fn),removeEventListener:(t,fn)=>listeners.delete(fn)};
 const seen=[];
 const stop=watchLiveLoad({renderCapacity:capacity},reading=>seen.push(reading.averageLoad));
 for(const fn of listeners)fn({averageLoad:0.1});
 for(const fn of listeners)fn({averageLoad:0.3});
 stop();
 assert.deepEqual(seen,[0.1,0.3]);
 assert.ok(stopped&&listeners.size===0);
});

test('Watch live adds the live block on top of the report and stops when it is hidden',()=>{
 const make=id=>{const listeners=[];return {id,hidden:false,textContent:'',attrs:{},disabled:false,
  setAttribute(k,v){this.attrs[k]=v},getClientRects(){return this.hidden?[]:[1]},
  addEventListener:(t,fn)=>listeners.push(fn),click(){listeners.forEach(fn=>fn())}}};
 const nodes={fxProbeRun:make('run'),fxProbeReport:make('report'),fxProbeStatus:make('status'),fxProbeLive:make('live')};
 let tick=null,cleared=false,wall=0;
 const context={state:'running',currentTime:0,outputLatency:0.01};
 const ui=mountFxProbe({$:id=>nodes[id],getContext:()=>context,getCurrent:()=>sampleSetup(),watchLoad:()=>null,
  now:()=>wall,setTimer:fn=>{tick=fn;return 1},clearTimer:()=>{cleared=true}});
 nodes.fxProbeLive.click();
 assert.equal(nodes.fxProbeLive.attrs['aria-pressed'],'true');
 assert.ok(ui.watching());
 wall=1000;context.currentTime=1;tick();
 const text=nodes.fxProbeReport.textContent;
 assert.match(text,/^Live \(updates every second\)/);
 assert.match(text,/does not report it/);
 assert.match(text,/Audio keeping up: 100\.0%/);
 assert.match(text,/No measurement yet\.$/);
 nodes.fxProbeReport.hidden=true;tick();
 assert.ok(cleared&&!ui.watching());
 assert.equal(nodes.fxProbeLive.attrs['aria-pressed'],'false');
 assert.equal(nodes.fxProbeReport.textContent,'No measurement yet.');
});

test('a measurement is marked in the trace and reports itself as running',async()=>{
 const make=()=>{const listeners=[];return {hidden:false,textContent:'',disabled:false,setAttribute(){},getClientRects:()=>[1],
  addEventListener:(t,fn)=>listeners.push(fn),click(){listeners.forEach(fn=>fn())}}};
 const nodes={fxProbeRun:make(),fxProbeReport:make(),fxProbeStatus:make()};
 const traced=[];let release;let seenWhileRunning=null;
 const ui=mountFxProbe({$:id=>nodes[id],trace:(type,d)=>traced.push(type+':'+d.state),
  run:()=>new Promise(resolve=>{release=resolve})});
 const done=ui.measure();
 seenWhileRunning=ui.measuring();
 release({sampleRate:48000,seconds:1,rows:[],parts:null});
 await done;
 assert.equal(seenWhileRunning,true);
 assert.equal(ui.measuring(),false);
 assert.deepEqual(traced,['effects-cost:start','effects-cost:done']);
});

test('the EQ is measured: its own case, in the all-on cases, in the full setup and as a part (agents/fx-eq-plan.md, E4)',()=>{
 const byId=id=>FX_PROBE_CASES.find(item=>item.id===id);
 assert.deepEqual(byId('eq').effects,['eq']);
 assert.ok(byId('all').effects.includes('eq')&&byId('full').effects.includes('eq'));
 assert.deepEqual(probeSettings(['eq']).eq,{...PROBE_EQ});
 assert.equal(probeSettings(['eq']).eq.enabled,true);
 assert.equal(probeSettings(['delay']).eq,undefined,'only when asked for');
 const all=setupChains('all');
 assert.deepEqual(all.synth.eq,{...PROBE_EQ});
 assert.deepEqual(all.drums.eq,{...PROBE_EQ});
 assert.equal('eq' in all.master,false);
 const setup=sampleSetup();
 setup.chains.synth.eq={...setup.chains.synth.eq,enabled:true,midGain:-6};
 const parts=partCases(setup);
 const eqPart=parts.find(item=>item.id==='part-synth-eq');
 assert.ok(eqPart,'the EQ is a part when it is on');
 assert.equal(eqPart.chains.synth.eq.enabled,true);
 assert.equal(eqPart.chains.synth.eq.midGain,-6,'with its own settings');
 assert.equal(eqPart.chains.synth.distortion.enabled,false);
 assert.equal(parts.find(item=>item.id==='part-synth-distortion').chains.synth.eq.enabled,false,'and off in the other parts');
 assert.equal(setupLatencyMs(setup).synth,setupLatencyMs(sampleSetup()).synth,'it adds no delay');
});

test('two of an effect: measured by its own cases, listed in the parts, and counted in the setup latency',()=>{
 const byId=id=>FX_PROBE_CASES.find(item=>item.id===id);
 for(const id of ['delay-x2','distortion-x2','heaviest']){
  const {effects}=byId(id),chain=validateFxChain(probeSettings(effects));
  assert.deepEqual(chain.order.filter(name=>chain[name].enabled),effects,id+': all of them, in the chain');
 }
 assert.equal(byId('heaviest').effects.length,6);
 assert.equal(probeSettings(['delay']).order,undefined,'without a copy the order is left as it is');
 const setup=sampleSetup(),before=setupLatencyMs(setup).synth;
 setup.chains.synth.order=['distortion','distortion2','delay','eq','compressor','limiter'];
 setup.chains.synth.distortion2={enabled:true,drive:20};
 // The phaser is out of the chain, on or not.
 setup.chains.synth.phaser={...setup.chains.synth.phaser,enabled:true};
 const parts=partCases(setup),part=parts.find(item=>item.id==='part-synth-distortion2');
 assert.ok(part.chains.synth.distortion2.enabled&&!part.chains.synth.distortion.enabled&&!part.chains.synth.delay.enabled);
 assert.notEqual(part.label,parts.find(item=>item.id==='part-synth-distortion').label);
 assert.ok(!parts.some(item=>item.id==='part-synth-phaser'));
 const now=setupLatencyMs(setup);
 assert.ok(Math.abs(now.synth-before-FX_EFFECT_LATENCY_MS.distortion)<1e-9);
 assert.equal(now.on.synth.length,3);
});
