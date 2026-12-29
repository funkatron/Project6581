// The Distortion's Gate: what it does to sound (GateCore), when it is in the path (the bus), and that
// sounds saved before it existed load with it off.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FxGateProcessor,GateCore} from '../src/fx-gate-worklet.js';
import {createMasterFxBus} from '../src/master-fx-bus.js';
import {DISTORTION_GATE_OFF_DB,defaultMasterFx,distortionGateThreshold,validateMasterFx} from '../src/master-fx.js';
import {MASTER_FX_RANGE_FORMATS} from '../src/master-fx-format.js';

const RATE=48000,BLOCK=128,OFFSET=0.0088;
const ms=value=>Math.round(value*RATE/1000);
const tone=(hz,level)=>i=>OFFSET+level*Math.sin(2*Math.PI*hz*i/RATE);

/** Runs `sound(sample index)` through the gate for `length` samples; the right channel is the left at half. */
function run(core,sound,length,threshold){
 const left=[],right=[],dry=[];
 for(let at=0;at<length;at+=BLOCK){
  const input=[Float32Array.from({length:BLOCK},(_,i)=>sound(at+i)),Float32Array.from({length:BLOCK},(_,i)=>sound(at+i)/2)];
  const output=[new Float32Array(BLOCK),new Float32Array(BLOCK)];
  core.process(input,output,threshold);
  left.push(...output[0]);right.push(...output[1]);dry.push(...input[0]);
 }
 return {left,right,dry};
}
const swing=samples=>Math.max(...samples)-Math.min(...samples);

test('a sound above the level passes unchanged, also a low note between its peaks',()=>{
 for(const hz of [30,440]){
  const {left,dry}=run(new GateCore(RATE),tone(hz,0.1),RATE,0.05);
  assert.deepEqual(left,dry,hz+' Hz');
 }
});

test('a sound under the level fades out, and the steady offset under it stays: no thump',()=>{
 const core=new GateCore(RATE);
 const {left}=run(core,tone(440,0.002),RATE,0.05);
 const end=left.slice(-ms(200));
 assert.ok(swing(end)<0.00003,'swing '+swing(end));
 assert.ok(Math.abs(end.at(-1)-OFFSET)<0.0002);
 const step=left.reduce((most,value,i)=>i?Math.max(most,Math.abs(value-left[i-1])):0,0);
 assert.ok(step<=0.002*2*Math.PI*440/RATE*1.05,'never steeper than the sound itself');
});

test('a note opens it within 2 ms, and it stays open while the note falls to just under the level',()=>{
 const core=new GateCore(RATE);
 run(core,tone(440,0.001),RATE/2,0.05);
 const note=run(core,tone(440,0.2),ms(100),0.05);
 for(let i=ms(2);i<note.left.length;i++)assert.equal(note.left[i],note.dry[i],'sample '+i);
 const lower=run(core,tone(440,0.035),ms(500),0.05);
 assert.deepEqual(lower.left,lower.dry);
});

test('both channels open and close together',()=>{
 const {left,right}=run(new GateCore(RATE),i=>tone(440,0.06)(i)-OFFSET,RATE/4,0.05);
 for(let i=0;i<left.length;i++)assert.ok(Math.abs(right[i]-left[i]/2)<1e-6,'sample '+i);
});

function fakeContext(){
 const param=()=>({value:undefined,setValueAtTime(v){this.value=v}});
 const node=extra=>({targets:new Set(),connect(t){this.targets.add(t)},disconnect(t){if(t===undefined)this.targets.clear();else this.targets.delete(t)},...extra});
 return {currentTime:0,createGain:()=>node({gain:param()}),createWaveShaper:()=>node({curve:null}),
  createDynamicsCompressor:()=>node({threshold:param(),ratio:param(),knee:param(),attack:param(),release:param(),reduction:0}),
  createBiquadFilter:()=>node({frequency:param(),gain:param(),Q:param()}),createDelay:()=>node({delayTime:param()}),
  createOscillator:()=>node({frequency:param(),start(){}}),createChannelSplitter:()=>node(),createChannelMerger:()=>node(),
  gate:()=>{const threshold=param();return node({threshold,parameters:new Map([['threshold',threshold]])})}};
}
const fx=distortion=>({...defaultMasterFx(),distortion:{...defaultMasterFx().distortion,...distortion}});

test('the gate is made and connected only while it is in use, and the sound always has one way through',()=>{
 const context=fakeContext(),made=[];
 const bus=createMasterFxBus(context,null,{createGate:()=>{const gate=context.gate();made.push(gate);return gate}});
 const direct=()=>bus.distIn.targets.has(bus.distDry)&&bus.distIn.targets.has(bus.drive);
 const gated=()=>made.length===1&&bus.distIn.targets.has(made[0])&&made[0].targets.has(bus.distDry)&&made[0].targets.has(bus.drive);
 bus.apply(fx({enabled:true}));
 assert.ok(direct());assert.equal(made.length,0,'off: no gate at all');
 bus.apply(fx({enabled:true,gate:-40}));
 assert.ok(gated());assert.ok(!bus.distIn.targets.has(bus.drive));
 assert.ok(Math.abs(made[0].threshold.value-0.01)<1e-9);
 bus.apply(fx({enabled:false,gate:-40}));
 assert.ok(direct());assert.ok(!gated(),'distortion off: a straight wire');
 bus.apply(fx({enabled:true,gate:-30}));
 assert.ok(gated(),'the same gate again');
});

test('where the gate could not be loaded, the distortion plays without it',()=>{
 const bus=createMasterFxBus(fakeContext(),null);
 bus.apply(fx({enabled:true,gate:-40}));
 assert.ok(bus.distIn.targets.has(bus.drive));
});

test('a sound saved without a gate loads with it off; out-of-range values are refused',()=>{
 const saved=defaultMasterFx();delete saved.distortion.gate;saved.distortion.enabled=true;
 const {distortion}=validateMasterFx(saved);
 assert.equal(distortion.gate,DISTORTION_GATE_OFF_DB);
 assert.equal(distortionGateThreshold(distortion),null);
 assert.throws(()=>validateMasterFx(fx({gate:-10})),RangeError);
 assert.throws(()=>validateMasterFx(fx({gate:-81})),RangeError);
 assert.match(MASTER_FX_RANGE_FORMATS.fxDistortionGate('-80'),/^Off/);
 assert.match(MASTER_FX_RANGE_FORMATS.fxDistortionGate('-45'),/-45/);
});

test('a distortion that leaves the chain ends its gate, which would otherwise keep running',()=>{
 const context=fakeContext(),ended=[];
 const bus=createMasterFxBus(context,null,{createGate:()=>{const gate=context.gate();gate.port={postMessage:message=>ended.push(message)};return gate}});
 bus.apply(fx({enabled:true,gate:-40}));
 assert.equal(ended.length,0);
 bus.apply({...fx({enabled:true,gate:-40}),order:['delay2','phaser','delay','eq','compressor','limiter']});
 assert.equal(ended.length,1);
 const block=()=>[[new Float32Array(BLOCK),new Float32Array(BLOCK)]],processor=new FxGateProcessor();
 assert.equal(processor.process(block(),block(),{threshold:[0.01]}),true);
 processor.port.onmessage({data:ended[0]});
 assert.equal(processor.process(block(),block(),{threshold:[0.01]}),false);
});
