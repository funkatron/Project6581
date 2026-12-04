import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DRUM_LFO_SIDS, defaultPresetSettings, validateDrumLfo, validateDrumLfos, validatePresetSettings} from '../src/preset-library.js';
import {buildDrumGroove, parseDrumGrooveText, serializeDrumGroove, validateDrumGroove} from '../src/drum-groove.js';

const active = {enabled: true, sync: true, wave: 'triangle', rate: 2, syncDivision: 8, depth: 0.35, target: 'volume', phase: 0, seed: 2};

test('default preset has one validated, off drum LFO per drum SID', () => {
  const {sound} = defaultPresetSettings();
  assert.deepEqual(DRUM_LFO_SIDS, [4, 5, 6]);
  assert.equal(sound.drumLfos.length, 3);
  assert.deepEqual(sound.drumLfos.map(row => row.engines), ['4', '5', '6']);
  assert.ok(sound.drumLfos.every(row => row.enabled === false));
  assert.equal('drumLfo' in sound, false);
});

test('validateDrumLfo rejects invalid targets', () => {
  const row = {...defaultPresetSettings().sound.drumLfos[0], enabled: true, target: 'detune'};
  assert.throws(() => validateDrumLfo(row), RangeError);
});

test('validateDrumLfos needs exactly three rows', () => {
  assert.throws(() => validateDrumLfos([active]), RangeError);
  assert.throws(() => validateDrumLfos('x'), RangeError);
});

test('preset round-trip keeps each SID LFO separate', () => {
  const base = defaultPresetSettings();
  base.sound.drumLfos = validateDrumLfos([null, active, null]);
  const again = validatePresetSettings(JSON.parse(JSON.stringify(base)));
  assert.deepEqual(again.sound.drumLfos.map(row => row.enabled), [false, true, false]);
  assert.equal(again.sound.drumLfos[1].target, 'volume');
  assert.equal(again.sound.drumLfos[1].engines, '5');
});

test('old presets: the single drum LFO (which modulated all drum chips) loads on SID 4, 5 and 6', () => {
  const base = defaultPresetSettings();
  delete base.sound.drumLfos;
  base.sound.drumLfo = {...active, engines: '4'};
  const again = validatePresetSettings(base);
  assert.deepEqual(again.sound.drumLfos.map(row => [row.enabled, row.target, row.engines]), [[true, 'volume', '4'], [true, 'volume', '5'], [true, 'volume', '6']]);
  assert.equal('drumLfo' in again.sound, false);
});

test('old grooves migrate the same way; new grooves round-trip drumLfos', () => {
  const old = validateDrumGroove({format: '6581drum', version: 1, drumLfo: {...active, engines: '4'}});
  assert.deepEqual(old.drumLfos.map(row => row.engines), ['4', '5', '6']);
  assert.ok(old.drumLfos.every(row => row.enabled && row.target === 'volume'));
  assert.equal(validateDrumGroove({format: '6581drum', version: 1}).drumLfos, null);
  const saved = JSON.parse(serializeDrumGroove(buildDrumGroove({drumLfos: validateDrumLfos([active, null, null])})));
  assert.equal('drumLfo' in saved, false);
  assert.deepEqual(parseDrumGrooveText(JSON.stringify(saved)).drumLfos.map(row => row.enabled), [true, false, false]);
});

test('studio keeps three drum LFO rows and each drum chip uses its own', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const studio = readFileSync(new URL('../src/sid-studio.js', import.meta.url), 'utf8');
  assert.match(html, /id="drumLfoControls"/);
  assert.match(studio, /mountDrumLfoPanel/);
  assert.match(studio, /const drumLfoStates=validateDrumLfos\(null\);/);
  assert.match(studio, /drumLfos:drumLfoRowsForSave\(\)/);
});
