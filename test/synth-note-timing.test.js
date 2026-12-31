// The measuring function of scripts/synth-note-timing.mjs, on made-up notes with a known start.
import test from 'node:test';
import assert from 'node:assert/strict';
import {noteOnsetMs} from '../scripts/synth-note-timing.mjs';

const HZ=2000,LEVEL=8000,STEP_MS=100;
/** A tone whose level is level(ms), with the step at STEP_MS. */
const tone=(sampleRate,level)=>Int16Array.from({length:Math.round(sampleRate*0.25)},(_,i)=>
 LEVEL*level(i*1000/sampleRate-STEP_MS)*Math.sin(2*Math.PI*HZ*i/sampleRate));
const onset=(sampleRate,level,stepMs)=>noteOnsetMs(tone(sampleRate,level),Math.round(STEP_MS*sampleRate/1000),sampleRate,stepMs);
const near=(value,expected)=>assert.ok(value!==null&&Math.abs(value-expected)<=1.5,value+' ms, expected about '+expected);

for(const sampleRate of [44100,48000,96000]){
 test('a note\'s start is found after silence and over the note before: '+sampleRate+' Hz',()=>{
  for(const start of [-2,0,12,33]){
   near(onset(sampleRate,ms=>ms<start?0:1),start);
   near(onset(sampleRate,ms=>ms<start?0.5:1),start);
   // The note before fades, the new one decays below where that one was.
   near(onset(sampleRate,ms=>ms<start?0.5*Math.exp(-(ms+STEP_MS)/100):Math.exp(-(ms-start)/15)),start);
  }
 });
}

test('no start where no note rises: silence, a held level, a fading tail',()=>{
 for(const level of [()=>0,()=>0.5,ms=>Math.exp(-(ms+STEP_MS)/100)])assert.equal(onset(48000,level),null);
});

test('in a short step the next note is not taken for this one',()=>{
 const nextOnly=ms=>ms<38?0:1;
 near(onset(48000,nextOnly),38);
 assert.equal(onset(48000,nextOnly,40),null);
});
