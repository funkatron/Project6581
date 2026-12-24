import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const {readState, writeState, fitBounds, MIN_WINDOW, DEFAULT_WINDOW} = createRequire(import.meta.url)('../apps/desktop/desktop-state.cjs');
const DEFAULTS = {lastSaveDir: path.join(os.tmpdir(), 'Downloads')};
const SCREEN = {x: 0, y: 0, width: 1920, height: 1080};

function temporaryFile(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'p6581-state-'));
  t.after(() => fs.rmSync(folder, {recursive: true, force: true}));
  return path.join(folder, 'nested', 'desktop-state.json');
}

test('a missing or damaged state file gives the defaults', t => {
  const file = temporaryFile(t);
  const defaults = {windowBounds: {...DEFAULT_WINDOW}, maximized: false, lastSaveDir: DEFAULTS.lastSaveDir};
  assert.deepEqual(readState(file, DEFAULTS), defaults);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  for (const damaged of ['', '{not json', 'null', '"text"', '[]']) {
    fs.writeFileSync(file, damaged);
    assert.deepEqual(readState(file, DEFAULTS), defaults);
  }
});

test('what was written is read back', t => {
  const file = temporaryFile(t);
  const state = {windowBounds: {x: 40, y: 60, width: 1100, height: 825}, maximized: true, lastSaveDir: path.join(os.tmpdir(), 'Recordings')};
  writeState(file, state);
  assert.deepEqual(readState(file, DEFAULTS), state);
});

test('each malformed field falls back on its own', t => {
  const file = temporaryFile(t);
  const tooSmall = {x: 0, y: 0, width: MIN_WINDOW.width - 1, height: MIN_WINDOW.height};
  writeState(file, {windowBounds: tooSmall, maximized: 'yes', lastSaveDir: 'relative/folder'});
  assert.deepEqual(readState(file, DEFAULTS), {windowBounds: {...DEFAULT_WINDOW}, maximized: false, lastSaveDir: DEFAULTS.lastSaveDir});
  writeState(file, {windowBounds: {width: 900.4, height: 700.6, x: 'left'}, maximized: true});
  assert.deepEqual(readState(file, DEFAULTS), {windowBounds: {width: 900, height: 701}, maximized: true, lastSaveDir: DEFAULTS.lastSaveDir});
});

test('a window keeps its place on a screen it still overlaps', () => {
  const bounds = {x: 2000, y: 100, width: 1000, height: 750};
  const second = {x: 1920, y: 0, width: 1920, height: 1080};
  assert.deepEqual(fitBounds(bounds, [SCREEN, SCREEN, second]), bounds);
});

test('a window whose screen is gone opens on the primary screen, unplaced', () => {
  assert.deepEqual(fitBounds({x: 5000, y: 100, width: 1000, height: 750}, [SCREEN, SCREEN]), {width: 1000, height: 750});
});

test('a window larger than its screen is shrunk to fit', () => {
  const laptop = {x: 0, y: 0, width: 1280, height: 720};
  assert.deepEqual(fitBounds({...DEFAULT_WINDOW}, [laptop, laptop]), {width: 1280, height: 720});
  assert.deepEqual(fitBounds({...DEFAULT_WINDOW}, []), {...DEFAULT_WINDOW});
});
