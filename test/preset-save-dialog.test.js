import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PRESET_SAVE_DRUMS_KEY, includeDrumsDefault, rememberIncludeDrums} from '../src/preset-library-ui.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const library = readFileSync(new URL('../src/preset-library-ui.js', import.meta.url), 'utf8');

function memoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: key => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    items
  };
}
const throwingStorage = {
  getItem() { throw new Error('denied'); },
  setItem() { throw new Error('denied'); }
};

test('includeDrumsDefault: yes is on, no and missing are off', () => {
  assert.equal(includeDrumsDefault(memoryStorage({[PRESET_SAVE_DRUMS_KEY]: 'yes'})), true);
  assert.equal(includeDrumsDefault(memoryStorage({[PRESET_SAVE_DRUMS_KEY]: 'no'})), false);
  assert.equal(includeDrumsDefault(memoryStorage()), false);
});

test('includeDrumsDefault: unreadable or absent storage is off', () => {
  assert.equal(includeDrumsDefault(throwingStorage), false);
  assert.equal(includeDrumsDefault(null), false);
});

test('rememberIncludeDrums writes yes or no, and survives storage that throws', () => {
  const storage = memoryStorage();
  rememberIncludeDrums(storage, true);
  assert.equal(includeDrumsDefault(storage), true);
  rememberIncludeDrums(storage, false);
  assert.equal(storage.items.get(PRESET_SAVE_DRUMS_KEY), 'no');
  assert.doesNotThrow(() => rememberIncludeDrums(throwingStorage, true));
  assert.doesNotThrow(() => rememberIncludeDrums(null, true));
});

test('the Save preset dialog has its controls', () => {
  for (const id of ['presetSaveDialog', 'presetSaveForm', 'presetSaveTitle', 'presetSaveName', 'presetSaveDrums',
    'presetSaveError', 'presetSaveConfirm', 'presetSaveCancel']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(html, /<dialog id="presetSaveDialog" aria-labelledby="presetSaveTitle">/);
  assert.match(html, /<input id="presetSaveDrums" type="checkbox">/);
  assert.match(html, /<output id="presetSaveError" role="alert">/);
  assert.match(html, /<button id="presetSaveConfirm" type="submit">/);
});

test('Save as opens the dialog instead of a prompt', () => {
  assert.match(library, /\$\('presetSaveAs'\)\.addEventListener\('click',\(\)=>openSaveDialog\(\)\)/);
  assert.match(library, /saveDialog\.showModal\(\)/);
});
