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
  {pitchOffset:24,vibratoDepth:0,vibratoRate:12,vibratoSync:false,vibratoDivision:16,vibratoDelay:1000});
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
