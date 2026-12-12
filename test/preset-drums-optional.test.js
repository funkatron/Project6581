import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FACTORY_PRESETS, PRESET_STORAGE_KEY, defaultPresetSettings, exportPreset, exportPresetBank,
  importPresetFile, presetComparableSettings, presetLoadRequiresSilence, readUserPresets,
  stripPresetDrums, validatePresetSettings, writeUserPresets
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

function withoutFlag(settings) {
  const {includesDrums: _includesDrums, ...rest} = settings;
  return rest;
}

function hasDrumKeys(settings) {
  return DRUM_KEYS.performance.some(key => key in settings.performance)
    || DRUM_KEYS.sound.some(key => key in settings.sound);
}

function noDrumsSettings() {
  return {...defaultPresetSettings(), includesDrums: false};
}

test('settings without the flag count as with drums', () => {
  const settings = validatePresetSettings(withoutFlag(defaultPresetSettings()));
  assert.equal(settings.includesDrums, true);
});

test('a no-drums preset keeps the full shape in memory', () => {
  const settings = validatePresetSettings(stripPresetDrums(noDrumsSettings()));
  assert.equal(settings.includesDrums, false);
  assert.equal(hasDrumKeys(settings), true);
  assert.equal(settings.sound.engines.length, 6);
});

test('stripPresetDrums leaves with-drums settings as they are', () => {
  const settings = defaultPresetSettings();
  assert.equal(stripPresetDrums(settings), settings);
});

test('an old stored bank (no flag) reads back with drums intact', () => {
  const storage = memoryStorage();
  const settings = withoutFlag(defaultPresetSettings());
  settings.performance.drumSequence.grid[0][3] = !settings.performance.drumSequence.grid[0][3];
  settings.performance.drumSequence.localBpm = 97;
  storage.setItem(PRESET_STORAGE_KEY, JSON.stringify({version: 6, presets: [{id: 'old', name: 'Old', settings}]}));
  const [preset] = readUserPresets(storage);
  assert.equal(preset.settings.includesDrums, true);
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
  assert.equal(stored[0].settings.includesDrums, false);
  assert.equal(stored[0].settings.sound.engines.length, 6, 'SID 4-6 stay for their pan');
  assert.equal(hasDrumKeys(stored[1].settings), true);
  const [noDrums, withDrums] = readUserPresets(storage);
  assert.equal(noDrums.settings.includesDrums, false);
  assert.equal(withDrums.settings.includesDrums, true);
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
  assert.deepEqual(imported.map(p => p.settings.includesDrums), [false, true]);
});

test('every factory preset is without drums', () => {
  assert.ok(FACTORY_PRESETS.length > 0);
  for (const preset of FACTORY_PRESETS) assert.equal(preset.settings.includesDrums, false, preset.id);
});

test('a SID 5 model change needs silence only when the next preset has drums', () => {
  const previous = defaultPresetSettings();
  const next = defaultPresetSettings();
  next.sound.engines[4].model = previous.sound.engines[4].model === 6581 ? 8580 : 6581;
  assert.equal(presetLoadRequiresSilence(previous, next), true);
  assert.equal(presetLoadRequiresSilence(previous, {...next, includesDrums: false}), false);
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
