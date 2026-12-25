import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMasterFxBus} from '../src/master-fx-bus.js';
import {FX_METER_TAPS,fxLevelsFromEvent,fxLevelsEvent,formatReduction,onFxLevels,publishFxLevels} from '../src/fx-levels.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

import {FxMeterCore} from '../src/fx-meter-worklet.js';

const block=(l,r=l,n=128)=>[Float32Array.from({length:n},(_,i)=>i===5?l:0),Float32Array.from({length:n},(_,i)=>i===9?r:0)];

test('meter core: stereo peak per tap, held until posted, then cleared',()=>{
 const core=new FxMeterCore(2,48000,30);
 assert.equal(core.interval,1600);
 let out=null;
 for(let i=0;i<12&&!out;i++)out=core.process([block(i===3?-0.8:0.1,0.2),block(0.05,i===7?0.9:0)]);
 assert.equal(out,null,'12 blocks = 1536 frames: not yet');
 out=core.process([block(0.3),block(0)]);
 assert.ok(out instanceof Float32Array);
 assert.deepEqual([...out].map(v=>+v.toFixed(2)),[0.8,0.3,0.05,0.9]);
 assert.deepEqual([...core.peaks],[0,0,0,0],'cleared after posting');
});

test('meter core: posts at most ~30 times a second and allocates nothing between posts',()=>{
 const core=new FxMeterCore(5,48000,30);
 const peaks=core.peaks;
 const inputs=Array.from({length:5},()=>block(0.5));
 let posts=0;
 for(let i=0;i<48000/128;i++)if(core.process(inputs))posts++;
 assert.ok(posts>=25&&posts<=30,'posts per second: '+posts);
 assert.equal(core.peaks,peaks,'same peak array the whole time');
 // A missing input counts as silence.
 assert.doesNotThrow(()=>core.process([undefined,[],block(0.1)]));
});

test('worklet posts the peaks by transfer at UI rate only',()=>{
 const src=read('src/fx-meter-worklet.js');
 assert.match(src,/if\(peaks\)this\.port\.postMessage\(\{type:'fx-peaks',peaks\},\[peaks\.buffer\]\);/);
 assert.match(src,/if\(typeof registerProcessor==='function'\)registerProcessor\('fx-meter-processor',FxMeterProcessor\);/);
});

function fakeContext(){
 const param=()=>({value:undefined,setValueAtTime(v){this.value=v}});
 const node=extra=>({connections:[],connect(t){this.connections.push(t)},disconnect(){},...extra});
 return {
  currentTime:0,
  createGain:()=>node({gain:param()}),
  createDynamicsCompressor:()=>node({threshold:param(),ratio:param(),knee:param(),attack:param(),release:param(),reduction:-4.5}),
  createWaveShaper:()=>node({curve:null,oversample:'none'}),
  createBiquadFilter:()=>node({type:'',frequency:param(),gain:param(),Q:param()}),
  createDelay:()=>node({delayTime:param()}),
  createOscillator:()=>node({frequency:param(),type:'',start(){}}),
  createChannelSplitter:()=>node(),
  createChannelMerger:()=>node()
 };
}

test('bus: five meter taps , one after each effect; reduction from both compressors',()=>{
 const source={connections:[],connect(t){source.connections.push(t)}};
 const bus=createMasterFxBus(fakeContext(),source);
 assert.equal(bus.meterTaps.length,FX_METER_TAPS.length);
 assert.deepEqual(bus.meterTaps,[bus.sum,bus.post,bus.delayOut,bus.limitIn,bus.limitOut]);
 assert.ok(bus.limitDry.connections.includes(bus.limitOut)&&bus.limitWet.connections.includes(bus.limitOut)&&bus.limitOut.connections.includes(bus.end)&&bus.end.connections.includes(bus.toOutput));
 assert.deepEqual(bus.reduction(),{compressor:0,limiter:0},'off: no reduction is reported');
 bus.apply({compressor:{enabled:true,threshold:-18,ratio:4,makeup:0},limiter:{enabled:true,input:0,ceiling:-0.3,release:120}});
 assert.deepEqual(bus.reduction(),{compressor:-4.5,limiter:-4.5});
});

test('levels: flat peaks to named stereo pairs for each chain and the master stage',()=>{
 const levels=fxLevelsFromEvent({synth:{peaks:Float32Array.from([0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,1]),reduction:{compressor:-3.21,limiter:0.4}},
  drums:{peaks:Float32Array.from([0.5,0.75]),reduction:{compressor:-1,limiter:-6}},
  master:{peaks:Float32Array.from([0.25,0.25,0.125,0.125]),reduction:{compressor:-2,limiter:0}}});
 assert.deepEqual(Object.keys(levels.synth.post),FX_METER_TAPS);
 assert.deepEqual(levels.synth.post.delay.map(v=>+v.toFixed(1)),[0.5,0.6]);
 assert.equal(levels.synth.reduction.limiter,0,'never positive');
 assert.deepEqual(levels.drums.post.distortion,[0.5,0.75]);
 assert.deepEqual(levels.drums.reduction,{compressor:-1,limiter:-6});
 assert.deepEqual(levels.master.post,{compressor:[0.25,0.25],limiter:[0.125,0.125]});
 assert.equal(levels.master.reduction.compressor,-2);
 assert.equal(levels.split,false);
 assert.equal(fxLevelsFromEvent({split:true}).split,true);
 assert.deepEqual(fxLevelsFromEvent(undefined).drums.post.limiter,[0,0],'a missing part reads as silence');
 assert.notEqual(formatReduction(-3.21),formatReduction(-0.01));
 assert.equal(formatReduction(-0.01),formatReduction(undefined));
 let got=null;
 const off=onFxLevels(l=>{got=l});
 publishFxLevels({synth:{peaks:[0.5,0.5],reduction:{compressor:-1}}});
 off();
 assert.deepEqual(got.synth.post.distortion,[0.5,0.5]);
});

test('engine wiring: meter node on the taps, levels reach the UI through onStatus',()=>{
 const audio=read('src/create-residfp-audio.js');
 assert.match(audio,/context\.audioWorklet\.addModule\('\.\/src\/fx-meter-worklet\.js\?v='\+version\)/);
 assert.match(audio,/new AudioWorkletNode\(context,'fx-meter-processor',/);
 assert.match(audio,/onStatus\(fxLevelsEvent\(/);
 assert.match(read('src/sid-studio.js'),/if\(event\?\.type==='fx-levels'\)\{if\(current\(\)&&!visualPaused\(\)\)timeVisualWork\('fxMeterDispatch',\(\)=>publishFxLevels\(event\)\);return\}/);
 assert.match(read('src/ui2/page-fx.js'),/onFxLevels\(levels=>\{/);
});

test('engine levels: each chain and the master stage are reported apart, in stereo and split',()=>{
 // Two taps a chain here: [synth t0, synth t1, drums t0, drums t1, master after-comp, master after-limit], stereo pairs.
 const peaks=Float32Array.from([0.2,0.2,0.3,0.3, 0.5,0.5,0.1,0.1, 0.6,0.6,0.4,0.4]);
 const round=list=>[...list].map(v=>+v.toFixed(1));
 for(const split of [false,true]){
  const event=fxLevelsEvent(peaks,2,split,{compressor:-1,limiter:0},{compressor:0,limiter:-2},{compressor:-3,limiter:0});
  assert.equal(event.type,'fx-levels');
  assert.equal(event.split,split);
  assert.deepEqual(round(event.synth.peaks),[0.2,0.2,0.3,0.3]);
  assert.deepEqual(round(event.drums.peaks),[0.5,0.5,0.1,0.1]);
  assert.deepEqual(round(event.master.peaks),[0.6,0.6,0.4,0.4]);
  assert.deepEqual(event.drums.reduction,{compressor:0,limiter:-2});
  assert.deepEqual(event.master.reduction,{compressor:-3,limiter:0});
 }
});

test('pre-FX: the input taps come last, and read in dBFS at the output guard',async()=>{
 const {preFxDb,preFxCells,formatPreFxDb,PRE_FX_CELLS}=await import('../src/fx-levels.js');
 assert.ok(Math.abs(preFxDb(1)-0.57)<1e-9,'a chain input at 1.0 is the output trim over full scale');
 assert.ok(Math.abs(preFxDb(10**(-6.57/20))+6)<0.001);
 assert.ok(Math.abs(preFxDb(-(10**(-0.57/20))))<1e-9,'full scale at the output reads 0 dB, either sign');
 assert.equal(preFxDb(0),-Infinity);
 assert.equal(preFxCells(-6),14);
 assert.equal(preFxCells(0),PRE_FX_CELLS);
 assert.equal(preFxCells(6),PRE_FX_CELLS,'clamped at the top');
 assert.equal(preFxCells(-60),0);
 assert.equal(preFxCells(-Infinity),0);
 assert.equal(formatPreFxDb(-Infinity),'−∞ dB');
 assert.equal(formatPreFxDb(-8.44),'−8.4 dB');
 assert.equal(formatPreFxDb(1.2),'+1.2 dB');
 const levels=fxLevelsFromEvent({input:{synth:[0.5,0.25],drums:[0.125,0]}});
 assert.deepEqual(levels.input,{synth:[0.5,0.25],drums:[0.125,0]});
 assert.deepEqual(fxLevelsFromEvent(undefined).input,{synth:[0,0],drums:[0,0]},'missing input reads as silence');
 const peaks=Float32Array.from([0,0,0,0, 0,0,0,0, 0,0,0,0, 0.7,0.6, 0.3,0.2]);
 const event=fxLevelsEvent(peaks,2,true,{},{},{});
 assert.deepEqual([...event.input.synth].map(v=>+v.toFixed(1)),[0.7,0.6],'the Synth input tap follows the master taps');
 assert.deepEqual([...event.input.drums].map(v=>+v.toFixed(1)),[0.3,0.2]);
});
