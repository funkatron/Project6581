// Noise with effects on when nothing plays: the worklet lets a stem rest, following its resting level
// slowly, once every voice has ended its release. Runs the real processor on a fake engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8');
const RATE=48000,BLOCK=128,BUS_GAIN=10**(18/20);
const KEYS=1024,DRUMS=2048,PEAKS=3072;
const REST=0.0088,FLICKER=0.0001;
const blocks=ms=>Math.ceil(ms*RATE/1000/BLOCK);

/** `play(ms, level)` renders; level(sample index, 'keys'|'drums') is the stem's output before the rest. */
function engine({silence=true}={}){
 let Processor=null;
 const scope={sampleRate:RATE,currentFrame:0,console,globalThis:{},
  AudioWorkletProcessor:class{constructor(){this.port={postMessage(){}}}},
  registerProcessor:(_name,cls)=>{Processor=cls}};
 vm.runInNewContext(source,scope);
 const node=new Processor(),memory={buffer:new ArrayBuffer(8192)};
 node.exports=node.trackReleases({memory,sid_write(){},sid_init:()=>1,sid_render:frames=>frames,
  sid_pcm_ptr:()=>0,sid_keys_pcm_ptr:()=>KEYS,sid_drums_pcm_ptr:()=>DRUMS,sid_chip_peaks_ptr:()=>PEAKS});
 node.port.onmessage({data:{type:'release-silence',enabled:silence}});
 const write=(register,value)=>node.exports.sid_write(register,value);
 const play=(ms,level)=>{
  const heard={keys:[],drums:[]};
  for(let b=0;b<blocks(ms);b++){
   for(const [name,ptr] of [['keys',KEYS],['drums',DRUMS]]){
    const pcm=new Float32Array(memory.buffer,ptr,BLOCK*2);
    for(let i=0;i<BLOCK;i++)pcm[i*2]=pcm[i*2+1]=level(b*BLOCK+i,name)/BUS_GAIN;
   }
   const outputs=[0,1,2].map(()=>[new Float32Array(BLOCK),new Float32Array(BLOCK)]);
   node.process([],outputs);
   heard.keys.push(...outputs[1][0]);heard.drums.push(...outputs[2][0]);
   scope.currentFrame+=BLOCK;
  }
  return heard;
 };
 return {node,write,play};
}
const flicker=i=>REST+(i*7919%13>6?FLICKER:0);
/** What an effect with a lot of gain would hear: the largest change from one sample to the next. */
const roughness=samples=>samples.reduce((most,value,i)=>i?Math.max(most,Math.abs(value-samples[i-1])):0,0);
const near=(a,b,tolerance,message)=>assert.ok(Math.abs(a-b)<=tolerance,(message??'')+' '+a+' vs '+b);
const HUSH=1e-6;

test('a silent stem that only flickers becomes smooth, at its resting level and without a jump',()=>{
 for(const silence of [true,false]){
  const {keys}=engine({silence}).play(1000,flicker);
  assert.ok(roughness(keys)<=FLICKER*1.01,'no jump');
  assert.ok(roughness(keys.slice(-RATE/2))<HUSH,'smooth, silence after release '+silence);
  near(keys.at(-1),REST,2*FLICKER);
 }
});

test('a held key and a running release are untouched, however quiet; the rest starts after the release',()=>{
 const {write,play}=engine();
 write(0x06,0x0a);write(0x04,0x21);                       // release nibble 10: 1,500 ms
 const {keys}=play(1000,flicker);
 keys.forEach((value,i)=>near(value,flicker(i),1e-7,'gated, sample '+i));
 write(0x04,0x20);
 const tail=play(1800,flicker).keys;
 tail.forEach((value,i)=>near(value,flicker(i),1e-7,'tail, sample '+i));
 assert.ok(roughness(play(1000,flicker).keys.slice(-RATE/4))<HUSH);
});

test('a note after a rest comes through at once: unchanged after 32 samples',()=>{
 const {write,play}=engine();
 play(1000,flicker);
 const note=i=>0.4*Math.sin(2*Math.PI*440*i/RATE);
 write(0x04,0x21);
 const {keys}=play(20,note);
 for(let i=32;i<keys.length;i++)near(keys[i],note(i),1e-6,'sample '+i);
});

test('an LFO that steps the resting level (volume, resonance) is not heard while nothing plays',()=>{
 const steps=i=>REST+(Math.floor(i/RATE*10)%2?0.05:0);
 const {play}=engine();
 assert.ok(roughness(play(3000,steps).keys.slice(-RATE))<5e-6);
});

test('the followed level catches up, so a note after a volume change does not start with a jump',()=>{
 const {play}=engine();
 play(1000,flicker);
 near(play(8000,()=>0.05).keys.at(-1),0.05,0.001);
});

test('with "Silence voices after release" off, a voice that leaks on is still heard',()=>{
 const drone=i=>REST+0.005*Math.sin(2*Math.PI*220*i/RATE);
 const {play}=engine({silence:false});
 play(1000,drone);
 play(1000,drone).keys.forEach((value,i)=>near(value,drone(i),1e-7,'sample '+i));
});

test('the drums and the keys rest each on their own',()=>{
 const {write,play}=engine();
 write(3*0x20+4,0x81);
 const heard=play(1000,flicker);
 assert.ok(roughness(heard.keys.slice(-RATE/2))<HUSH);
 assert.ok(roughness(heard.drums.slice(-RATE/2))>FLICKER/2);
});
