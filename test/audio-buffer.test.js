import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeElement} from './fixtures/fake-dom.mjs';
import {
 AUDIO_BUFFER_KEY,AUDIO_BUFFER_MEASURED_KEY,AUDIO_BUFFER_CHOICES,normalizeAudioBuffer,readAudioBuffer,
 writeAudioBuffer,requestedBufferMs,latencyHintFor,readMeasuredBuffers,measureContextLatency,
} from '../src/audio-buffer-pref.js';
import {mountAudioBufferPref} from '../src/audio-buffer-ui.js';

function memoryStorage(initial={}){
 const map=new Map(Object.entries(initial));
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k),map};
}
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,actual+' ≈ '+expected);

test('choices are Auto and the four fixed sizes; anything else is Auto',()=>{
 assert.deepEqual([...AUDIO_BUFFER_CHOICES],['auto',128,256,512,1024]);
 assert.equal(normalizeAudioBuffer('512'),512);
 assert.equal(normalizeAudioBuffer(1024),1024);
 for(const bad of ['auto',null,undefined,'','300',64,2048,NaN])assert.equal(normalizeAudioBuffer(bad),'auto');
});

test('the choice round-trips; Auto clears the key',()=>{
 const storage=memoryStorage();
 assert.equal(readAudioBuffer(storage),'auto');
 assert.equal(writeAudioBuffer(storage,256),256);
 assert.equal(storage.map.get(AUDIO_BUFFER_KEY),'256');
 assert.equal(readAudioBuffer(storage),256);
 writeAudioBuffer(storage,'auto');
 assert.equal(storage.map.has(AUDIO_BUFFER_KEY),false);
 const broken={getItem(){throw new Error('denied')},setItem(){throw new Error('denied')},removeItem(){throw new Error('denied')}};
 assert.equal(readAudioBuffer(broken),'auto');
 assert.doesNotThrow(()=>writeAudioBuffer(broken,512));
});

test('buffer sizes convert to seconds at 44.1, 48 and 96 kHz; Auto stays interactive',()=>{
 assert.equal(latencyHintFor('auto',48000),'interactive');
 for(const rate of [44100,48000,96000]){
  for(const samples of [128,256,512,1024]){
   near(latencyHintFor(samples,rate),samples/rate);
   near(requestedBufferMs(samples,rate),samples/rate*1000);
  }
 }
 near(latencyHintFor(512,undefined),512/48000);
 near(latencyHintFor(512,0),512/48000);
 assert.equal(requestedBufferMs('auto',48000),null);
});

test('context latency is read in milliseconds; a missing output estimate is 0',()=>{
 assert.deepEqual(measureContextLatency({baseLatency:0.01,outputLatency:0.02}),{baseMs:10,outputMs:20});
 assert.deepEqual(measureContextLatency({baseLatency:0.01}),{baseMs:10,outputMs:0});
 assert.equal(measureContextLatency({}),null);
 assert.equal(measureContextLatency(null),null);
});

test('measured results ignore bad data',()=>{
 const storage=memoryStorage({[AUDIO_BUFFER_MEASURED_KEY]:JSON.stringify({sampleRate:44100,results:{512:{baseMs:11.6,outputMs:20},64:{baseMs:1,outputMs:1},256:{baseMs:'x'}}})});
 assert.deepEqual(readMeasuredBuffers(storage),{sampleRate:44100,results:{512:{baseMs:11.6,outputMs:20}}});
 assert.deepEqual(readMeasuredBuffers(memoryStorage({[AUDIO_BUFFER_MEASURED_KEY]:'{nope'})),{sampleRate:null,results:{}});
});

class FakeContext{
 constructor({sampleRate=48000,baseLatency=0.01,outputLatency=0}={}){
  Object.assign(this,{sampleRate,baseLatency,outputLatency,state:'running',listeners:[]});
 }
 addEventListener(type,fn){if(type==='statechange')this.listeners.push(fn)}
}
function mount({storage=memoryStorage(),canRestart=()=>true,running=false}={}){
 const els={audioBufferSize:fakeElement(),audioBufferStatus:fakeElement(),audioBufferMeasured:fakeElement()};
 const timers=[],restarts=[];
 const state={running};
 const pref=mountAudioBufferPref(id=>els[id],{
  storage,createOption:()=>fakeElement(),setTimer:(fn,delay)=>timers.push({fn,delay}),
  canRestart,engineRunning:()=>state.running,restart:()=>restarts.push(1),
 });
 const runTimers=()=>{for(const timer of timers.splice(0))timer.fn()};
 return {els,pref,storage,timers,restarts,state,runTimers};
}
const optionValues=select=>select.children.map(option=>option.value);

test('the menu lists the five choices and starts on the saved one',()=>{
 const {els,pref}=mount({storage:memoryStorage({[AUDIO_BUFFER_KEY]:'512'})});
 assert.deepEqual(optionValues(els.audioBufferSize),['auto','128','256','512','1024']);
 assert.equal(els.audioBufferSize.value,'512');
 near(pref.latencyHint(),512/48000);
 assert.equal(els.audioBufferStatus.dataset.state,'saved');
});

test('the default is Auto: the engine gets the same hint as before',()=>{
 const {pref}=mount();
 assert.equal(pref.latencyHint(),'interactive');
 assert.equal(pref.snapshot().choice,'auto');
});

test('choosing a size saves it and restarts a running engine once',()=>{
 const {els,pref,storage,restarts}=mount({running:true});
 els.audioBufferSize.value='256';
 els.audioBufferSize.dispatch('change');
 assert.equal(storage.map.get(AUDIO_BUFFER_KEY),'256');
 assert.equal(restarts.length,1);
 near(pref.latencyHint(),256/48000);
 els.audioBufferSize.dispatch('change');
 assert.equal(restarts.length,1,'same value again: no restart');
});

test('with no engine yet, a change is saved without a restart',()=>{
 const {els,storage,restarts}=mount({running:false});
 els.audioBufferSize.value='1024';
 els.audioBufferSize.dispatch('change');
 assert.equal(storage.map.get(AUDIO_BUFFER_KEY),'1024');
 assert.equal(restarts.length,0);
});

test('while recording or busy, the change is refused and the menu snaps back',()=>{
 const {els,storage,restarts}=mount({running:true,canRestart:()=>false});
 els.audioBufferSize.value='512';
 els.audioBufferSize.dispatch('change');
 assert.equal(els.audioBufferSize.value,'auto');
 assert.equal(storage.map.has(AUDIO_BUFFER_KEY),false);
 assert.equal(restarts.length,0);
 assert.equal(els.audioBufferStatus.dataset.state,'blocked');
});

test('engine start records what the browser gave for that choice, and the sample rate',()=>{
 const {els,pref,storage,runTimers}=mount({storage:memoryStorage({[AUDIO_BUFFER_KEY]:'512'})});
 pref.latencyHint();
 const before=els.audioBufferMeasured.textContent;
 assert.ok(before.length>0);
 const context=new FakeContext({sampleRate:44100,baseLatency:0.0116,outputLatency:0});
 pref.engineStarted(context);
 assert.equal(els.audioBufferStatus.dataset.state,'active');
 assert.notEqual(els.audioBufferMeasured.textContent,before,'the per-choice summary updates with the measurement');
 let saved=JSON.parse(storage.map.get(AUDIO_BUFFER_MEASURED_KEY));
 assert.equal(saved.sampleRate,44100);
 near(saved.results[512].baseMs,11.6);
 assert.equal(saved.results[512].outputMs,0);
 // The output estimate arrives once audio has run; the delayed re-measure picks it up.
 context.outputLatency=0.02;
 runTimers();
 saved=JSON.parse(storage.map.get(AUDIO_BUFFER_MEASURED_KEY));
 near(saved.results[512].outputMs,20);
 near(pref.snapshot().baseMs,11.6);
 // The next context's hint uses the real sample rate.
 near(pref.latencyHint(),512/44100);
});

test('a later zero output estimate does not erase a real one',()=>{
 const {pref,storage,runTimers}=mount();
 pref.latencyHint();
 const context=new FakeContext({baseLatency:0.01,outputLatency:0.03});
 pref.engineStarted(context);
 context.outputLatency=0;
 runTimers();
 near(JSON.parse(storage.map.get(AUDIO_BUFFER_MEASURED_KEY)).results.auto.outputMs,30);
});

test('a measurement from a replaced context is ignored',()=>{
 const {pref,storage,runTimers}=mount();
 pref.latencyHint();
 const first=new FakeContext({baseLatency:0.01});
 pref.engineStarted(first);
 pref.latencyHint();
 const second=new FakeContext({baseLatency:0.02});
 pref.engineStarted(second);
 first.baseLatency=0.5;
 runTimers();
 near(JSON.parse(storage.map.get(AUDIO_BUFFER_MEASURED_KEY)).results.auto.baseMs,20);
});

test('a saved choice that has not been applied yet reports saved, not active',()=>{
 const {els,pref,state}=mount({running:false});
 pref.latencyHint();
 pref.engineStarted(new FakeContext());
 state.running=false;
 els.audioBufferSize.value='1024';
 els.audioBufferSize.dispatch('change');
 assert.equal(els.audioBufferStatus.dataset.state,'saved');
 assert.equal(pref.snapshot().appliedChoice,'auto');
 assert.equal(pref.snapshot().choice,1024);
});

test('missing Prefs elements are tolerated (startup sandbox)',()=>{
 const pref=mountAudioBufferPref(()=>null,{storage:memoryStorage(),setTimer(){}});
 assert.equal(pref.latencyHint(),'interactive');
 assert.doesNotThrow(()=>pref.engineStarted(new FakeContext()));
});
