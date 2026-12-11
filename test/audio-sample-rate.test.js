import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeElement} from './fixtures/fake-dom.mjs';
import {
 AUDIO_SAMPLE_RATE_KEY,AUDIO_SAMPLE_RATE_CHOICES,normalizeAudioSampleRate,readAudioSampleRate,
 writeAudioSampleRate,requestedSampleRate,formatSampleRate,
} from '../src/audio-sample-rate-pref.js';
import {mountAudioSampleRatePref} from '../src/audio-sample-rate-ui.js';
import {mountAudioBufferPref} from '../src/audio-buffer-ui.js';
import {AUDIO_BUFFER_KEY} from '../src/audio-buffer-pref.js';
import {SAMPLE_RATES,leadFramesFor} from '../scripts/drum-sequence-node-render.mjs';

function memoryStorage(initial={}){
 const map=new Map(Object.entries(initial));
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k),map};
}

test('choices are Device default, 44.1, 48 and 96 kHz; anything else is Device default',()=>{
 assert.deepEqual([...AUDIO_SAMPLE_RATE_CHOICES],['device',44100,48000,96000]);
 assert.equal(normalizeAudioSampleRate('96000'),96000);
 for(const bad of ['device',null,undefined,'','22050',192000,NaN])assert.equal(normalizeAudioSampleRate(bad),'device');
});

test('the choice round-trips; Device default clears the key and requests no rate',()=>{
 const storage=memoryStorage();
 assert.equal(readAudioSampleRate(storage),'device');
 assert.equal(requestedSampleRate('device'),null);
 assert.equal(writeAudioSampleRate(storage,44100),44100);
 assert.equal(storage.map.get(AUDIO_SAMPLE_RATE_KEY),'44100');
 assert.equal(requestedSampleRate(readAudioSampleRate(storage)),44100);
 writeAudioSampleRate(storage,'device');
 assert.equal(storage.map.has(AUDIO_SAMPLE_RATE_KEY),false);
 const broken={getItem(){throw new Error('denied')},setItem(){throw new Error('denied')},removeItem(){throw new Error('denied')}};
 assert.equal(readAudioSampleRate(broken),'device');
 assert.doesNotThrow(()=>writeAudioSampleRate(broken,48000));
});

test('rates format in kHz',()=>{
 assert.equal(formatSampleRate(44100),'44.1 kHz');
 assert.equal(formatSampleRate(48000),'48 kHz');
 assert.equal(formatSampleRate(96000),'96 kHz');
});

function mount({storage=memoryStorage(),canRestart=()=>true,running=false}={}){
 const els={audioSampleRate:fakeElement(),audioSampleRateStatus:fakeElement()};
 const restarts=[],state={running};
 const pref=mountAudioSampleRatePref(id=>els[id],{
  storage,createOption:()=>fakeElement(),canRestart,engineRunning:()=>state.running,restart:()=>restarts.push(1),
 });
 return {els,pref,storage,restarts,state};
}

test('the default requests no rate, so the engine starts exactly as before',()=>{
 const {els,pref}=mount();
 assert.deepEqual(els.audioSampleRate.children.map(option=>option.value),['device','44100','48000','96000']);
 assert.equal(els.audioSampleRate.value,'device');
 assert.equal(pref.requested(),null);
 pref.engineStarted({sampleRate:44100});
 assert.equal(els.audioSampleRateStatus.dataset.state,'default');
 assert.equal(pref.snapshot().actual,44100);
});

test('choosing a rate saves it, restarts a running engine once, and is then active',()=>{
 const {els,pref,storage,restarts}=mount({running:true});
 pref.requested();pref.engineStarted({sampleRate:48000});
 els.audioSampleRate.value='96000';
 els.audioSampleRate.dispatch('change');
 assert.equal(storage.map.get(AUDIO_SAMPLE_RATE_KEY),'96000');
 assert.equal(restarts.length,1);
 assert.equal(els.audioSampleRateStatus.dataset.state,'saved','not applied until the engine restarts');
 assert.equal(pref.requested(),96000);
 pref.engineStarted({sampleRate:96000});
 assert.equal(els.audioSampleRateStatus.dataset.state,'active');
 els.audioSampleRate.dispatch('change');
 assert.equal(restarts.length,1,'same value again: no restart');
});

test('with no engine yet, a change is saved without a restart',()=>{
 const {els,storage,restarts}=mount();
 els.audioSampleRate.value='44100';
 els.audioSampleRate.dispatch('change');
 assert.equal(storage.map.get(AUDIO_SAMPLE_RATE_KEY),'44100');
 assert.equal(restarts.length,0);
});

test('while recording or busy, the change is refused and the menu snaps back',()=>{
 const {els,storage,restarts}=mount({running:true,canRestart:()=>false});
 els.audioSampleRate.value='96000';
 els.audioSampleRate.dispatch('change');
 assert.equal(els.audioSampleRate.value,'device');
 assert.equal(storage.map.has(AUDIO_SAMPLE_RATE_KEY),false);
 assert.equal(restarts.length,0);
 assert.equal(els.audioSampleRateStatus.dataset.state,'blocked');
});

test('a refused rate is reported as a fallback to the device rate',()=>{
 const {els,pref}=mount({storage:memoryStorage({[AUDIO_SAMPLE_RATE_KEY]:'96000'})});
 assert.equal(pref.requested(),96000);
 pref.rejected(96000);
 pref.engineStarted({sampleRate:48000});
 assert.equal(els.audioSampleRateStatus.dataset.state,'fallback');
 assert.deepEqual(pref.snapshot(),{choice:96000,appliedChoice:96000,requested:96000,actual:48000,refused:96000});
 // The next start asks again and clears the refusal.
 assert.equal(pref.requested(),96000);
 pref.engineStarted({sampleRate:96000});
 assert.equal(els.audioSampleRateStatus.dataset.state,'active');
});

test('a context that runs at a different rate than asked is a fallback, not active',()=>{
 const {els,pref}=mount({storage:memoryStorage({[AUDIO_SAMPLE_RATE_KEY]:'44100'})});
 pref.requested();
 pref.engineStarted({sampleRate:48000});
 assert.equal(els.audioSampleRateStatus.dataset.state,'fallback');
});

test('missing Prefs elements are tolerated (startup sandbox)',()=>{
 const pref=mountAudioSampleRatePref(()=>null,{storage:memoryStorage()});
 assert.equal(pref.requested(),null);
 assert.doesNotThrow(()=>pref.engineStarted({sampleRate:48000}));
});

test('the buffer hint uses the rate being requested, not the last one the engine ran at',()=>{
 const els={audioBufferSize:fakeElement(),audioBufferStatus:fakeElement()};
 const buffer=mountAudioBufferPref(id=>els[id],{
  storage:memoryStorage({[AUDIO_BUFFER_KEY]:'512'}),createOption:()=>fakeElement(),setTimer(){},
 });
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' ≈ '+b);
 near(buffer.latencyHint(96000),512/96000);
 near(buffer.latencyHint(44100),512/44100);
 near(buffer.latencyHint(),512/48000);
 near(buffer.latencyHint(null),512/48000);
});

test('the Node drum renderer covers the offered rates with a whole-block lead of about 10.7 ms',()=>{
 assert.deepEqual([...SAMPLE_RATES],AUDIO_SAMPLE_RATE_CHOICES.filter(choice=>choice!=='device'));
 for(const rate of SAMPLE_RATES){
  const frames=leadFramesFor(rate);
  assert.equal(frames%128,0);
  const ms=frames/rate*1000;
  assert.ok(ms>9&&ms<13,rate+' Hz lead '+ms+' ms');
 }
 assert.equal(leadFramesFor(48000),512,'48 kHz is unchanged');
});
