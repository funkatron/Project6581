import assert from 'node:assert/strict';
import test from 'node:test';
import {setImmediate} from 'node:timers';
import {
  CACHE_DIRECTORY, CHUNK_BYTES, EXPORTS_FOLDER, FALLBACK_NAME, SAVE_RESULT,
  clearExports, installIpadSaving, safeFileName, saveThroughShareSheet,
} from '../src/platform/ipad-save.js';

/** A document that records its listeners and can deliver a click to the capturing ones. */
function fakeDocument() {
  const listeners = [];
  return {
    listeners,
    addEventListener(type, handler, capture) { listeners.push({type, handler, capture}); },
    click(link) {
      const event = {target: {closest: selector => (selector === 'a[download]' ? link : null)}, prevented: false,
        preventDefault() { this.prevented = true; }};
      for (const {type, handler} of listeners) if (type === 'click') handler(event);
      return event;
    },
  };
}

/** Filesystem and Share plugins that keep what they were given, decoded back to bytes. */
function fakePlugins({share = async () => ({}), rmdir = async () => {}} = {}) {
  const files = new Map(), calls = [];
  const decode = data => Buffer.from(data, 'base64');
  const Filesystem = {
    async writeFile(options) { calls.push(['writeFile', options]); files.set(options.path, decode(options.data)); },
    async appendFile(options) { calls.push(['appendFile', options]); files.set(options.path, Buffer.concat([files.get(options.path), decode(options.data)])); },
    async getUri({path, directory}) { return {uri: 'file:///' + directory + '/' + path}; },
    async rmdir(options) { calls.push(['rmdir', options]); return rmdir(options); },
  };
  const Share = {async share(options) { calls.push(['share', options]); return share(options); }};
  return {files, calls, capacitor: {isNativePlatform: () => true, Plugins: {Filesystem, Share}}};
}

const fetchBlob = blob => async () => ({blob: async () => blob});
/** Lets every promise that is already resolved run its handlers. */
const settled = () => new Promise(resolve => setImmediate(resolve));
/** Waits for a condition, not for time: a save started by a click finishes on its own schedule. */
async function until(condition) {
  for (let turn = 0; turn < 100000; turn += 1) {
    if (condition()) return settled();
    await settled();
  }
  throw new Error('The condition never became true');
}
const called = (plugins, method) => () => plugins.calls.some(([name]) => name === method);

function patternedBytes(length) {
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) bytes[index] = (index * 31 + 7) % 256;
  return bytes;
}

test('nothing is installed outside the iPad app', () => {
  for (const capacitor of [undefined, {}, {isNativePlatform: () => false}]) {
    const doc = fakeDocument();
    assert.equal(installIpadSaving({doc, capacitor}), false);
    assert.equal(doc.listeners.length, 0);
  }
});

test('installing adds one capturing click listener and empties the exports folder', async () => {
  const doc = fakeDocument(), plugins = fakePlugins();
  assert.equal(installIpadSaving({doc, capacitor: plugins.capacitor}), true);
  assert.deepEqual(doc.listeners.map(({type, capture}) => [type, capture]), [['click', true]]);
  await until(called(plugins, 'rmdir'));
  assert.deepEqual(plugins.calls, [['rmdir', {path: EXPORTS_FOLDER, directory: CACHE_DIRECTORY, recursive: true}]]);
});

test('a blob: download link is intercepted and its bytes reach the share sheet under its name', async () => {
  const doc = fakeDocument(), plugins = fakePlugins();
  const bytes = patternedBytes(1000);
  installIpadSaving({doc, capacitor: plugins.capacitor, fetchFile: fetchBlob(new Blob([bytes]))});
  const event = doc.click({href: 'blob:capacitor://localhost/1234', download: 'bank.json'});
  assert.equal(event.prevented, true);
  await until(called(plugins, 'share'));
  assert.deepEqual(new Uint8Array(plugins.files.get(EXPORTS_FOLDER + '/bank.json')), bytes);
  const shared = plugins.calls.find(([name]) => name === 'share')[1];
  assert.deepEqual(shared, {files: ['file:///' + CACHE_DIRECTORY + '/' + EXPORTS_FOLDER + '/bank.json']});
});

test('a data: download link is intercepted too', async () => {
  const doc = fakeDocument(), plugins = fakePlugins();
  installIpadSaving({doc, capacitor: plugins.capacitor, fetchFile: fetchBlob(new Blob(['abc']))});
  assert.equal(doc.click({href: 'data:text/plain;base64,YWJj', download: 'note.txt'}).prevented, true);
  await until(called(plugins, 'share'));
  assert.equal(plugins.files.get(EXPORTS_FOLDER + '/note.txt').toString(), 'abc');
});

test('an https: download link, and a click that is not on a download link, are left alone', async () => {
  const doc = fakeDocument(), plugins = fakePlugins();
  let fetched = 0;
  installIpadSaving({doc, capacitor: plugins.capacitor, fetchFile: async () => { fetched += 1; }});
  assert.equal(doc.click({href: 'https://example.com/file.zip', download: 'file.zip'}).prevented, false);
  assert.equal(doc.click(null).prevented, false);
  await settled();
  assert.equal(fetched, 0);
  assert.equal(plugins.calls.some(([name]) => name === 'share'), false);
});

test('a file larger than one piece is written in pieces that join to the original bytes', async () => {
  const plugins = fakePlugins();
  const bytes = patternedBytes(CHUNK_BYTES * 2 + 5);
  const result = await saveThroughShareSheet({name: 'take.wav', url: 'blob:x', capacitor: plugins.capacitor, fetchFile: fetchBlob(new Blob([bytes]))});
  assert.equal(result, SAVE_RESULT.shared);
  const writes = plugins.calls.filter(([name]) => name === 'writeFile' || name === 'appendFile');
  assert.deepEqual(writes.map(([name]) => name), ['writeFile', 'appendFile', 'appendFile']);
  for (const [, options] of writes) {
    assert.equal(options.directory, CACHE_DIRECTORY);
    assert.equal('encoding' in options, false);
  }
  assert.equal(Buffer.compare(plugins.files.get(EXPORTS_FOLDER + '/take.wav'), Buffer.from(bytes)), 0);
});

test('an empty file is still written and shared', async () => {
  const plugins = fakePlugins();
  await saveThroughShareSheet({name: 'empty.json', url: 'blob:x', capacitor: plugins.capacitor, fetchFile: fetchBlob(new Blob([]))});
  assert.equal(plugins.files.get(EXPORTS_FOLDER + '/empty.json').length, 0);
  assert.equal(plugins.calls.filter(([name]) => name === 'share').length, 1);
});

test('a cancelled share is not an error', async () => {
  const plugins = fakePlugins({share: async () => { throw new Error('Share canceled'); }});
  const result = await saveThroughShareSheet({name: 'a.json', url: 'blob:x', capacitor: plugins.capacitor, fetchFile: fetchBlob(new Blob(['{}']))});
  assert.equal(result, SAVE_RESULT.canceled);
});

test('a cancelled share from a click tells the person nothing; a failed save tells them once', async () => {
  const messages = [];
  const cancelled = fakePlugins({share: async () => { throw new Error('Share canceled'); }});
  const docA = fakeDocument();
  installIpadSaving({doc: docA, capacitor: cancelled.capacitor, fetchFile: fetchBlob(new Blob(['{}'])), notify: message => messages.push(message)});
  docA.click({href: 'blob:x', download: 'a.json'});
  await until(called(cancelled, 'share'));
  assert.equal(messages.length, 0);

  const failing = fakePlugins({share: async () => { throw new Error('disk full'); }});
  const docB = fakeDocument();
  installIpadSaving({doc: docB, capacitor: failing.capacitor, fetchFile: fetchBlob(new Blob(['{}'])), notify: message => messages.push(message)});
  docB.click({href: 'blob:x', download: 'a.json'});
  await until(() => messages.length > 0);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /disk full/);
});

test('a save fails with a reason when the app has no file or share plugin', async () => {
  await assert.rejects(
    saveThroughShareSheet({name: 'a.json', url: 'blob:x', capacitor: {isNativePlatform: () => true, Plugins: {}}, fetchFile: fetchBlob(new Blob(['{}']))}),
    Error);
});

test('the address is fetched before anything else waits, so a caller may revoke it right after the click', () => {
  const plugins = fakePlugins();
  let fetched = 0;
  const pending = saveThroughShareSheet({name: 'a.json', url: 'blob:x', capacitor: plugins.capacitor,
    fetchFile: async () => { fetched += 1; return {blob: async () => new Blob(['{}'])}; }});
  assert.equal(fetched, 1);
  return pending;
});

test('clearing exports ignores a missing folder and passes on other failures', async () => {
  const missing = fakePlugins({rmdir: async () => { throw new Error('Folder does not exist'); }});
  await clearExports(missing.capacitor);
  const broken = fakePlugins({rmdir: async () => { throw new Error('permission denied'); }});
  await assert.rejects(clearExports(broken.capacitor), /permission denied/);
});

test('a download name becomes one safe file name', () => {
  assert.equal(safeFileName('project6581-2026-12-24T18-00-00-000Z.wav'), 'project6581-2026-12-24T18-00-00-000Z.wav');
  assert.equal(safeFileName('../../etc/passwd'), '-..-etc-passwd');
  assert.equal(safeFileName('a/b\\c:d.json'), 'a-b-c-d.json');
  assert.equal(safeFileName(''), FALLBACK_NAME);
  assert.equal(safeFileName(undefined), FALLBACK_NAME);
});
