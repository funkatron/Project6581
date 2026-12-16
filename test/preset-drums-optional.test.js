import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FACTORY_PRESETS, PRESET_STORAGE_KEY, PRESET_VERSION, defaultPresetSettings, exportPreset, exportPresetBank,
  importPresetFile, presetComparableSettings, presetLoadRequiresSilence, readUserPresets,
  presetHasPart, presetPartsFor, stripPresetParts, validatePresetSettings, withPresetParts, writeUserPresets, PRESET_PARTS
} from '../src/preset-library.js';

const DRUM_KEYS = {performance: ['drumSequence', 'drumKit'], sound: ['drumBuses', 'drumLfos']};

function memoryStorage() {
  const items = new Map();
  return {
    getItem: key => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: key => items.delete(key)
  };
}

const hasDrums = settings => presetHasPart(settings, 'kit') && presetHasPart(settings, 'pattern');
const noDrums = settings => withPresetParts(settings, presetPartsFor({includeDrums: false}));
// Settings as stored before v8: no parts list.
function withoutFlag(settings) {
  const {parts: _parts, ...rest} = settings;
  return rest;
}

function hasDrumKeys(settings) {
  return DRUM_KEYS.performance.some(key => key in settings.performance)
    || DRUM_KEYS.sound.some(key => key in settings.sound);
}

function noDrumsSettings() {
  return noDrums(defaultPresetSettings());
}

test('settings without the flag count as with drums', () => {
  const settings = validatePresetSettings(withoutFlag(defaultPresetSettings()));
  assert.equal(hasDrums(settings), true);
});

test('a no-drums preset keeps the full shape in memory', () => {
  const settings = validatePresetSettings(stripPresetParts(noDrumsSettings()));
  assert.equal(hasDrums(settings), false);
  assert.equal(hasDrumKeys(settings), true);
  assert.equal(settings.sound.engines.length, 6);
});

test('stripPresetParts leaves with-drums settings as they are', () => {
  const settings = defaultPresetSettings();
  assert.equal(stripPresetParts(settings), settings);
});

test('an old stored bank (no flag) reads back with drums intact', () => {
  const storage = memoryStorage();
  const settings = withoutFlag(defaultPresetSettings());
  settings.performance.drumSequence.grid[0][3] = !settings.performance.drumSequence.grid[0][3];
  settings.performance.drumSequence.localBpm = 97;
  storage.setItem(PRESET_STORAGE_KEY, JSON.stringify({version: PRESET_VERSION, presets: [{id: 'old', name: 'Old', settings}]}));
  const [preset] = readUserPresets(storage);
  assert.equal(hasDrums(preset.settings), true);
  assert.equal(preset.settings.performance.drumSequence.grid[0][3], !defaultPresetSettings().performance.drumSequence.grid[0][3]);
  assert.equal(preset.settings.performance.drumSequence.localBpm, 97);
});

test('a no-drums preset is stored without drum keys and reads back as no-drums', () => {
  const storage = memoryStorage();
  writeUserPresets(storage, [
    {id: 'a', name: 'No drums', settings: noDrumsSettings()},
    {id: 'b', name: 'With drums', settings: defaultPresetSettings()}
  ]);
  const stored = JSON.parse(storage.getItem(PRESET_STORAGE_KEY)).presets;
  assert.equal(hasDrumKeys(stored[0].settings), false);
  assert.equal(hasDrums(stored[0].settings), false);
  assert.equal(stored[0].settings.sound.engines.length, 6, 'SID 4-6 stay for their pan');
  assert.equal(hasDrumKeys(stored[1].settings), true);
  const [noDrums, withDrums] = readUserPresets(storage);
  assert.equal(hasDrums(noDrums.settings), false);
  assert.equal(hasDrums(withDrums.settings), true);
});

test('export drops drum keys for a no-drums preset and import reads the flag back', () => {
  const single = JSON.parse(exportPreset({name: 'No drums', settings: noDrumsSettings()}));
  assert.equal(hasDrumKeys(single.preset.settings), false);
  const bank = JSON.parse(exportPresetBank([
    {name: 'No drums', settings: noDrumsSettings()},
    {name: 'With drums', settings: defaultPresetSettings()}
  ]));
  assert.equal(hasDrumKeys(bank.presets[0].settings), false);
  assert.equal(hasDrumKeys(bank.presets[1].settings), true);
  const imported = importPresetFile(JSON.stringify(bank));
  assert.deepEqual(imported.map(p => hasDrums(p.settings)), [false, true]);
});

test('every factory preset is without drums', () => {
  assert.ok(FACTORY_PRESETS.length > 0);
  for (const preset of FACTORY_PRESETS) assert.equal(hasDrums(preset.settings), false, preset.id);
});

test('a SID 5 model change needs silence only when the next preset has drums', () => {
  const previous = defaultPresetSettings();
  const next = defaultPresetSettings();
  next.sound.engines[4].model = previous.sound.engines[4].model === 6581 ? 8580 : 6581;
  assert.equal(presetLoadRequiresSilence(previous, next), true);
  assert.equal(presetLoadRequiresSilence(previous, noDrums(next)), false);
});

test('a SID 1 model change still needs silence without drums', () => {
  const previous = defaultPresetSettings();
  const next = noDrumsSettings();
  next.sound.engines[0].model = previous.sound.engines[0].model === 6581 ? 8580 : 6581;
  assert.equal(presetLoadRequiresSilence(previous, next), true);
});

test('comparable settings of a no-drums preset ignore drum edits but not SID 4-6 pan', () => {
  const base = noDrumsSettings();
  const drumEdit = structuredClone(base);
  drumEdit.performance.drumSequence.grid[0][5] = !drumEdit.performance.drumSequence.grid[0][5];
  drumEdit.performance.drumKit.lanes.kick.level = 25;
  drumEdit.sound.engines[3].outputBoostDb = 9;
  drumEdit.sound.engines[5].filter.cutoff = 123;
  assert.deepEqual(presetComparableSettings(drumEdit), presetComparableSettings(base));
  const panEdit = structuredClone(base);
  panEdit.sound.engines[4].pan = base.sound.engines[4].pan === 0.5 ? -0.5 : 0.5;
  assert.notDeepEqual(presetComparableSettings(panEdit), presetComparableSettings(base));
});

test('comparable settings of a with-drums preset include drum edits', () => {
  const base = defaultPresetSettings();
  const drumEdit = structuredClone(base);
  drumEdit.performance.drumSequence.grid[0][5] = !drumEdit.performance.drumSequence.grid[0][5];
  assert.notDeepEqual(presetComparableSettings(drumEdit), presetComparableSettings(base));
});

test('effects: a preset with drums holds the Drums chain, one without leaves it out', () => {
  const withDrums = validatePresetSettings(defaultPresetSettings());
  assert.deepEqual(Object.keys(withDrums.sound.fx).sort(), ['drums', 'master', 'synth']);
  const none = validatePresetSettings(stripPresetParts(noDrums(withDrums)));
  assert.deepEqual(Object.keys(none.sound.fx).sort(), ['master', 'synth']);
  assert.equal('drums' in stripPresetParts(noDrums(withDrums)).sound.fx, false);
  assert.deepEqual(validatePresetSettings(JSON.parse(JSON.stringify(withDrums))), withDrums, 'a v7 preset reads back the same');
});

test('effects: a v6 block (one chain with an Input switch) becomes chains on load', () => {
  const old = (input, includesDrums = true) => {
    const settings = defaultPresetSettings();
    delete settings.parts;
    settings.includesDrums = includesDrums;
    settings.sound.fx = {input, delay: {enabled: true, sync: false, division: 0.75, timeMs: 300, feedback: 0.3, mix: 0.4},
      compressor: {enabled: true, threshold: -20, ratio: 4, makeup: 2}};
    return validatePresetSettings(settings).sound.fx;
  };
  const both = old({keys: true, drums: true});
  assert.equal(both.synth.delay.enabled, true);
  assert.equal(both.drums.delay.enabled, true);
  assert.equal(both.synth.compressor.enabled, false);
  assert.equal(both.master.compressor.enabled, true, 'the compressor moves to the master stage');
  assert.equal(both.master.compressor.threshold, -20);
  const keys = old({keys: true, drums: false});
  assert.equal(keys.synth.compressor.enabled, true);
  assert.equal(keys.drums.delay.enabled, false, 'drums that skipped the effects get a chain with every effect off');
  assert.equal(keys.master.compressor.enabled, false);
  const noDrums = old({keys: true, drums: true}, false);
  assert.equal('drums' in noDrums, false);
  assert.equal(noDrums.synth.delay.timeMs, 300);
});

test('a v6 bank moves to the current storage key on read', () => {
  const storage = memoryStorage();
  const settings = defaultPresetSettings();
  settings.sound.fx = {input: {keys: true, drums: false}, distortion: {...FACTORY_PRESETS[0].settings.sound.fx.synth.distortion, enabled: true}};
  storage.setItem('project6581.user-presets.v6', JSON.stringify({version: 6, presets: [{id: 'six', name: 'Six', settings}]}));
  const [preset] = readUserPresets(storage);
  assert.equal(preset.settings.sound.fx.synth.distortion.enabled, true);
  assert.equal(storage.getItem('project6581.user-presets.v6'), null);
  assert.equal(JSON.parse(storage.getItem(PRESET_STORAGE_KEY)).version, PRESET_VERSION);
  assert.equal(JSON.parse(exportPreset(preset)).version, PRESET_VERSION);
  assert.equal(importPresetFile(JSON.stringify({type: 'project6581-preset', version: 6, preset: {name: 'Six', settings}}))[0].settings.sound.fx.synth.distortion.enabled, true);
});

test('parts: a list in a fixed order; settings from before v8 map from the old flag', () => {
  const all = validatePresetSettings(defaultPresetSettings());
  assert.deepEqual(all.parts, [...PRESET_PARTS]);
  assert.deepEqual(validatePresetSettings({...withoutFlag(all), includesDrums: false}).parts, presetPartsFor({includeDrums: false}));
  assert.deepEqual(presetPartsFor({includeDrums: false}), PRESET_PARTS.filter(part => part !== 'kit' && part !== 'pattern'));
  assert.deepEqual(validatePresetSettings({...all, parts: ['tempo', 'sound']}).parts, ['sound', 'tempo'], 'kept in the standard order');
  assert.throws(() => validatePresetSettings({...all, parts: ['effects']}), RangeError, 'the synth sound is always held');
  assert.throws(() => validatePresetSettings({...all, parts: ['sound', 'reverb']}), RangeError);
  assert.throws(() => validatePresetSettings({...all, parts: ['sound', 'sound']}), RangeError);
  assert.throws(() => validatePresetSettings({...all, parts: 'sound'}), TypeError);
  assert.equal(presetHasPart({includesDrums: false}, 'kit'), false, 'a stored draft from before v8');
  assert.equal(presetHasPart({includesDrums: false}, 'phrase'), true);
  assert.equal(presetHasPart({}, 'pattern'), true);
});

test('parts: each one left out drops its own fields and nothing else, and reads back', () => {
  const all = validatePresetSettings(defaultPresetSettings());
  const owns = {
    effects: s => 'synth' in (s.sound.fx ?? {}) || 'master' in (s.sound.fx ?? {}),
    kit: s => 'drumKit' in s.performance || 'drumBuses' in s.sound || 'drumLfos' in s.sound || 'drums' in (s.sound.fx ?? {}),
    pattern: s => 'drumSequence' in s.performance,
    phrase: s => ['arp', 'game', 'scale', 'chord'].some(field => field in s.performance),
    tempo: s => 'masterBpm' in s.performance
  };
  for (const left of Object.keys(owns)) {
    const stored = stripPresetParts(withPresetParts(all, PRESET_PARTS.filter(part => part !== left)));
    for (const [part, present] of Object.entries(owns)) assert.equal(present(stored), part !== left, left + ' left out: ' + part);
    assert.ok('routing' in stored.performance && stored.sound.engines.length === 6, 'the synth sound stays whole');
    const back = validatePresetSettings(JSON.parse(JSON.stringify(stored)));
    assert.equal(presetHasPart(back, left), false);
    assert.deepEqual(stripPresetParts(back), stored, left + ' left out: stored form is stable');
  }
  const soundOnly = stripPresetParts(withPresetParts(all, ['sound']));
  assert.equal('fx' in soundOnly.sound, false);
  assert.deepEqual(Object.keys(soundOnly.performance), ['routing']);
  assert.equal(stripPresetParts(all), all, 'holding everything: returned as it is');
});

test('parts: the changed check compares only what the preset holds', () => {
  const all = validatePresetSettings(defaultPresetSettings());
  const same = (a, b) => JSON.stringify(presetComparableSettings(a)) === JSON.stringify(presetComparableSettings(b));
  const edit = {
    effects: s => { s.sound.fx.synth.delay.enabled = true; },
    kit: s => { s.sound.fx.drums.delay.enabled = true; },
    pattern: s => { s.performance.drumSequence.localBpm = 97; },
    phrase: s => { s.performance.arp.enabled = !s.performance.arp.enabled; },
    tempo: s => { s.performance.masterBpm = 97; }
  };
  for (const [part, change] of Object.entries(edit)) {
    const changed = structuredClone(all);
    change(changed);
    assert.equal(same(all, changed), false, part + ' held: an edit shows');
    const without = PRESET_PARTS.filter(name => name !== part);
    assert.equal(same(withPresetParts(all, without), withPresetParts(changed, without)), true, part + ' not held: an edit does not show');
  }
});

test('load: effects, phrase and tempo a preset does not hold come from the current settings', async () => {
  const {keepUnheldParts, presetPartsOf} = await import('../src/preset-library.js');
  const current = validatePresetSettings(defaultPresetSettings());
  current.performance.masterBpm = 97;
  current.performance.arp.pattern = 'down';
  current.performance.chord = {...current.performance.chord, enabled: !current.performance.chord.enabled};
  current.sound.fx.synth.delay.enabled = true;
  current.sound.fx.master.limiter.enabled = true;
  const incoming = validatePresetSettings(defaultPresetSettings());
  incoming.sound.instrument.detune = 33;
  const all = keepUnheldParts(incoming, current);
  assert.deepEqual(all, incoming, 'a preset holding everything is applied as it is');
  const sound = keepUnheldParts(withPresetParts(incoming, ['sound', 'kit', 'pattern']), current);
  assert.equal(sound.performance.masterBpm, 97);
  assert.equal(sound.performance.arp.pattern, 'down');
  assert.deepEqual(sound.performance.chord, current.performance.chord);
  assert.equal(sound.sound.fx.synth.delay.enabled, true);
  assert.equal(sound.sound.fx.master.limiter.enabled, true);
  assert.equal(sound.sound.instrument.detune, 33, 'the synth sound is the preset\'s');
  assert.deepEqual(sound.sound.fx.drums, incoming.sound.fx.drums, 'the kit part is not filled in here');
  assert.deepEqual(sound.performance.routing, incoming.performance.routing);
  const tempoOnly = keepUnheldParts(withPresetParts(incoming, PRESET_PARTS.filter(part => part !== 'tempo')), current);
  assert.equal(tempoOnly.performance.masterBpm, 97);
  assert.equal(tempoOnly.performance.arp.pattern, incoming.performance.arp.pattern);
  assert.equal(tempoOnly.sound.fx.synth.delay.enabled, false);
  sound.performance.arp.pattern = 'up';
  assert.equal(current.performance.arp.pattern, 'down', 'copies, not shared objects');
  assert.deepEqual(presetPartsOf({includesDrums: false}), presetPartsFor({includeDrums: false}));
  assert.deepEqual(presetPartsOf(incoming), [...PRESET_PARTS]);
});
