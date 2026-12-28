import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {warmUpEngine,WARM_UP_BLOCKS,WARM_UP_MAX_MS} from '../src/sid-engine-warmup.js';

const engineTaking=(clock,msPerBlock,chips)=>({sid_write(register){chips.add(register>>5)},sid_render_range(){clock.ms+=msPerBlock;return 128}});

test('a warm-up plays the worker\'s own chips and stops after its blocks, or after its time on a slow computer',()=>{
 const run=msPerBlock=>{
  const clock={ms:0},chips=new Set();
  return {blocks:warmUpEngine(engineTaking(clock,msPerBlock,chips),2,2,{now:()=>clock.ms}),chips:[...chips],ms:clock.ms};
 };
 const quick=run(0.5);
 assert.deepEqual([quick.blocks,quick.chips],[WARM_UP_BLOCKS,[2,3]]);
 const slow=run(100);
 assert.ok(slow.blocks<WARM_UP_BLOCKS&&slow.ms<=WARM_UP_MAX_MS+100);
});

test('a warm-up on a throwaway engine leaves another engine of the same module untouched',async t=>{
 const wasm=new URL('../dist/residfp.wasm',import.meta.url);
 if(!existsSync(wasm)){t.skip('dist/residfp.wasm not built');return}
 const module=await WebAssembly.compile(readFileSync(wasm));
 const imports={wasi_snapshot_preview1:{fd_write:()=>0,fd_close:()=>0,fd_seek:()=>0,proc_exit:()=>0},env:{}};
 const engine=async()=>{const e=(await WebAssembly.instantiate(module,imports)).exports;e._initialize?.();assert.equal(e.sid_init(6581,48000),1);return e};
 if(typeof (await engine()).sid_render_range!=='function'){t.skip('dist/residfp.wasm predates threaded render');return}
 const output=async warm=>{
  if(warm)warmUpEngine(await engine(),0,2);
  const e=await engine(),out=[];
  e.sid_write(0x18,0x0f);e.sid_write(0x01,0x1c);e.sid_write(0x05,0x09);e.sid_write(0x06,0xa8);e.sid_write(0x04,0x21);
  for(let i=0;i<40;i++){e.sid_render_range(0,2,128);out.push(...new Int32Array(e.memory.buffer,e.sid_bus_acc_ptr(0),128))}
  return out;
 };
 const plain=await output(false);
 assert.ok(plain.some(value=>value!==0));
 assert.deepEqual(await output(true),plain);
});
