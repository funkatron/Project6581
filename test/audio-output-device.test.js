import test from 'node:test';
import assert from 'node:assert/strict';
import {
 AUDIO_OUTPUT_STORAGE_KEY,audioOutputSupported,listAudioOutputs,readSavedAudioOutput,
 writeSavedAudioOutput,resolveAudioOutput,currentSinkId,
} from '../src/audio-output-device.js';

function memoryStorage(initial={}){
 const map=new Map(Object.entries(initial));
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k),map};
}
const devices=[
 {kind:'audioinput',deviceId:'mic',label:'Mic'},
 {kind:'audiooutput',deviceId:'default',label:'Default'},
 {kind:'audiooutput',deviceId:'communications',label:'Comms'},
 {kind:'audiooutput',deviceId:'usb',label:'USB Interface'},
 {kind:'audiooutput',deviceId:'usb',label:'USB Interface'},
 {kind:'audiooutput',deviceId:'hdmi',label:''},
];

test('support needs setSinkId and enumerateDevices',()=>{
 class WithSink{setSinkId(){}}
 class Without{}
 assert.equal(audioOutputSupported(WithSink,{enumerateDevices(){}}),true);
 assert.equal(audioOutputSupported(Without,{enumerateDevices(){}}),false);
 assert.equal(audioOutputSupported(WithSink,undefined),false);
 assert.equal(audioOutputSupported(undefined,{enumerateDevices(){}}),false);
});

test('lists real outputs only, without aliases or duplicates',()=>{
 assert.deepEqual(listAudioOutputs(devices),[
  {deviceId:'usb',label:'USB Interface'},
  {deviceId:'hdmi',label:''},
 ]);
 assert.deepEqual(listAudioOutputs(undefined),[]);
});

test('saved choice round-trips; default and bad data read as null',()=>{
 const storage=memoryStorage();
 assert.equal(readSavedAudioOutput(storage),null);
 writeSavedAudioOutput(storage,{deviceId:'usb',label:'USB Interface'});
 assert.deepEqual(readSavedAudioOutput(storage),{deviceId:'usb',label:'USB Interface'});
 writeSavedAudioOutput(storage,null);
 assert.equal(storage.map.has(AUDIO_OUTPUT_STORAGE_KEY),false);
 writeSavedAudioOutput(storage,{deviceId:'default',label:'x'});
 assert.equal(readSavedAudioOutput(storage),null);
 storage.setItem(AUDIO_OUTPUT_STORAGE_KEY,'{not json');
 assert.equal(readSavedAudioOutput(storage),null);
 storage.setItem(AUDIO_OUTPUT_STORAGE_KEY,JSON.stringify({deviceId:'default',label:'x'}));
 assert.equal(readSavedAudioOutput(storage),null);
});

test('storage errors are ignored',()=>{
 const broken={getItem(){throw new Error('denied')},setItem(){throw new Error('denied')},removeItem(){throw new Error('denied')}};
 assert.equal(readSavedAudioOutput(broken),null);
 assert.doesNotThrow(()=>writeSavedAudioOutput(broken,{deviceId:'usb',label:'USB'}));
});

test('resolves by ID, then by label, else missing (default output)',()=>{
 const outputs=listAudioOutputs(devices);
 assert.deepEqual(resolveAudioOutput(null,outputs),{deviceId:'',label:'',match:'default'});
 assert.deepEqual(resolveAudioOutput({deviceId:'usb',label:'Old name'},outputs),{deviceId:'usb',label:'USB Interface',match:'id'});
 assert.deepEqual(resolveAudioOutput({deviceId:'old-id',label:'USB Interface'},outputs),{deviceId:'usb',label:'USB Interface',match:'label'});
 assert.deepEqual(resolveAudioOutput({deviceId:'gone',label:'Gone'},outputs),{deviceId:'',label:'Gone',match:'missing'});
 assert.equal(resolveAudioOutput({deviceId:'gone',label:''},[{deviceId:'x',label:''}]).match,'missing');
});

test('current sink ID treats the default and silent sinks as default',()=>{
 assert.equal(currentSinkId({sinkId:'usb'}),'usb');
 assert.equal(currentSinkId({sinkId:''}),'');
 assert.equal(currentSinkId({sinkId:{type:'none'}}),'');
 assert.equal(currentSinkId(null),'');
});
