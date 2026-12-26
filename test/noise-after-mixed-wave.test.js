// Noise mixed with another wave on one voice (Low Thud Kick: triangle and noise) empties the SID's
// noise generator, and it stays empty: noise sounds played after it were nearly silent. The worklet
// refills it by holding the test bit once the voice is free (ReleaseSilencer in
// src/residfp-worklet.js). Rendered with the real engine; skipped without the WASM.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {loadWorklet} from '../scripts/drum-sequence-node-render.mjs';

const wasm=new URL('../dist/residfp.wasm',import.meta.url);
const SR=48000,BLOCK=128;
const TRIANGLE_NOISE=0x90,NOISE=0x80,GATE=1;

async function voice(model){
 const {node,scope,post}=loadWorklet({sampleRate:SR});
 post({type:'load',bytes:readFileSync(wasm),model});
 for(let i=0;i<400&&!node.exports;i++)await new Promise(resolve=>setTimeout(resolve,5));
 assert.ok(node.exports,'engine loaded');
 /** Renders `ms` and returns the RMS and the zero crossings per ms of the keys stem. */
 const run=ms=>{
  let energy=0,crossings=0,last=0,count=0;
  for(let end=scope.currentFrame+ms*SR/1000;scope.currentFrame<end;scope.currentFrame+=BLOCK){
   const outputs=[2,2,2].map(channels=>Array.from({length:channels},()=>new Float32Array(BLOCK)));
   node.process([],outputs,{});
   for(const sample of outputs[1][0]){energy+=sample*sample;if(sample*last<0)crossings++;last=sample;count++}
  }
  return {rmsDb:10*Math.log10(energy/count+1e-20),crossingsPerMs:crossings/(count/SR*1000)};
 };
 const write=(register,value)=>node.exports.sid_write(register,value);
 write(0x18,0x0f);write(0x17,0);write(0,0x6d);write(1,0x11);write(5,0x00);write(6,0xf1);
 run(1000);
 return {run,write,
  note(wave,ms){write(4,wave);write(4,wave|GATE);const heard=run(ms);write(4,wave);return heard}};
}

for(const model of [6581,8580])test(`rendered: ${model} noise sounds the same after a mixed wave as before it`,{skip:!existsSync(wasm)},async()=>{
 const {run,write,note}=await voice(model);
 const before=note(NOISE,200);run(400);
 note(TRIANGLE_NOISE,200);run(400);
 const after=note(NOISE,200);run(400);
 assert.ok(before.crossingsPerMs>0.5,'the noise sounds before');
 assert.ok(after.crossingsPerMs>before.crossingsPerMs/2,`after: ${after.crossingsPerMs.toFixed(2)} crossings per ms, before: ${before.crossingsPerMs.toFixed(2)}`);
 assert.ok(Math.abs(after.rmsDb-before.rmsDb)<3,`after: ${after.rmsDb.toFixed(1)} dB, before: ${before.rmsDb.toFixed(1)} dB`);
 // A patch load clears the voice instead of releasing it.
 note(TRIANGLE_NOISE,200);write(4,0);run(150);
 assert.ok(note(NOISE,200).crossingsPerMs>before.crossingsPerMs/2,'and after a patch load');
});
