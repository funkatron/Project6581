import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../src/create-residfp-audio.js',import.meta.url),'utf8')
 .replace(/^import .*;\n/gm,'').replace('export async function createReSidFpAudio','async function createReSidFpAudio');
test('diagnostic bypass attenuates, preserves unrelated taps and restores protected route',async()=>{
 class Node{
  links=new Set();gain={value:1};threshold={};knee={};ratio={};attack={};release={};
  connect(to){this.links.add(to)}
  disconnect(to){if(to)this.links.delete(to);else this.links.clear()}
 }
 class Worklet extends Node{port={postMessage(){},close(){}}}
 const destination=new Node(),output=new Node(),safety=new Node(),recordingTap=new Node();
 const context={destination,state:'running',audioWorklet:{addModule:async()=>{}},
  createDynamicsCompressor:()=>safety,createGain:()=>new Node()};
 const scope=vm.createContext({AudioWorkletNode:Worklet,loadSidWasm:async()=>new ArrayBuffer(8),
  createSidWriteBatcher:()=>({close(){}}),closeSidContext:async()=>{},
  createMasterFxBus:()=>({output,keysInput:new Node(),drumsInput:new Node()}),
  setTimeout,clearTimeout});
 vm.runInContext(source+'\nthis.factory=createReSidFpAudio;',scope);
 const audio=await scope.factory({context});
 output.connect(recordingTap);
 assert.equal(audio.getDiagnosticBypass(),false);assert.ok(output.links.has(safety));
 audio.setDiagnosticBypass(true);
 const gain=[...output.links].find(node=>node!==recordingTap);
 assert.equal(gain.gain.value,0.125);assert.ok(gain.links.has(destination));
 assert.ok(!output.links.has(safety));assert.ok(output.links.has(recordingTap));
 audio.setDiagnosticBypass(true);assert.equal(output.links.size,2);
 audio.setDiagnosticBypass(false);
 assert.ok(output.links.has(safety));assert.ok(output.links.has(recordingTap));
 assert.equal(gain.links.size,0);assert.equal(audio.getDiagnosticBypass(),false);
 await audio.close();
});
