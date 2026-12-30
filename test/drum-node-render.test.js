import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDrumFixture,pageMirrorMessages,listFixtures,SAMPLE_RATE} from '../scripts/drum-sequence-node-render.mjs';
import {decodeWavMonoPcm} from '../src/drum-audio-analysis.js';
import {stepMilliseconds} from '../src/arp-composition.js';

// A stand-in for dist/residfp.wasm (not built in unit tests): any gated voice sounds a
// square wave, so the WAV shows when the worklet drums gate a voice.
function fakeWebAssembly(){
 const regs=new Uint8Array(6*32);
 let frame=0;
 const memory={buffer:new ArrayBuffer(1<<20)};
 const PCM=0;
 let phase=0;
 const writes=[],gains=[];
 const exports={
  memory,_initialize(){},sid_init:()=>1,sid_reset(){},sid_set_chip_model:()=>1,sid_set_pan(){},
  sid_set_chip_gain(chip,db){gains[chip]=db},
  sid_write(register,value){regs[register]=value;writes.push([register,value,frame])},
  sid_pcm_ptr:()=>PCM,
  sid_render(frames){
   const pcm=new Int16Array(memory.buffer,PCM,frames*2);
   let gated=false;
   for(let chip=0;chip<6;chip++)for(let voice=0;voice<3;voice++)if(regs[chip*32+voice*7+4]&1)gated=true;
   for(let i=0;i<frames;i++){phase++;const s=gated?((phase>>4)&1?8000:-8000):0;pcm[i*2]=s;pcm[i*2+1]=s}
   frame+=frames;
   return frames;
  }
 };
 return {writes,gains,impl:{instantiate:async()=>({instance:{exports}})}};
}

test('the Node render mirrors the page: fixture grid, default drum kit lanes and SID 4–6 buses',()=>{
 const fixture=listFixtures(new Set(['kick-four-on-floor']))[0].data;
 const {messages,state}=pageMirrorMessages({sequence:fixture.sequence,bpm:120});
 assert.deepEqual(state.drum.grid[0].map((on,i)=>on?i:-1).filter(i=>i>=0),[0,4,8,12]);
 assert.equal(state.masterBpm,120);
 const parts=messages.map(m=>m.part);
 assert.equal(parts[0],'reset');
 assert.equal(parts.filter(p=>p==='drum-lane').length,4);
 assert.equal(parts.filter(p=>p==='drum-bus').length,3);
});

test('worklet drums gate the kick on its steps and the WAV covers the bars plus the tail',async()=>{
 const fixture=listFixtures(new Set(['kick-four-on-floor']))[0].data;
 const {writes,gains,impl}=fakeWebAssembly();
 const {wav,frames,errors}=await renderDrumFixture({wasmBytes:new Uint8Array(8),fixture,bpm:120,bars:2,WebAssemblyImpl:impl});
 assert.deepEqual(errors,[]);
 assert.deepEqual(gains,[0,0,0,6,6,6],'drum chips get the default Drums trim (+5.5 dB), which the chip gain takes in whole dB');
 const stepFrames=stepMilliseconds(120,4)*SAMPLE_RATE/1000;
 assert.ok(frames>=stepFrames*32,'two bars recorded');
 // Kick on steps 1, 5, 9, 13, through two bars and on into the tail, one per four steps.
 // Each hit gates the next of SID 4's three voices (drum voice rotation in the worklet).
 // The kick's wave steps write the register again with the gate held: count the gate's rises.
 const gate={};
 const kickOn=writes.filter(([register,value])=>{
  if(![0x64,0x6b,0x72].includes(register))return false;
  const rises=(value&1)===1&&!gate[register];gate[register]=value&1;return rises;
 }).map(([,,at])=>at);
 assert.ok(kickOn.length>=8,'at least two bars of kicks');
 // Writes apply at 128-frame block boundaries.
 for(let i=1;i<kickOn.length;i++)assert.ok(Math.abs(kickOn[i]-kickOn[i-1]-stepFrames*4)<=128,'kick '+(i+1)+' four steps after the last');
 const {samples,sampleRate}=decodeWavMonoPcm(Buffer.from(wav));
 assert.equal(sampleRate,SAMPLE_RATE);
 assert.ok(samples.some(s=>s!==0),'gated voices are in the recording');
});
