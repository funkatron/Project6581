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
