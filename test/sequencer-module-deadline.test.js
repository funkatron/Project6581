// The sequencer modules get as long to load as the SID engine: without them the arps have no audio clock
// (agents/arp-page-timers-removal-plan.md, step 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {setImmediate} from 'node:timers';
import {closeSidContext} from '../src/sid-audio-lifecycle.js';
import {createSidWriteBatcher} from '../src/sid-write-batcher.js';
import {fakeClock} from './fixtures/fake-dom.mjs';

const source=readFileSync(new URL('../src/create-residfp-audio.js',import.meta.url),'utf8')
 .replace(/^import .*;\n/gm,'').replace('export async function','async function');

/** Starts the engine with sequencer modules that take loadMs to load, on a fake clock. */
async function startEngine(loadMs){
 const clock=fakeClock(),statuses=[];
 let node=null;
 const addModule=url=>url.includes('sequencer-worklet-modules')&&loadMs>0
  ?new Promise(resolve=>clock.setTimer(resolve,loadMs)):Promise.resolve();
 const context={state:'running',audioWorklet:{addModule},destination:{},close:async()=>{context.state='closed'}};
 class Node{constructor(){node=this;this.port={postMessage(){},close(){}}}connect(){}disconnect(){}}
 const scope=vm.createContext({SID_CHIP_COUNT:6,AbortController,AudioWorkletNode:Node,closeSidContext,
  setTimeout:(fn,ms)=>clock.setTimer(fn,ms),clearTimeout:id=>clock.clearTimer(id),
  createSidWriteBatcher:post=>createSidWriteBatcher(post,()=>{}),performance:{now:clock.now},
  loadSidWasm:async()=>new ArrayBuffer(8),WebAssembly:{compile:async()=>({}),Module:{imports:()=>[]}}});
 vm.runInContext(source,scope);
 const started=scope.createReSidFpAudio({context,onStatus:event=>statuses.push(event)});
 let done=false;
 started.finally(()=>{done=true});
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 await settle();
 while(!done&&clock.now()<20000){clock.advance(1000);await settle()}
 await started;
 node.port.onmessage({data:{type:'sequencer-support',available:true}});
 return {startedAt:clock.now(),loadError:statuses.find(event=>event.type==='sequencer-support').loadError};
}

test('sequencer modules that take 10 s to load are used',async()=>{
 assert.equal((await startEngine(10000)).loadError,null);
});

test('sequencer modules that never load do not stop the engine from starting',async()=>{
 const {startedAt,loadError}=await startEngine(1e9);
 assert.ok(startedAt<=16000,'started after '+startedAt+' ms');
 assert.ok(loadError);
});
