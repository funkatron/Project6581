import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {mountForce8580Pref,FORCE_8580_KEY,force8580Status} from '../src/studio-preferences-ui.js';

function fakeDom(){
 const elements={force8580:{checked:false,listeners:[],addEventListener(type,fn){this.listeners.push(fn)}},force8580Status:{textContent:''}};
 return {$:id=>elements[id],elements};
}
const storage=initial=>{const map=new Map(initial);return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),map}};

test('8580 override is off by default, persists as a device setting, and reports its state',()=>{
 const {$,elements}=fakeDom(),store=storage([]),changes=[];
 const pref=mountForce8580Pref($,{storage:store,onChange:v=>changes.push(v)});
 assert.equal(pref.enabled,false);assert.equal(pref.model,null);
 assert.equal(elements.force8580.checked,false);
 assert.equal(elements.force8580Status.textContent,force8580Status(false));
 elements.force8580.checked=true;elements.force8580.listeners.forEach(fn=>fn());
 assert.equal(pref.model,8580);assert.deepEqual(changes,[true]);
 assert.equal(store.map.get(FORCE_8580_KEY),'on');
 assert.equal(mountForce8580Pref(fakeDom().$,{storage:store}).enabled,true);
});

// Runs the worklet processor class with a fake native engine.
const plain=value=>JSON.parse(JSON.stringify(value));
function loadProcessor(){
 const source=readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8');
 let Processor=null;
 const scope={sampleRate:48000,currentFrame:0,console,
  AudioWorkletProcessor:class{constructor(){this.port={postMessage:m=>this.sent.push(m)};this.sent=[]}},
  registerProcessor:(_name,cls)=>{Processor=cls},globalThis:{}};
 vm.runInNewContext(source,scope);
 const node=new Processor();
 const calls=[];
 node.exports={sid_init:(m,r)=>{calls.push(['init',m,r]);return 1},sid_reset:()=>calls.push(['reset']),
  sid_set_chip_model:(c,m)=>{calls.push(['chip',c,m]);return 1},sid_set_diagnostic_chip_count:()=>6,sid_init_stage:()=>6};
 return {node,calls};
}

test('worklet sends 8580 to the engine when forced but keeps and reports requested models',()=>{
 const {node,calls}=loadProcessor();
 node.port.onmessage({data:{type:'set-model',model:6581}});
 node.port.onmessage({data:{type:'set-chip-model',chip:4,model:6581}});
 // SID 5 already runs 6581 after init, so it isn't restarted (a restart only pops).
 assert.deepEqual(calls.filter(c=>c[0]!=='reset'),[['init',6581,48000]]);
 calls.length=0;node.sent.length=0;
 node.port.onmessage({data:{type:'force-model',model:8580}});
 assert.deepEqual(calls.filter(c=>c[0]!=='reset'),[['init',8580,48000],['chip',4,8580]]);
 assert.deepEqual(plain(node.sent.at(-1)),{type:'force-model-applied',model:8580});
 calls.length=0;node.sent.length=0;
 node.port.onmessage({data:{type:'set-chip-model',chip:2,model:6581}});
 assert.deepEqual(calls,[],'SID 3 already runs the forced 8580');
 assert.deepEqual(plain(node.sent.at(-1)),{type:'chip-model-ready',chip:2,model:6581},'reply keeps the requested model');
 calls.length=0;
 node.port.onmessage({data:{type:'force-model',model:null}});
 assert.deepEqual(calls.filter(c=>c[0]!=='reset'),[['init',6581,48000],['chip',2,6581],['chip',4,6581]],'removing the override restores requested models');
});

test('8580 override is wired through engine creation and is off unless the pref is on',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 const audio=readFileSync(new URL('../src/create-residfp-audio.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<input id="force8580" type="checkbox">/);
 assert.match(studio,/forceModel:forcedSidModel\(\)/);
 assert.match(studio,/syncEnginePans\(\);syncEngineChipGains\(\);syncSynthSidMutes\(\);/);
 assert.match(audio,/forceModel=forceModel===8580\?8580:null;/);
 assert.match(audio,/if\(forceModel\)node\.port\.postMessage\(\{type:'force-model',model:forceModel\}\);/);
 assert.match(audio,/model:forceModel\?\?model,sampleRate:/);
});
