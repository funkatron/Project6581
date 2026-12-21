// Start-up pop (Edward, 2026-12-20: audible in the app). The worklet silences its output while
// restarted chips settle, then fades in, and doesn't restart a chip asked for the model it runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {loadWorklet} from '../scripts/drum-sequence-node-render.mjs';

const SR=48000,BLOCK=128;
const wasmPath=new URL('../dist/residfp.wasm',import.meta.url);
const skip=!existsSync(wasmPath)&&'needs dist/residfp.wasm';
const POP_LIMIT=0.02;

async function engine(){
 const {node,scope,sent,post}=loadWorklet({sampleRate:SR});
 post({type:'load',bytes:readFileSync(wasmPath),model:6581});
 for(let i=0;i<400&&!node.exports;i++)await new Promise(resolve=>setTimeout(resolve,5));
 assert.ok(node.exports,'engine loaded');
 // The default Drums trim (+24 dB): the page applies it after the engine; the same gain on each
 // drum chip stands in for it here.
 for(let chip=0;chip<6;chip++)post({type:'set-chip-gain',chip,gainDb:chip>=3?24:0});
 const outputs=[0,1,2].map(()=>[new Float32Array(BLOCK),new Float32Array(BLOCK)]);
 let frame=0;
 const run=ms=>{
  let peak=0;
  const end=frame+Math.ceil(ms*SR/1000/BLOCK)*BLOCK;
  for(;frame<end;frame+=BLOCK){
   scope.currentFrame=frame;node.process([],outputs);
   for(const output of outputs)for(const channel of output)for(const v of channel)peak=Math.max(peak,Math.abs(v));
  }
  return peak;
 };
 return {post,sent,run};
}

test('the engine starts without a pop on any output',{skip},async()=>{
 const {run}=await engine();
 assert.ok(run(1000)<POP_LIMIT,'start-up peak');
});

test('a whole-engine or single-SID model switch is faded in',{skip},async()=>{
 const {post,run}=await engine();
 run(1000);
 post({type:'set-model',model:8580});
 assert.ok(run(800)<POP_LIMIT,'whole-engine switch peak');
 post({type:'set-chip-model',chip:0,model:6581});
 assert.ok(run(800)<POP_LIMIT,'SID 1 switch peak');
 post({type:'set-chip-model',chip:3,model:6581});
 assert.ok(run(800)<POP_LIMIT,'SID 4 switch peak');
});

test('asking a SID for the model it already runs keeps it playing',{skip},async()=>{
 const {post,sent,run}=await engine();
 run(1000);
 // SID 1 voice 1: a held sawtooth at full volume.
 for(const [register,value] of [[0x00,0x00],[0x01,0x10],[0x05,0x00],[0x06,0xf0],[0x18,0x0f],[0x04,0x21]])post({type:'write',register,value});
 run(300);
 const before=run(100);
 assert.ok(before>0.05,'the note plays');
 sent.length=0;
 post({type:'set-chip-model',chip:0,model:6581});
 assert.deepEqual(sent.filter(m=>m.type==='chip-model-ready').map(m=>[m.chip,m.model]),[[0,6581]]);
 assert.ok(run(100)>before*0.5,'no mute, no restart');
});
