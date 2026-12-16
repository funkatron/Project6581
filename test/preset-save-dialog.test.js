import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PRESET_SAVE_DRUMS_KEY, PRESET_SAVE_PARTS_KEY, PRESET_PART_MARKS, savePartsDefault, rememberSaveParts} from '../src/preset-library-ui.js';
import {PRESET_PARTS} from '../src/preset-library.js';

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

test('savePartsDefault: all parts the first time, then the parts last ticked', () => {
  assert.deepEqual(savePartsDefault(memoryStorage()), [...PRESET_PARTS]);
  const stored = memoryStorage({[PRESET_SAVE_PARTS_KEY]: JSON.stringify(['tempo', 'kit', 'nonsense'])});
  assert.deepEqual(savePartsDefault(stored), ['sound', 'kit', 'tempo']);
  assert.deepEqual(savePartsDefault(memoryStorage({[PRESET_SAVE_PARTS_KEY]: '[]'})), ['sound']);
});

test('savePartsDefault: the old drums switch carries over until parts are remembered', () => {
  const off = savePartsDefault(memoryStorage({[PRESET_SAVE_DRUMS_KEY]: 'no'}));
  assert.equal(off.includes('kit') || off.includes('pattern'), false);
  assert.equal(off.includes('effects'), true);
  assert.deepEqual(savePartsDefault(memoryStorage({[PRESET_SAVE_DRUMS_KEY]: 'yes'})), [...PRESET_PARTS]);
});

test('savePartsDefault: unreadable, damaged or absent storage gives all parts', () => {
  assert.deepEqual(savePartsDefault(throwingStorage), [...PRESET_PARTS]);
  assert.deepEqual(savePartsDefault(null), [...PRESET_PARTS]);
  assert.deepEqual(savePartsDefault(memoryStorage({[PRESET_SAVE_PARTS_KEY]: '{oops'})), [...PRESET_PARTS]);
});

test('rememberSaveParts stores the parts in order, and survives storage that throws', () => {
  const storage = memoryStorage();
  rememberSaveParts(storage, ['phrase', 'sound', 'effects']);
  assert.deepEqual(savePartsDefault(storage), ['sound', 'effects', 'phrase']);
  assert.doesNotThrow(() => rememberSaveParts(throwingStorage, ['sound']));
  assert.doesNotThrow(() => rememberSaveParts(null, ['sound']));
});

test('every optional part has a library mark and a box in the dialog', () => {
  for (const part of PRESET_PARTS.filter(part => part !== 'sound')) {
    assert.ok(PRESET_PART_MARKS[part], part);
    assert.match(html, new RegExp(`<input id="presetSave\\w+" type="checkbox" data-part="${part}">`), part);
  }
});

test('the Save preset dialog has its controls', () => {
  for (const id of ['presetSaveDialog', 'presetSaveForm', 'presetSaveTitle', 'presetSaveName', 'presetSaveParts', 'presetSaveAll', 'presetSaveSoundOnly',
    'presetSaveError', 'presetSaveConfirm', 'presetSaveCancel']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(html, /<dialog id="presetSaveDialog" aria-labelledby="presetSaveTitle">/);
  assert.match(html, /<output id="presetSaveError" role="alert">/);
  assert.match(html, /<button id="presetSaveConfirm" type="submit">/);
});

test('Save as opens the dialog instead of a prompt', () => {
  assert.match(library, /\$\('presetSaveAs'\)\.addEventListener\('click',\(\)=>openSaveDialog\(\)\)/);
  assert.match(library, /saveDialog\.showModal\(\)/);
});
