// A patch load that changes the Synth trim mutes the synth's input while the chips change over
// (holdSynthInput in src/create-residfp-audio.js): the last patch's tail must not be heard at the
// new patch's trim (agents/level-retune-plan.md, L3).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as chains from '../src/fx-chains.js';

const source=readFileSync(new URL('../src/create-residfp-audio.js',import.meta.url),'utf8')
 .replace(/^import .*;\n/gm,'').replace('export async function createReSidFpAudio','async function createReSidFpAudio');

/** An AudioParam that works its value out from what was scheduled, as Web Audio does. */
function gainParam(context){
 let events=[],base=1;
 const at=time=>{
  let value=base,from=0,target=null,tau=0;
  const settle=to=>{if(target!==null)value=target+(value-target)*Math.exp(-(to-from)/tau)};
  for(const event of events){
   if(event.time>time)break;
   settle(event.time);from=event.time;
   if(event.set)({value}=event),target=null;else ({value:target,tau}=event);
  }
  settle(time);
  return value;
 };
 const add=event=>{events.push(event);events.sort((a,b)=>a.time-b.time)};
 return {at,get value(){return at(context.currentTime)},set value(next){base=next;events=[]},
  setValueAtTime(value,time){add({set:true,value,time})},
  setTargetAtTime(value,time,tau){add({value,time,tau})},
  cancelScheduledValues(time){events=events.filter(event=>event.time<time)}};
}

async function engine(){
 const context={currentTime:0,state:'running',audioWorklet:{addModule:async()=>{}}};
 class Node{
  gain=gainParam(context);threshold={};knee={};ratio={};attack={};release={};
  port={postMessage(){},close(){}};
  connect(){}
  disconnect(){}
 }
 Object.assign(context,{destination:new Node(),createDynamicsCompressor:()=>new Node(),createGain:()=>new Node()});
 const buses=[];
 const scope=vm.createContext({SID_CHIP_COUNT:6,AudioWorkletNode:Node,loadSidWasm:async()=>new ArrayBuffer(8),
  createSidWriteBatcher:()=>({close(){}}),closeSidContext:async()=>{},...chains,
  createMasterFxBus:()=>{const bus={output:new Node(),keysInput:new Node(),drumsInput:new Node(),setStemsAvailable(){},setOnly(){},apply(){}};buses.push(bus);return bus},
  createMasterStage:()=>{const stage=new Node();return {input:stage,output:stage,apply(){},setSkipped(){},setGain(){}}},
  setTimeout:()=>0,clearTimeout(){}});
 vm.runInContext(source+'\nthis.factory=createReSidFpAudio;',scope);
 const audio=await scope.factory({context});
 return {context,audio,gain:buses[0].keysInput.gain,
  trim(db){const next=chains.defaultFxChains();next.synth.trim=db;audio.setFxChains(next,120)}};
}
const linear=db=>10**(db/20);

test('a load to a high trim: silent while the old sound dies away, then the new trim',async()=>{
 const {context,audio,gain,trim}=await engine();
 trim(-6);context.currentTime=1;
 assert.ok(Math.abs(gain.value-linear(-6))<0.001,'the first patch plays at its trim');
 audio.holdSynthInput();trim(12);
 for(const ms of [10,50,100,145])assert.ok(gain.at(1+ms/1000)<0.001,ms+' ms: silent');
 assert.ok(Math.abs(gain.at(1.3)-linear(12))<0.001,'the new patch plays at its trim');
});

test('a second load during the mute starts it again and ends at the last trim',async()=>{
 const {context,audio,gain,trim}=await engine();
 trim(0);context.currentTime=1;
 audio.holdSynthInput();trim(12);
 context.currentTime=1.1;
 audio.holdSynthInput();trim(3);
 assert.ok(gain.at(1.2)<0.001,'the first load does not end the second one\'s mute');
 assert.ok(Math.abs(gain.at(1.5)-linear(3))<0.001);
});

test('without a hold (the Trim fader) the trim moves at once, with no dip',async()=>{
 const {context,gain,trim}=await engine();
 trim(0);context.currentTime=1;trim(6);
 for(const ms of [1,5,20,100])assert.ok(gain.at(1+ms/1000)>=0.999,ms+' ms');
 assert.ok(Math.abs(gain.at(1.1)-linear(6))<0.001);
});
