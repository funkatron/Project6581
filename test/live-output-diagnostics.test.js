import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../src/create-residfp-audio.js',import.meta.url),'utf8')
 .replace(/^import .*;\n/gm,'').replace('export async function createReSidFpAudio','async function createReSidFpAudio');
test('diagnostic chip limits work, and the output path ends in a plain stage with no limiter',async()=>{
 class Node{
  links=new Set();gain={value:1};threshold={};knee={};ratio={};attack={};release={};
  connect(to){this.links.add(to)}
  disconnect(to){if(to)this.links.delete(to);else this.links.clear()}
 }
 class Worklet extends Node{port={postMessage(message){if(message.type==='diagnostic-chip-count')this.onmessage({data:{type:'diagnostic-chip-count-result',id:message.id,count:message.count}})},close(){}}}
 const destination=new Node(),output=new Node(),safety=new Node(),recordingTap=new Node();
 let limiters=0;const made=new Set();
 const context={destination,state:'running',audioWorklet:{addModule:async()=>{}},
  createDynamicsCompressor:()=>{limiters++;return safety},createGain:()=>{const node=new Node();made.add(node);return node}};
 const scope=vm.createContext({SID_CHIP_COUNT:6,AudioWorkletNode:Worklet,loadSidWasm:async()=>new ArrayBuffer(8),
  createSidWriteBatcher:()=>({close(){}}),closeSidContext:async()=>{},
  createMasterFxBus:()=>({output:new Node(),keysInput:new Node(),drumsInput:new Node(),setStemsAvailable(){},setOnly(){},apply(){}}),
  createMasterStage:()=>({input:new Node(),output,apply(){},setSkipped(){}}),
  setTimeout,clearTimeout});
 vm.runInContext(source+'\nthis.factory=createReSidFpAudio;',scope);
 const audio=await scope.factory({context});
 assert.equal(audio.getDiagnosticChipCount(),6);
 for(const count of [3,2,1,6]){assert.equal(await audio.setDiagnosticChipCount(count),count);assert.equal(audio.getDiagnosticChipCount(),count)}
 await assert.rejects(audio.setDiagnosticChipCount(4),/unavailable/);
 output.connect(recordingTap);
 assert.ok(output.links.has(recordingTap));
 assert.equal(audio.setDiagnosticBypass,undefined,'there is no limiter to bypass');
 assert.equal(limiters,0,'no dynamics compressor after the bus: the output has no look-ahead');
 const last=[...made].find(node=>node.links.has(destination));
 assert.ok(last,'a plain output stage feeds the destination');
 await audio.close();
});

test('band Listen goes to one chain\'s bus and is ended on the other',async()=>{
 class Node{connect(){}disconnect(){}gain={value:1}}
 class Worklet extends Node{port={postMessage(){},close(){}}}
 const buses=[];
 // The engine makes the Synth bus on the worklet node and the Drums bus on none.
 const makeBus=(context,node)=>{
  const bus={name:node?'synth':'drums',heard:[],output:new Node(),keysInput:new Node(),drumsInput:new Node(),setStemsAvailable(){},setOnly(){},apply(){},setEqListen(band){bus.heard.push(band)}};
  buses.push(bus);
  return bus;
 };
 const context={destination:new Node(),state:'running',audioWorklet:{addModule:async()=>{}},createGain:()=>new Node()};
 const scope=vm.createContext({SID_CHIP_COUNT:6,AudioWorkletNode:Worklet,loadSidWasm:async()=>new ArrayBuffer(8),
  createSidWriteBatcher:()=>({close(){}}),closeSidContext:async()=>{},createMasterFxBus:makeBus,
  createMasterStage:()=>({input:new Node(),output:new Node(),apply(){},setSkipped(){}}),setTimeout,clearTimeout});
 vm.runInContext(source+'\nthis.factory=createReSidFpAudio;',scope);
 const audio=await scope.factory({context});
 const heard=name=>buses.find(bus=>bus.name===name).heard.splice(0);
 audio.setEqListen('synth','mid');
 assert.deepEqual([heard('synth'),heard('drums')],[['mid'],[null]]);
 audio.setEqListen('drums','low');
 assert.deepEqual([heard('synth'),heard('drums')],[[null],['low']]);
 audio.setEqListen('drums',null);
 assert.deepEqual([heard('synth'),heard('drums')],[[null],[null]]);
 await audio.close();
});

