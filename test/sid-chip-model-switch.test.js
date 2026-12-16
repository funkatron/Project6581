import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {setImmediate} from 'node:timers';

const source=readFileSync(new URL('../src/create-residfp-audio.js',import.meta.url),'utf8')
 .replace(/^import .*;\n/gm,'').replace('export async function createReSidFpAudio','async function createReSidFpAudio');

/** The audio engine with a worklet whose replies are held until `deliver`, and timers run by `elapse`. */
async function engine(){
 class Node{
  gain={value:1};threshold={};knee={};ratio={};attack={};release={};
  connect(){}
  disconnect(){}
 }
 const held=[];
 let worklet=null;
 class Worklet extends Node{
  constructor(){super();worklet=this}
  port={
   postMessage:message=>{
    if(message.type==='set-chip-model')held.push({type:'chip-model-ready',chip:message.chip,model:message.model});
   },
   close(){}
  };
 }
 let timers=[];
 const context={destination:new Node(),state:'running',audioWorklet:{addModule:async()=>{}},
  createDynamicsCompressor:()=>new Node(),createGain:()=>new Node()};
 const scope=vm.createContext({SID_CHIP_COUNT:6,AudioWorkletNode:Worklet,loadSidWasm:async()=>new ArrayBuffer(8),
  createSidWriteBatcher:()=>({close(){}}),closeSidContext:async()=>{},
  createMasterFxBus:(_context,source)=>({output:new Node(),keysInput:new Node(),drumsInput:new Node(),setStemsAvailable(){},setOnly(){},apply(){}}),
  createMasterStage:()=>{const stage=new Node();return {input:stage,output:stage,apply(){},setSkipped(){}}},
  setTimeout:(run)=>{const timer={run};timers.push(timer);return timer},
  clearTimeout:timer=>{timers=timers.filter(item=>item!==timer)}});
 vm.runInContext(source+'\nthis.factory=createReSidFpAudio;',scope);
 const audio=await scope.factory({context});
 const node=()=>new Promise(resolve=>setImmediate(resolve));
 return {
  audio,
  // The worklet answers every switch it has been sent so far, one reply per message turn.
  async deliver(){
   await node();
   while(held.length){worklet.port.onmessage({data:held.shift()});await node()}
  },
  async elapse(){const due=timers;timers=[];due.forEach(timer=>timer.run());await node()}
 };
}

test('a chip model switch settles when an earlier switch times out during it',async()=>{
 // Reproduces 21 quick preset loads: a load sends SID 4–6 without waiting, then awaits SID 1–6.
 // The next load's switch was cleared by the first load's late timeout and never settled.
 const {audio,deliver,elapse}=await engine();
 // 'resolved', 'rejected', or 'pending' once the worklet has answered everything sent.
 const state=promise=>Promise.race([promise.then(()=>'resolved',()=>'rejected'),
  new Promise(resolve=>setImmediate(()=>resolve('pending')))]);
 const first=audio.setChipModel(3,8580);
 const second=audio.setChipModel(0,6581);
 await deliver();
 assert.equal(await state(first),'resolved');
 assert.equal(await state(second),'resolved');
 const next=audio.setChipModel(1,6581);
 await elapse();
 await deliver();
 assert.equal(await state(next),'resolved');
});
