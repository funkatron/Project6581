import test from 'node:test';
import assert from 'node:assert/strict';
import {createPerformanceInstrumentState} from '../src/performance-instrument-state.js';

function mockInstrumentControls(initial={voiceCount:1,unisonCount:1,mode:'mono',detune:12}){
  const els={};
  for(const [field,id] of Object.entries({voiceCount:'voiceCount',unisonCount:'unisonCount',mode:'voiceAssign',detune:'detune'})){
    els[id]={value:String(initial[field]),listeners:[],dispatchEvent(){for(const fn of this.listeners)fn()}};
    els[id].addEventListener=(type,fn)=>{if(type==='change'||type==='input')els[id].listeners.push(fn)};
  }
  els.detuneValue={textContent:''};
  const $=id=>id==='detuneValue'?els.detuneValue:els[id];
  return {$,els};
}

test('createPerformanceInstrumentState mirrors controls and clamps unison',()=>{
  const {$}=mockInstrumentControls({voiceCount:6,unisonCount:2,mode:'poly',detune:8});
  let n=0;
  const instrument=createPerformanceInstrumentState($,{onChange:()=>n++,formatDetune:v=>v+'¢'});
  assert.equal(instrument.voiceCount,6);
  assert.equal(instrument.set({voiceCount:3,unisonCount:9}),true);
  assert.equal(instrument.unisonCount,3);
  assert.equal($('voiceCount').value,'3');
  assert.ok(n>=1);
});

test('applyFromPreset restores instrument block',()=>{
  const {$}=mockInstrumentControls();
  const instrument=createPerformanceInstrumentState($);
  instrument.applyFromPreset({voiceCount:4,unisonCount:2,mode:'legato',detune:20});
  // A patch without a velocity amount (saved before it existed) follows velocity fully.
  assert.deepEqual(instrument.getState(),{voiceCount:4,unisonCount:2,mode:'legato',detune:20,velocity:100});
  // The control steps by 25 % (Off, 25, 50, 75, 100): other saved values snap to the nearest.
  instrument.applyFromPreset({voiceCount:4,unisonCount:2,mode:'legato',detune:20,velocity:35});
  assert.equal(instrument.getState().velocity,25);
  instrument.applyFromPreset({voiceCount:4,unisonCount:2,mode:'legato',detune:20,velocity:0});
  assert.equal(instrument.getState().velocity,0);
});
// Fix B (2026-12-11): a view that redraws on `change` (the VOICES Unison readout) must show
// the value the slice (and so the engine and a saved preset) holds, after every change.
test('Unison control, its change listeners and the slice agree after preset loads and Voices/Assign changes',()=>{
  const {$,els}=mockInstrumentControls();
  const instrument=createPerformanceInstrumentState($);
  let shown=els.unisonCount.value;
  els.unisonCount.addEventListener('change',()=>{shown=els.unisonCount.value});
  const user=(id,value)=>{els[id].value=String(value);els[id].dispatchEvent()};
  const agree=step=>{
    const unison=String(instrument.getState().unisonCount);
    assert.equal(els.unisonCount.value,unison,step+': select');
    assert.equal(shown,unison,step+': view');
  };
  instrument.applyFromPreset({voiceCount:9,unisonCount:3,mode:'poly',detune:24});
  agree('preset 9/3');
  assert.equal(instrument.unisonCount,3);
  user('voiceCount',1);agree('Voices 1');
  assert.equal(instrument.unisonCount,1);
  user('voiceCount',9);agree('Voices 9');
  user('unisonCount',3);agree('Unison 3');
  user('voiceAssign','mono');agree('Assign Mono');
  user('voiceAssign','poly');agree('Assign Poly');
  user('voiceCount',2);agree('Voices 2');
  assert.equal(instrument.unisonCount,2);
  instrument.applyFromPreset({voiceCount:9,unisonCount:3,mode:'poly',detune:24});
  agree('preset 9/3 again');
});

test('controls that start above the Voices limit are clamped on mount',()=>{
  const {$,els}=mockInstrumentControls({voiceCount:2,unisonCount:3,mode:'poly',detune:12});
  const instrument=createPerformanceInstrumentState($);
  assert.equal(instrument.unisonCount,2);
  assert.equal(els.unisonCount.value,'2');
});
