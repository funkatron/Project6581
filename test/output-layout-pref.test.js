import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OUTPUT_LAYOUT_STORAGE_KEY,mountOutputLayoutPref,outputLayoutStatus,readSavedOutputLayout,writeSavedOutputLayout} from '../src/output-layout-pref.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
function memoryStorage(initial={}){
 const data={...initial};
 return {getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=String(v)},removeItem:k=>{delete data[k]},data};
}
function fakeDom(){
 const options=[{value:'stereo',disabled:false},{value:'split',disabled:false}];
 const select={value:'stereo',options,listeners:[],addEventListener(type,fn){this.listeners.push(fn)},choose(value){this.value=value;for(const fn of this.listeners)fn()}};
 const status={textContent:'',dataset:{}};
 return {select,status,split:options[1],$:id=>({outputLayout:select,outputLayoutStatus:status})[id]??null};
}
/** Engine stand-in: split works when it has stems and `channels` ≥ 4. */
function fakeEngine(channels){
 const engine={channels,calls:[],setOutputLayout(wanted){
  engine.calls.push(wanted);
  const reason=engine.channels>=4?null:'channels';
  return {wanted,active:wanted==='split'&&!reason?'split':'stereo',reason,maxChannels:engine.channels};
 }};
 return engine;
}

test('the saved choice: stereo unless split was stored',()=>{
 const storage=memoryStorage();
 assert.equal(readSavedOutputLayout(storage),'stereo');
 writeSavedOutputLayout(storage,'split');
 assert.equal(storage.data[OUTPUT_LAYOUT_STORAGE_KEY],'split');
 assert.equal(readSavedOutputLayout(storage),'split');
 writeSavedOutputLayout(storage,'stereo');
 assert.equal(OUTPUT_LAYOUT_STORAGE_KEY in storage.data,false);
 assert.equal(readSavedOutputLayout({getItem(){throw new Error('blocked')}}),'stereo');
});

test('every engine state has a status line',()=>{
 const states=[null,
  {active:'stereo',reason:null,maxChannels:4},{active:'split',reason:null,maxChannels:4},
  {active:'stereo',reason:'channels',maxChannels:2},{active:'stereo',reason:'stems',maxChannels:4},
  {active:'stereo',reason:'engine',maxChannels:2},{active:'stereo',reason:'diagnostic',maxChannels:4}];
 const seen=new Set();
 for(const wanted of ['stereo','split'])for(const state of states){
  const text=outputLayoutStatus(wanted,state);
  assert.ok(text.length>10,wanted+' '+JSON.stringify(state));
  seen.add(text);
 }
 assert.ok(seen.size>=9,'the states are told apart');
});

test('choosing split saves it and switches the running engine',()=>{
 const dom=fakeDom(),storage=memoryStorage(),engine=fakeEngine(4),changes=[];
 const pref=mountOutputLayoutPref(dom.$,{storage,getEngine:()=>engine,onChange:snapshot=>changes.push(snapshot)});
 assert.equal(pref.wanted,'stereo');
 pref.apply();
 assert.equal(dom.split.disabled,false);
 dom.select.choose('split');
 assert.equal(storage.data[OUTPUT_LAYOUT_STORAGE_KEY],'split');
 assert.deepEqual(pref.snapshot(),{wanted:'split',active:'split',reason:null,maxChannels:4});
 assert.equal(dom.status.dataset.state,'active');
 assert.deepEqual(changes.at(-1),pref.snapshot());
 dom.select.choose('stereo');
 assert.equal(pref.snapshot().active,'stereo');
 assert.equal(dom.status.dataset.state,'stereo');
});

test('too few channels: split can’t be picked; a saved split falls back and returns with the device',()=>{
 const dom=fakeDom(),engine=fakeEngine(2);
 mountOutputLayoutPref(dom.$,{storage:memoryStorage(),getEngine:()=>engine}).apply();
 assert.equal(dom.split.disabled,true);

 const saved=fakeDom(),changes=[];
 const pref=mountOutputLayoutPref(saved.$,{storage:memoryStorage({[OUTPUT_LAYOUT_STORAGE_KEY]:'split'}),getEngine:()=>engine,onChange:snapshot=>changes.push(snapshot)});
 assert.equal(saved.select.value,'split');
 assert.equal(saved.status.dataset.state,'pending');
 pref.apply();
 assert.equal(saved.split.disabled,false,'the saved choice stays shown');
 assert.deepEqual(pref.snapshot(),{wanted:'split',active:'stereo',reason:'channels',maxChannels:2});
 assert.equal(saved.status.dataset.state,'fallback');
 engine.channels=8;
 assert.equal(pref.apply().active,'split');
 pref.apply();
 assert.equal(changes.length,2,'reported only when something changed');
});

test('before the engine starts, or with an engine that can’t split, nothing breaks',()=>{
 const dom=fakeDom();
 const pref=mountOutputLayoutPref(dom.$,{storage:memoryStorage(),getEngine:()=>null});
 assert.deepEqual(pref.apply(),{wanted:'stereo',active:null,reason:null,maxChannels:null});
 const old=mountOutputLayoutPref(fakeDom().$,{storage:memoryStorage(),getEngine:()=>({})});
 assert.equal(old.apply().active,null);
 const throwing=mountOutputLayoutPref(fakeDom().$,{storage:memoryStorage(),getEngine:()=>({setOutputLayout(){throw new Error('closed')}})});
 assert.equal(throwing.apply().active,null);
});

test('the studio applies the choice at engine start, when the device changes and when the stems arrive',()=>{
 const studio=read('src/sid-studio.js');
 assert.match(studio,/mountOutputLayoutPref\(\$,\{getEngine:\(\)=>sidAudio,/);
 assert.match(studio,/audio\.setDcBlock\?\.\(fxDcBlock\.enabled\);\s*outputLayout\.apply\(\);/);
 assert.match(studio,/audioOutput\.attach\(context\)\.then\(\(\)=>outputLayout\.apply\(\)/);
 assert.match(studio,/traceStudio\('audio-output',snapshot\);outputLayout\.apply\(\)/);
 assert.match(studio,/event\?\.type==='output-layout'\)\{if\(current\(\)\)outputLayout\.apply\(\)/);
 const html=read('index.html');
 assert.match(html,/<select id="outputLayout"><option value="stereo">[^<]*<\/option><option value="split">[^<]*<\/option><\/select>/);
 assert.match(html,/<p id="outputLayoutStatus"[^>]*role="status"/);
});
