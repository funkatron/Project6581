import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMasterFxBus} from '../src/master-fx-bus.js';
import {FX_METER_TAPS,fxLevelsFromEvent,fxLevelsEvent,formatReduction,formatSplitReduction,onFxLevels,publishFxLevels} from '../src/fx-levels.js';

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

test('bus: five meter taps in chain order; reduction from both compressors',()=>{
 const source={connections:[],connect(t){source.connections.push(t)}};
 const bus=createMasterFxBus(fakeContext(),source);
 assert.equal(bus.meterTaps.length,FX_METER_TAPS.length);
 assert.deepEqual(bus.meterTaps,[bus.sum,bus.post,bus.chainOut,bus.limitIn,bus.limitOut]);
 assert.ok(bus.limitDry.connections.includes(bus.limitOut)&&bus.limitWet.connections.includes(bus.limitOut)&&bus.limitOut.connections.includes(bus.output));
 assert.deepEqual(bus.reduction(),{compressor:0,limiter:0},'off: no reduction is reported');
 bus.apply({compressor:{enabled:true,threshold:-18,ratio:4,makeup:0},limiter:{enabled:true,input:0,ceiling:-0.3,release:120}});
 assert.deepEqual(bus.reduction(),{compressor:-4.5,limiter:-4.5});
});

test('levels: flat peaks to named stereo pairs; reduction readout text',()=>{
 const levels=fxLevelsFromEvent({peaks:Float32Array.from([0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,1]),reduction:{compressor:-3.21,limiter:0.4}});
 assert.deepEqual(Object.keys(levels.post),['distortion','phaser','delay','compressor','limiter']);
 assert.deepEqual(levels.post.delay.map(v=>+v.toFixed(1)),[0.5,0.6]);
 assert.equal(levels.reduction.limiter,0,'never positive');
 assert.equal(formatReduction(-3.21),'−3.2 dB');
 assert.equal(formatReduction(-0.01),'0.0 dB');
 assert.equal(formatReduction(undefined),'0.0 dB');
 let got=null;
 const off=onFxLevels(l=>{got=l});
 publishFxLevels({peaks:[0.5,0.5],reduction:{compressor:-1}});
 off();
 assert.deepEqual(got.post.distortion,[0.5,0.5]);
});

test('engine wiring: meter node on the taps, levels reach the UI through onStatus',()=>{
 const audio=read('src/create-residfp-audio.js');
 assert.match(audio,/context\.audioWorklet\.addModule\('\.\/src\/fx-meter-worklet\.js\?v='\+version\)/);
 assert.match(audio,/new AudioWorkletNode\(context,'fx-meter-processor',/);
 assert.match(audio,/onStatus\(fxLevelsEvent\(/);
 assert.match(read('src/sid-studio.js'),/if\(event\?\.type==='fx-levels'\)\{if\(current\(\)&&!visualPaused\(\)\)timeVisualWork\('fxMeterDispatch',\(\)=>publishFxLevels\(event\)\);return\}/);
 assert.match(read('src/ui2/page-fx.js'),/onFxLevels\(levels=>\{/);
});

test('split outputs: the drums chain is reported on its own, never merged with the synth',()=>{
 const stereo=fxLevelsFromEvent({peaks:Float32Array.from([0.1,0.2]),reduction:{compressor:-3,limiter:0}});
 assert.equal(stereo.drums,null);
 const split=fxLevelsFromEvent({peaks:Float32Array.from([0.1,0.2]),reduction:{compressor:-3,limiter:0},
  drums:{peaks:Float32Array.from([0.5,0.75]),reduction:{compressor:-1,limiter:-6}}});
 assert.deepEqual(split.post.distortion.map(v=>+v.toFixed(2)),[0.1,0.2]);
 assert.deepEqual(split.reduction,{compressor:-3,limiter:0});
 assert.deepEqual(split.drums.post.distortion,[0.5,0.75]);
 assert.deepEqual(split.drums.reduction,{compressor:-1,limiter:-6});
 assert.equal(typeof formatSplitReduction(-3,-1),'string');
 assert.notEqual(formatSplitReduction(-3,-1),formatSplitReduction(-1,-3));
});

test('engine levels: stereo is one view of both chains with the master stage last; split keeps them apart',()=>{
 // Two taps a chain here: [synth t0, synth t1, drums t0, drums t1, master after-comp, master after-limit], stereo pairs.
 const peaks=Float32Array.from([0.2,0.2,0.3,0.3, 0.5,0.5,0.1,0.1, 0.6,0.6,0.4,0.4]);
 const none={compressor:0,limiter:0};
 const split=fxLevelsEvent(peaks,2,true,{compressor:-1,limiter:0},{compressor:0,limiter:-2},none);
 assert.deepEqual([...split.peaks].map(v=>+v.toFixed(1)),[0.2,0.2,0.3,0.3]);
 assert.deepEqual([...split.drums.peaks].map(v=>+v.toFixed(1)),[0.5,0.5,0.1,0.1]);
 assert.deepEqual(split.drums.reduction,{compressor:0,limiter:-2});
 const five=new Float32Array(24);
 five.set([0.2,0.2],0);five.set([0.5,0.5],10);five.set([0.9,0.9],8);five.set([0.6,0.6,0.4,0.4],20);
 const stereo=fxLevelsEvent(five,5,false,{compressor:-1,limiter:0},{compressor:0,limiter:-2},{compressor:-3,limiter:0});
 assert.equal(stereo.drums,null);
 assert.equal(+stereo.peaks[0].toFixed(1),0.5,'the louder chain at a tap');
 assert.deepEqual([...stereo.peaks.subarray(6)].map(v=>+v.toFixed(1)),[0.6,0.6,0.4,0.4],'after the compressor and limiter: the master stage');
 assert.deepEqual(stereo.reduction,{compressor:-3,limiter:-2});
});
