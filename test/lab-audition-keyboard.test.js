import test from 'node:test';
import assert from 'node:assert/strict';
import {auditionNoteForKey,AUDITION_KEY_LAYOUT} from '../src/lab-audition-keyboard.js';

test('computer keys map to notes from the audition octave', () => {
  assert.equal(auditionNoteForKey('a', 3), 48);
  assert.equal(auditionNoteForKey('A', 3), 48);
  assert.equal(auditionNoteForKey('w', 4), 61);
  assert.equal(auditionNoteForKey(';', 3), 48 + AUDITION_KEY_LAYOUT.length - 1);
});

test('non-note keys are ignored', () => {
  assert.equal(auditionNoteForKey('z', 3), null);
  assert.equal(auditionNoteForKey('Enter', 3), null);
  assert.equal(auditionNoteForKey('', 3), null);
});

import {excerptPitchNote} from '../src/features/sid-instrument-lab/discover-instruments.js';

test('excerpt pitch is the note frequency at gate-on', () => {
  // Voice 1, A4 (440 Hz) on a PAL clock: 440 * 2^24 / 985248 = 7493 (0x1D45).
  const excerpt = {
    instrument: { voice: 1 },
    completion: { clockHz: 985248 },
    events: [
      { cycle: 0, register: 0, value: 0x45 },
      { cycle: 4, register: 1, value: 0x1d },
      { cycle: 8, register: 4, value: 0x41 },
      { cycle: 5000, register: 1, value: 0x30 },
    ],
  };
  assert.ok(Math.abs(excerptPitchNote(excerpt) - 69) < 0.05);
});

import {decodePcmWav} from '../src/lab-audition-keyboard.js';
import {encodeWav} from '../src/wav-encoder.js';

test('decodePcmWav returns the rendered samples exactly, at their own rate', () => {
  const source = Int16Array.from([0, 1, -1, 32767, -32768, 1234, -4321]);
  const wav = new Uint8Array(encodeWav([source], 48000));
  const {pcm, sampleRate} = decodePcmWav(wav);
  assert.equal(sampleRate, 48000);
  assert.deepEqual(Array.from(pcm), Array.from(source, v => v / 32768));
});

test('decodePcmWav rejects non-WAV data', () => {
  assert.throws(() => decodePcmWav(new Uint8Array(32)), /Not a WAV/);
});
