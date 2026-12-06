import test from 'node:test';
import assert from 'node:assert/strict';
import {detectGlide,detectVibrato,notePitchTrack,summarizePitchModulation} from '../src/features/sid-instrument-lab/detect-pitch-modulation.js';
import {exportSidInstrumentPreset} from '../src/features/sid-instrument-lab/export-instrument-preset.js';

const FRAME=19656;
// Turrican-style: an 8-frame triangle (6.25 Hz) of ±0.15 st, moving from the third frame.
const vibratoTrack=Array.from({length:24},(_,i)=>{
 if(i<1)return 60;
 const p=((i-1)%8)/8;
 const tri=p<0.25?4*p:p<0.75?2-4*p:4*p-4;
 return 60+0.15*tri;
});

test('vibrato: depth in cents, rate from the turns, delay before it starts',()=>{
 const found=detectVibrato(vibratoTrack);
 assert.deepEqual({depth:found.depth,rate:found.rate,delay:found.delay},{depth:15,rate:6.3,delay:20});
 assert.equal(typeof found.stepDepth,"number");
 assert.equal(detectVibrato(Array(24).fill(60)),null); // steady
 assert.equal(detectVibrato(Array.from({length:24},(_,i)=>60+(i%2?12:0))),null); // octave arpeggio
 assert.equal(detectVibrato(vibratoTrack.slice(0,6)),null); // too short
});

test('glide: a steady slide from the previous note; not a jump or a drum sweep',()=>{
 const slide=[67,65,63,61,60,60,60,60,60,60];
 assert.deepEqual(detectGlide(slide,67),{semitones:7,ms:80});
 assert.equal(detectGlide(slide,48),null); // does not start at the previous note
 assert.equal(detectGlide([67,60,60,60,60,60],67),null); // an immediate jump
 assert.equal(detectGlide([67,63,66,61,60,60,60,60],67),null); // turns back
});

test('per-frame pitch track reads frequency writes, including the release tail',()=>{
 const note={voice:1,startCycle:0,gateOffCycle:FRAME*2,endCycle:FRAME*2,initialRegisters:[0,0x10,0,0,0x41,0,0]};
 const writes=[{cycle:FRAME*3,register:1,value:0x20}];
 const track=notePitchTrack(note,writes,FRAME*5);
 assert.equal(track.length,5);
 assert.ok(Math.abs(track[4]-track[0]-12)<1e-9);
});

test('a sound keeps vibrato only when most of its notes have it; the preset carries it',()=>{
 const v={depth:15,rate:6.3,delay:20};
 const summary=summarizePitchModulation([{vibrato:v,glide:null},{vibrato:{...v,depth:19},glide:null},{vibrato:null,glide:null}]);
 assert.deepEqual(summary,{vibrato:{depth:17,stepDepth:17,rate:6.3,delay:20},glide:null});
 assert.equal(summarizePitchModulation([{vibrato:v},{vibrato:null},{vibrato:null}]).vibrato,null);
 const candidate={representative:{initialRegisters:[0,0,0,8,0x41,0x09,0xa9]},pitchModulation:{vibrato:v,glide:{ms:80}}};
 const preset=exportSidInstrumentPreset(candidate,{name:'Test',model:8580});
 const voice=JSON.parse(preset).preset.settings.sound.engines[0].voice;
 assert.equal(voice.vibratoDepth,15);
 assert.equal(voice.vibratoRate,6.3);
 assert.equal(voice.vibratoDelay,20);
 assert.equal(voice.glideTime,80);
 assert.equal(voice.glideMode,'always');
});

import {detectPwm,summarizePwm} from '../src/features/sid-instrument-lab/detect-pitch-modulation.js';

test('pulse-width sweep: ping-pong period, one-way speed, and the preset fields',()=>{
 // 57.5 ↔ 70 % in 10-frame halves: 2.5 Hz.
 const pingPong=Array.from({length:40},(_,i)=>{const p=i%20;return 57.5+1.25*(p<=10?p:20-p)});
 assert.deepEqual(detectPwm(pingPong),{center:63.8,depth:6.3,rate:2.5});
 assert.equal(detectPwm(Array(20).fill(50)),null);
 const oneWay=[0,13.3,14.2,15,15.8,16.7,17.5,18.3,19.1,20,20.8];
 const sweep=detectPwm(oneWay);
 assert.equal(sweep.center,17.1);
 assert.equal(summarizePwm([sweep,null,sweep]).depth,sweep.depth);
 assert.equal(summarizePwm([sweep,null,null]),null);
 const candidate={representative:{initialRegisters:[0,0,0,8,0x41,0x09,0xa9]},pwm:{center:63.8,depth:6.3,rate:2.5},
  filter:{routed:false,cutoff:544,resonance:0,mode:0x30,volume:15}};
 const voice=JSON.parse(exportSidInstrumentPreset(candidate,{name:'T',model:8580})).preset.settings.sound.engines[0];
 assert.deepEqual([voice.voice.pulse,voice.voice.pwmDepth,voice.voice.pwmRate],[63.8,6.3,2.5]);
 assert.deepEqual(voice.filter,{cutoff:10000,resonance:0,volume:100,mode:'lowpass'});
 const routed=JSON.parse(exportSidInstrumentPreset({...candidate,filter:{...candidate.filter,routed:true,resonance:6}},{name:'T',model:8580})).preset.settings.sound.engines[0].filter;
 assert.deepEqual(routed,{cutoff:2694,resonance:40,volume:100,mode:'lowpass'});
});

test('Step Hz: the Lab gives the fixed step at middle C and turns Step Hz on',()=>{
 const reg=semis=>12*Math.log2(semis);
 // A fixed step of 40 register units around register 2000 and 8000: deeper in cents on the low note.
 const wobble=(base,step)=>Array.from({length:24},(_,i)=>{const p=(i%8)/8;const t=p<0.25?4*p:p<0.75?2-4*p:4*p-4;return reg(base+step*t)});
 const low=detectVibrato(wobble(2000,40)),high=detectVibrato(wobble(8000,40));
 assert.ok(low.depth>3*high.depth);
 assert.ok(Math.abs(low.stepDepth-high.stepDepth)<=1);
 const candidate={representative:{initialRegisters:[0,0,0,8,0x41,0x09,0xa9]},pitchModulation:{vibrato:{depth:20,stepDepth:16,rate:6.3,delay:20}}};
 const voice=JSON.parse(exportSidInstrumentPreset(candidate,{name:'T',model:8580})).preset.settings.sound.engines[0].voice;
 assert.equal(voice.vibratoDepth,16);
 assert.equal(voice.vibratoStepHz,true);
});
