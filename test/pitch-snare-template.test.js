import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pitchEnvelopeTemplates,detectPitchTemplate} from '../src/pitch-envelope-editor.js';
import {PITCH_SHAPE_LABELS,pitchReadoutText} from '../src/ui2/pitch-sheet.js';
import {FACTORY_PRESETS} from '../src/preset-library.js';
import {defaultDrumKit,validateDrumKit} from '../src/drum-step-sequencer.js';
import {drumLaneTimbre} from '../src/drum-lane-trigger.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('the Shape menu offers Snare and recognises the snare template',()=>{
 assert.match(read('src/pitch-envelope-editor.js'),/<option value="laser">Laser rise<\/option><option value="snare">Snare<\/option><option value="custom">Custom<\/option>/);
 assert.equal(detectPitchTemplate(pitchEnvelopeTemplates().snare),'snare');
 assert.equal(PITCH_SHAPE_LABELS.snare,'Snare');
 assert.equal(pitchReadoutText('snare'),'Snare');
});

test('the factory Noise Snare envelope now shows as Snare, not Custom',()=>{
 const voice=FACTORY_PRESETS.find(preset=>preset.id==='noise-snare').settings.sound.engines[0].voice;
 assert.equal(detectPitchTemplate(voice.pitchEnvelope),'snare');
});

test('a pitch envelope set on a noise hat reaches its playback timbre',()=>{
 const kit=defaultDrumKit();
 const envelope=pitchEnvelopeTemplates().snare;
 kit.lanes.ch={...kit.lanes.ch,voice:{...kit.lanes.ch.voice,pitchEnvelope:envelope}};
 const lane=validateDrumKit(kit).lanes.ch;
 const factory=FACTORY_PRESETS.find(preset=>preset.id===lane.presetId).settings;
 const {voice}=drumLaneTimbre(factory,lane);
 assert.equal(voice.wave,'noise');
 assert.deepEqual(voice.pitchEnvelope,envelope);
});
