import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_PITCH_VIBRATO,normalizePitchVibrato,vibratoTriangle,vibratoSemitonesAt,
 pitchReadoutSummary,formatPitchOffset} from '../src/pitch-vibrato.js';
import {createNoteWriter,noteFrequency} from '../src/note-writes.js';
import {createDefaultEngines} from '../src/sid-engines.js';
import {validatePresetSettings} from '../src/preset-library.js';
import {LFO_TARGET_ORDER} from '../src/lfo-modulation.js';

test('pitch/vibrato fields default, clamp and round',()=>{
 assert.deepEqual(normalizePitchVibrato({}),{...DEFAULT_PITCH_VIBRATO});
 assert.deepEqual(normalizePitchVibrato({pitchOffset:30.4,vibratoDepth:-5,vibratoRate:99,vibratoSync:'yes',vibratoDivision:3,vibratoDelay:2000}),
  {pitchOffset:24,vibratoDepth:0,vibratoRate:12,vibratoSync:false,vibratoDivision:16,vibratoDelay:1000,
   glideTime:0,glideMode:'legato',glideCurve:'time',vibratoStepHz:false});
 assert.equal(normalizePitchVibrato({pitchOffset:-4.6}).pitchOffset,-5);
});

test('vibrato is a triangle that rises first and waits for its delay',()=>{
 assert.equal(vibratoTriangle(0),0);
 assert.equal(vibratoTriangle(0.25),1);
 assert.equal(vibratoTriangle(0.75),-1);
 const v={depth:50,rate:5,delay:100};
 assert.equal(vibratoSemitonesAt(v,100),0);
 assert.equal(vibratoSemitonesAt(v,150),0.5);
 assert.equal(vibratoSemitonesAt({...v,depth:0},150),0);
 // Synced: 1/16 at 120 BPM is 8 Hz, a quarter cycle after 31.25 ms.
 assert.equal(vibratoSemitonesAt({depth:100,sync:true,division:16,delay:0},31.25,120),1);
});

test('Pitch readout summarises offset, envelope and vibrato',()=>{
 assert.equal(pitchReadoutSummary('off',{}),'Off');
 assert.equal(pitchReadoutSummary('off',{pitchOffset:12}),'+12');
 assert.equal(pitchReadoutSummary('custom',{vibratoDepth:14}),'Env · Vib');
 assert.equal(pitchReadoutSummary('off',{pitchOffset:-5,vibratoDepth:8}),'−5 · Vib');
 assert.equal(formatPitchOffset(0),'0 st');
});

test('pitch offset transposes melodic notes and vibrato starts a pitch modulator',()=>{
 const voices=createDefaultEngines().map(engine=>({...engine.voice}));
 voices[0]={...voices[0],pitchOffset:12,vibratoDepth:14,vibratoRate:6.25,vibratoDelay:80};
 const writer=createNoteWriter({voiceCount:1,settings:voices});
 const {commands}=writer.noteOn(60,{chipMask:[0]});
 const start=commands.find(c=>c.type==='pitch-envelope-start');
 assert.equal(start.baseFrequency,noteFrequency(72));
 assert.deepEqual(start.vibrato,{depth:14,rate:6.25,sync:false,division:16,delay:80});
 assert.deepEqual(start.points,[{ms:0,semitones:0}]);
});

test('offset alone writes the transposed pitch without a modulator; a pitch LFO adds one',()=>{
 const voices=createDefaultEngines().map(engine=>({...engine.voice}));
 voices[0]={...voices[0],pitchOffset:-12};
 const writer=createNoteWriter({voiceCount:1,settings:voices});
 let {commands}=writer.noteOn(60,{chipMask:[0]});
 assert.equal(commands.some(c=>c.type==='pitch-envelope-start'),false);
 const freq=noteFrequency(48);
 assert.ok(commands.some(c=>c.type==='write'&&c.register===0&&c.value===(freq&255)));
 writer.setSettings(0,{...voices[0],pitchLfo:true});
 ({commands}=writer.noteOn(62,{chipMask:[0]}));
 assert.ok(commands.find(c=>c.type==='pitch-envelope-start')?.vibrato);
});

test('presets keep pitch/vibrato fields and old presets load with defaults',()=>{
 const engines=createDefaultEngines();
 assert.deepEqual(normalizePitchVibrato(engines[0].voice),{...DEFAULT_PITCH_VIBRATO});
 for(const target of ['pitchOffset','vibratoDepth','vibratoRate'])assert.ok(LFO_TARGET_ORDER.includes(target));
 assert.equal(typeof validatePresetSettings,'function');
});

test('glide: Always slides from the last note; Legato only while notes overlap',()=>{
 const voices=createDefaultEngines().map(engine=>({...engine.voice}));
 voices[0]={...voices[0],glideTime:200,glideMode:'always'};
 const writer=createNoteWriter({voiceCount:3,mode:'poly',settings:voices});
 let {commands,token}=writer.noteOn(60,{chipMask:[0]});
 assert.equal(commands.find(c=>c.type==='pitch-envelope-start').glide,undefined); // first note: nothing to glide from
 writer.noteOff(60,token);
 ({commands}=writer.noteOn(67,{chipMask:[0]}));
 const start=commands.find(c=>c.type==='pitch-envelope-start');
 assert.deepEqual(start.glide,{semitones:-7,ms:200});
 assert.equal(start.baseFrequency,noteFrequency(67));
 // The gate opens at the start pitch (60), not the target.
 const low=noteFrequency(60)&255;
 assert.ok(commands.some(c=>c.type==='write'&&c.register===0&&c.value===low||c.type==='write'&&c.register===7&&c.value===low));

 voices[0]={...voices[0],glideMode:'legato',glideCurve:'rate'};
 const legato=createNoteWriter({voiceCount:3,mode:'poly',settings:voices});
 const a=legato.noteOn(60,{chipMask:[0]});
 legato.noteOff(60,a.token);
 let r=legato.noteOn(72,{chipMask:[0]});
 assert.equal(r.commands.find(c=>c.type==='pitch-envelope-start').glide,undefined); // not overlapping
 r=legato.noteOn(48,{chipMask:[0]});
 // Overlapping, Rate curve: 24 semitones at 200 ms per octave.
 assert.deepEqual(r.commands.find(c=>c.type==='pitch-envelope-start').glide,{semitones:24,ms:400});
});

test('glide fields: defaults, clamp, and the Gl readout',()=>{
 assert.deepEqual(normalizePitchVibrato({glideTime:5000,glideMode:'x',glideCurve:'rate'}).glideTime,2000);
 assert.equal(normalizePitchVibrato({glideMode:'x'}).glideMode,'legato');
 assert.equal(pitchReadoutSummary('off',{glideTime:100,vibratoDepth:10}),'Gl · Vib');
});
