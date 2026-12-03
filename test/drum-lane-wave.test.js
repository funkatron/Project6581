import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultDrumKit,validateDrumKit,validateDrumLaneWave} from '../src/drum-step-sequencer.js';
import {DRUM_WAVE_BUTTONS,toggleDrumWavePart,drumBusShowsPulse} from '../src/drum-voice-ui-policy.js';
import {drumLaneTimbre} from '../src/drum-lane-trigger.js';
import {sidSafeWaveByte,WAVE_BITS} from '../src/sid-waveform.js';
import {FACTORY_PRESETS} from '../src/preset-library.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const factory=id=>FACTORY_PRESETS.find(preset=>preset.id===id).settings;

test('lane wave: any non-empty mix of the four waves, each once, order kept',()=>{
 assert.equal(validateDrumLaneWave('square'),'square');
 assert.equal(validateDrumLaneWave('noise+triangle'),'noise+triangle');
 assert.equal(validateDrumLaneWave(['triangle','sawtooth','square','noise']),'triangle+sawtooth+square+noise');
 for(const bad of ['','pulse','triangle+','noise+noise','sine',null])
  assert.throws(()=>validateDrumLaneWave(bad),RangeError,String(bad));
});

test('the kit keeps a lane wave override and drops a bad one with an error',()=>{
 const kit=defaultDrumKit();
 kit.lanes.sn={...kit.lanes.sn,voice:{...kit.lanes.sn.voice,wave:'square+noise'}};
 assert.equal(validateDrumKit(kit).lanes.sn.voice.wave,'square+noise');
 kit.lanes.sn.voice.wave='nope';
 assert.throws(()=>validateDrumKit(kit),RangeError);
});

test('a lane wave override reaches playback timbre; no override keeps the factory wave',()=>{
 const kit=validateDrumKit(defaultDrumKit());
 assert.equal(drumLaneTimbre(factory('noise-snare'),kit.lanes.sn).voice.wave,'noise');
 const lane={...kit.lanes.sn,voice:{...kit.lanes.sn.voice,wave:'square'}};
 assert.equal(drumLaneTimbre(factory('noise-snare'),validateDrumKit({...kit,lanes:{...kit.lanes,sn:lane}}).lanes.sn).voice.wave,'square');
});

test('preset round trip keeps the lane wave',()=>{
 const kit=defaultDrumKit();
 kit.lanes.kick={...kit.lanes.kick,voice:{...kit.lanes.kick.voice,wave:'triangle+square'}};
 const again=validateDrumKit(JSON.parse(JSON.stringify(validateDrumKit(kit))));
 assert.equal(again.lanes.kick.voice.wave,'triangle+square');
});

test('waveform buttons: Pulse is square; the mix is written tones first, never empty',()=>{
 assert.deepEqual(DRUM_WAVE_BUTTONS.map(([part])=>part),['triangle','sawtooth','square','noise']);
 assert.equal(DRUM_WAVE_BUTTONS.find(([part])=>part==='square')[1],'Pulse');
 assert.equal(toggleDrumWavePart('triangle+noise','square'),'triangle+square+noise');
 assert.equal(toggleDrumWavePart('triangle+noise','triangle'),'noise');
 assert.equal(toggleDrumWavePart('noise','noise'),null);
 assert.equal(drumBusShowsPulse(toggleDrumWavePart('noise','square')),true);
 // Adding a tone to a noise lane puts the tone first, so both play (a noise-first spec plays noise only).
 assert.equal(toggleDrumWavePart('noise','triangle'),'triangle+noise');
 assert.equal(sidSafeWaveByte(toggleDrumWavePart('noise','triangle')),WAVE_BITS.triangle|WAVE_BITS.noise);
 assert.equal(toggleDrumWavePart('noise+triangle','sawtooth'),'triangle+sawtooth+noise','an old noise-first mix is reordered on its first edit');
});

test('the drum editor writes voice.wave from the buttons and re-renders',()=>{
 const src=read('src/drum-slot-voice-ui.js');
 assert.match(src,/const next = toggleDrumWavePart\(current, part\);/);
 assert.match(src,/commitVoice\('wave', next\);\n        onKitStructureChange\?\.\(\);/);
 assert.match(src,/button\.setAttribute\('aria-pressed', String\(on\)\);/);
});
