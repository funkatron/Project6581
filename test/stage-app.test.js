import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {STAGED_MARKER, SOURCE_FOLDERS, addChannelToBuildLine, checkOut, parseArguments, stageApp} from '../scripts/stage-app.mjs';

const STAMPED = '<footer><p id="buildInfo">Project6581 v1.2.3 · Built 2026-12-23T00:00:00.000Z (UTC)</p></footer>';

function temporaryRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p6581-stage-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  return root;
}

test('the footer build line names desktop and iPad builds and leaves the website alone', () => {
  assert.match(addChannelToBuildLine(STAMPED, 'desktop'), /\(UTC\) · Desktop<\/p>/);
  assert.match(addChannelToBuildLine(STAMPED, 'ipad'), /\(UTC\) · iPad<\/p>/);
  assert.equal(addChannelToBuildLine(STAMPED, 'web'), STAMPED);
});

test('naming the channel fails loudly when the build line is missing, repeated or the channel unknown', () => {
  assert.throws(() => addChannelToBuildLine('<p>no build line</p>', 'desktop'), /build line changed/);
  assert.throws(() => addChannelToBuildLine(STAMPED + STAMPED, 'desktop'), /build line changed/);
  assert.throws(() => addChannelToBuildLine(STAMPED, 'tv'), /--channel must be one of/);
});

test('a new, empty or previously staged folder inside the repository may be filled', t => {
  const root = temporaryRoot(t);
  assert.doesNotThrow(() => checkOut(root, path.join(root, 'apps', 'desktop', 'app-web')));
  const empty = path.join(root, 'empty');
  fs.mkdirSync(empty);
  assert.doesNotThrow(() => checkOut(root, empty));
  const staged = path.join(root, 'staged');
  fs.mkdirSync(staged);
  fs.writeFileSync(path.join(staged, STAGED_MARKER), '');
  fs.writeFileSync(path.join(staged, 'index.html'), '');
  assert.doesNotThrow(() => checkOut(root, staged));
});

test('a folder holding files this script did not stage is never replaced', t => {
  const root = temporaryRoot(t);
  const work = path.join(root, 'work');
  fs.mkdirSync(work);
  fs.writeFileSync(path.join(work, 'song.json'), '{}');
  assert.throws(() => checkOut(root, work), /did not stage/);
  assert.equal(fs.readFileSync(path.join(work, 'song.json'), 'utf8'), '{}');
});

test('the repository itself, folders outside it, files and the app source folders are refused', t => {
  const root = temporaryRoot(t);
  assert.throws(() => checkOut(root, root), /inside the repository/);
  assert.throws(() => checkOut(root, path.dirname(root)), /inside the repository/);
  assert.throws(() => checkOut(root, path.join(os.tmpdir(), 'elsewhere')), /inside the repository/);
  fs.writeFileSync(path.join(root, 'notes.txt'), '');
  assert.throws(() => checkOut(root, path.join(root, 'notes.txt')), /is a file/);
  for (const folder of SOURCE_FOLDERS) {
    assert.throws(() => checkOut(root, path.join(root, folder)), /must not overlap/);
    assert.throws(() => checkOut(root, path.join(root, folder, 'out')), /must not overlap/);
  }
});

test('staging stops before touching the folder when the channel is wrong or the SID engine is not built', t => {
  const root = temporaryRoot(t);
  assert.throws(() => stageApp({root, out: 'out', channel: 'tv'}), /--channel must be one of/);
  assert.throws(() => stageApp({root, channel: 'desktop'}), /--out is required/);
  assert.throws(() => stageApp({root, out: 'out', channel: 'desktop'}), /dist\/residfp\.wasm is missing/);
  assert.equal(fs.existsSync(path.join(root, 'out')), false);
});

test('command-line options are --out and --channel, each with a value', () => {
  assert.deepEqual(parseArguments(['--out', 'a', '--channel', 'desktop']), {out: 'a', channel: 'desktop'});
  assert.throws(() => parseArguments(['--out']), /Usage/);
  assert.throws(() => parseArguments(['--folder', 'a']), /Usage/);
});
