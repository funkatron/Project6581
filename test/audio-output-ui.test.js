import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeElement} from './fixtures/fake-dom.mjs';
import {AUDIO_OUTPUT_STORAGE_KEY} from '../src/audio-output-device.js';
import {mountAudioOutputPref} from '../src/audio-output-ui.js';

function memoryStorage(initial={}){
 const map=new Map(Object.entries(initial));
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k),map};
}
function fakeMediaDevices(devices,{grant=true}={}){
 const listeners=[];
 const media={
  devices,granted:false,stopped:0,
  async enumerateDevices(){return media.devices},
  async getUserMedia(){
   if(!grant)throw Object.assign(new Error('blocked'),{name:'NotAllowedError'});
   media.granted=true;
   return {getTracks:()=>[{stop(){media.stopped++}}]};
  },
  addEventListener(type,fn){if(type==='devicechange')listeners.push(fn)},
  change(next){media.devices=next;for(const fn of listeners)fn()},
 };
 return media;
}
class FakeContext{
 constructor(){this.sinkId='';this.state='suspended';this.calls=[]}
 async setSinkId(id){
  this.calls.push(id);
  if(id==='broken')throw Object.assign(new Error('nope'),{name:'NotFoundError'});
  this.sinkId=id;
 }
}
const outputs=[
 {kind:'audiooutput',deviceId:'default',label:'Default'},
 {kind:'audiooutput',deviceId:'usb',label:'USB Interface'},
 {kind:'audiooutput',deviceId:'hdmi',label:'HDMI'},
];
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
function mount({devices=outputs,storage=memoryStorage(),permissionState='granted',grant=true,Ctor=FakeContext}={}){
 const els={audioOutputDevice:fakeElement(),audioOutputShowAll:fakeElement(),audioOutputStatus:fakeElement()};
 const media=fakeMediaDevices(devices,{grant});
 const permissions={async query(){return {state:permissionState,onchange:null}}};
 const pref=mountAudioOutputPref(id=>els[id],{
  storage,mediaDevices:media,permissions,AudioContextCtor:Ctor,createOption:()=>fakeElement(),
 });
 return {els,media,pref,storage};
}
const optionValues=select=>select.children.map(option=>option.value);

test('lists System default plus each real output',async()=>{
 const {els}=mount();
 await settle();
 assert.deepEqual(optionValues(els.audioOutputDevice),['','usb','hdmi']);
 assert.equal(els.audioOutputDevice.value,'');
 assert.equal(els.audioOutputStatus.dataset.state,'default');
 assert.equal(els.audioOutputShowAll.disabled,true,'already granted: nothing more to unlock');
});

test('choosing an output saves it and switches the running context without a restart',async()=>{
 const {els,pref,storage}=mount();
 const context=new FakeContext();
 await pref.attach(context);
 await settle();
 els.audioOutputDevice.value='usb';
 els.audioOutputDevice.dispatch('change');
 await settle();
 assert.equal(context.sinkId,'usb');
 assert.deepEqual(JSON.parse(storage.map.get(AUDIO_OUTPUT_STORAGE_KEY)),{deviceId:'usb',label:'USB Interface'});
 assert.equal(els.audioOutputStatus.dataset.state,'active');
 els.audioOutputDevice.value='';
 els.audioOutputDevice.dispatch('change');
 await settle();
 assert.equal(context.sinkId,'');
 assert.equal(storage.map.has(AUDIO_OUTPUT_STORAGE_KEY),false);
});

test('a saved choice applies when the engine context is attached',async()=>{
 const storage=memoryStorage({[AUDIO_OUTPUT_STORAGE_KEY]:JSON.stringify({deviceId:'hdmi',label:'HDMI'})});
 const {els,pref}=mount({storage});
 await settle();
 assert.equal(els.audioOutputDevice.value,'hdmi');
 const context=new FakeContext();
 await pref.attach(context);
 assert.equal(context.sinkId,'hdmi');
});

test('unplugging falls back to the default and keeps the choice; plugging back returns to it',async()=>{
 const storage=memoryStorage({[AUDIO_OUTPUT_STORAGE_KEY]:JSON.stringify({deviceId:'usb',label:'USB Interface'})});
 const {els,pref,media}=mount({storage});
 const context=new FakeContext();
 await settle();
 await pref.attach(context);
 assert.equal(context.sinkId,'usb');
 media.change(outputs.filter(device=>device.deviceId!=='usb'));
 await settle();await settle();
 assert.equal(context.sinkId,'');
 assert.equal(els.audioOutputStatus.dataset.state,'missing');
 assert.ok(storage.map.has(AUDIO_OUTPUT_STORAGE_KEY),'choice kept for when the device returns');
 const missing=els.audioOutputDevice.children.at(-1);
 assert.equal(missing.disabled,true);
 media.change(outputs);
 await settle();await settle();
 assert.equal(context.sinkId,'usb');
 assert.equal(els.audioOutputStatus.dataset.state,'active');
});

test('a device whose ID changed is found again by its name',async()=>{
 const storage=memoryStorage({[AUDIO_OUTPUT_STORAGE_KEY]:JSON.stringify({deviceId:'old-id',label:'USB Interface'})});
 const {pref}=mount({storage});
 const context=new FakeContext();
 await settle();
 await pref.attach(context);
 assert.equal(context.sinkId,'usb');
 assert.equal(pref.snapshot().match,'label');
});

test('without permission, Show all outputs asks once, stops the stream, then lists',async()=>{
 const {els,media}=mount({devices:[{kind:'audiooutput',deviceId:'default',label:''}],permissionState:'prompt'});
 await settle();
 assert.deepEqual(optionValues(els.audioOutputDevice),['']);
 assert.equal(els.audioOutputShowAll.disabled,false);
 media.devices=outputs;
 els.audioOutputShowAll.dispatch('click');
 await settle();await settle();
 assert.equal(media.granted,true);
 assert.equal(media.stopped,1,'the microphone track is stopped at once');
 assert.deepEqual(optionValues(els.audioOutputDevice),['','usb','hdmi']);
 assert.equal(els.audioOutputShowAll.disabled,true);
});

test('a saved device that needs permission says so instead of failing silently',async()=>{
 const storage=memoryStorage({[AUDIO_OUTPUT_STORAGE_KEY]:JSON.stringify({deviceId:'usb',label:'USB Interface'})});
 const {els}=mount({storage,devices:[{kind:'audiooutput',deviceId:'default',label:''}],permissionState:'prompt'});
 await settle();
 assert.equal(els.audioOutputStatus.dataset.state,'needs-permission');
});

test('a blocked microphone disables the button and reports it',async()=>{
 const {els}=mount({devices:[{kind:'audiooutput',deviceId:'default',label:''}],permissionState:'prompt',grant:false});
 await settle();
 els.audioOutputShowAll.dispatch('click');
 await settle();await settle();
 assert.equal(els.audioOutputShowAll.disabled,true);
 assert.equal(els.audioOutputStatus.dataset.state,'denied');
});

test('a failed switch keeps the previous output and reports an error',async()=>{
 const {els,pref}=mount({devices:[...outputs,{kind:'audiooutput',deviceId:'broken',label:'Broken'}]});
 const context=new FakeContext();
 await settle();
 await pref.attach(context);
 els.audioOutputDevice.value='broken';
 els.audioOutputDevice.dispatch('change');
 await settle();await settle();
 assert.equal(context.sinkId,'');
 assert.equal(els.audioOutputStatus.dataset.state,'error');
});

test('browsers without setSinkId disable the controls instead of hiding them',async()=>{
 class NoSink{}
 const {els,pref}=mount({Ctor:NoSink});
 await settle();
 assert.equal(els.audioOutputDevice.disabled,true);
 assert.equal(els.audioOutputDevice.hidden,false);
 assert.equal(els.audioOutputShowAll.disabled,true);
 assert.equal(els.audioOutputStatus.dataset.state,'unsupported');
 await pref.attach({sinkId:'',state:'running'});
 assert.equal(pref.snapshot().supported,false);
});

test('missing Prefs elements are tolerated (startup sandbox)',async()=>{
 const pref=mountAudioOutputPref(()=>null,{mediaDevices:undefined,AudioContextCtor:undefined});
 await pref.attach({});
 assert.equal(pref.snapshot().supported,false);
});
