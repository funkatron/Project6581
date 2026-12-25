import assert from 'node:assert/strict';
import test from 'node:test';
import {setImmediate} from 'node:timers';
import {
  BACKUP_DELAY_MS, BACKUP_DIRECTORY, BACKUP_KEY_PREFIX, BACKUP_PATH, BACKUP_TEMP_PATH, RESTORE_RESULT,
  installIpadBackup,
} from '../src/platform/ipad-backup.js';

const PRESETS_KEY = BACKUP_KEY_PREFIX + 'user-presets.v9';
const KITS_KEY = BACKUP_KEY_PREFIX + 'user-drum-kits.v1';
const OTHER_KEY = 'someone-else.setting';

/**
 * A storage with its methods on a prototype, as the browser's Storage has. Each call makes a new
 * class, so one test's wrapped prototype never reaches another test. `twin` shares the prototype,
 * as sessionStorage does with localStorage.
 */
function fakeStorage(initial = {}) {
  class FakeStorage {
    #items = new Map();
    get length() { return this.#items.size; }
    key(index) { return [...this.#items.keys()][index] ?? null; }
    getItem(key) { return this.#items.get(String(key)) ?? null; }
    setItem(key, value) { this.#items.set(String(key), String(value)); }
    removeItem(key) { this.#items.delete(String(key)); }
    clear() { this.#items.clear(); }
  }
  const storage = new FakeStorage();
  for (const [key, value] of Object.entries(initial)) storage.setItem(key, value);
  return {storage, twin: new FakeStorage()};
}

const missing = path => new Error("'readFile' failed because file at '" + path + "' does not exist.");

/**
 * A Filesystem plugin holding files in a Map. `holdWrites` makes each writeFile wait until the
 * test calls release(); `failWrites` makes each writeFile reject.
 */
function fakeFiles({files = {}, readError = null, holdWrites = false, failWrites = false} = {}) {
  const held = [];
  const state = {files: new Map(Object.entries(files)), calls: [], failWrites, release() { held.splice(0).forEach(resolve => resolve()); }};
  const Filesystem = {
    async readFile(options) {
      state.calls.push(['readFile', options]);
      if (readError) throw readError;
      if (!state.files.has(options.path)) throw missing(options.path);
      return {data: state.files.get(options.path)};
    },
    async writeFile(options) {
      state.calls.push(['writeFile', options]);
      if (holdWrites) await new Promise(resolve => held.push(resolve));
      if (state.failWrites) throw new Error('The disk is full');
      state.files.set(options.path, options.data);
    },
    async rename(options) {
      state.calls.push(['rename', options]);
      state.files.set(options.to, state.files.get(options.from));
      state.files.delete(options.from);
    },
  };
  state.capacitor = {isNativePlatform: () => true, Plugins: {Filesystem, Share: {}}};
  state.count = method => state.calls.filter(([name]) => name === method).length;
  state.backup = () => JSON.parse(state.files.get(BACKUP_PATH));
  return state;
}

/** A timer the test fires by hand, so no test waits on the clock. */
function fakeTimer() {
  const pending = new Map();
  let nextId = 1;
  return {
    pending,
    schedule(callback, delay) { pending.set(nextId, {callback, delay}); return nextId++; },
    cancel(id) { pending.delete(id); },
    fire() {
      const due = [...pending.values()];
      pending.clear();
      for (const {callback} of due) callback();
    },
  };
}

function fakeDocument() {
  const listeners = [];
  return {
    visibilityState: 'visible',
    addEventListener(type, handler) { listeners.push({type, handler}); },
    hide() {
      this.visibilityState = 'hidden';
      for (const {type, handler} of listeners) if (type === 'visibilitychange') handler();
    },
  };
}

/** Lets every promise that is already resolved run its handlers. */
const settled = () => new Promise(resolve => setImmediate(resolve));
/** Waits for a condition, not for time. */
async function until(condition) {
  for (let turn = 0; turn < 100000; turn += 1) {
    if (condition()) return settled();
    await settled();
  }
  throw new Error('The condition never became true');
}

async function install({initial, ...fileOptions} = {}) {
  const {storage, twin} = fakeStorage(initial);
  const files = fakeFiles(fileOptions), timer = fakeTimer(), doc = fakeDocument(), messages = [];
  const result = await installIpadBackup({
    storage, capacitor: files.capacitor, doc, schedule: timer.schedule, cancel: timer.cancel,
    notify: message => messages.push(message),
  });
  return {storage, twin, files, timer, doc, messages, result};
}

test('nothing runs outside the iPad app', () => {
  for (const capacitor of [undefined, {}, {isNativePlatform: () => false}]) {
    const {storage} = fakeStorage();
    const before = Object.getPrototypeOf(storage).setItem;
    assert.equal(installIpadBackup({storage, capacitor}), null);
    assert.equal(Object.getPrototypeOf(storage).setItem, before);
  }
});

test('empty storage gets the backup back, and only this app\'s keys', async () => {
  const {storage, files, timer, result} = await install({files: {
    [BACKUP_PATH]: JSON.stringify({[PRESETS_KEY]: '{"presets":[1]}', [KITS_KEY]: '{"kits":[2]}', [OTHER_KEY]: 'no', [BACKUP_KEY_PREFIX + 'bad']: 7}),
  }});
  assert.equal(result.restore, RESTORE_RESULT.restored);
  assert.equal(storage.getItem(PRESETS_KEY), '{"presets":[1]}');
  assert.equal(storage.getItem(KITS_KEY), '{"kits":[2]}');
  assert.equal(storage.length, 2);
  assert.equal(files.calls[0][1].directory, BACKUP_DIRECTORY);
  assert.equal(timer.pending.size, 0, 'putting the backup back is not a change to back up');
});

test('storage that holds saved data is left alone', async () => {
  const {storage, files, result} = await install({
    initial: {[PRESETS_KEY]: 'current'},
    files: {[BACKUP_PATH]: JSON.stringify({[PRESETS_KEY]: 'older', [KITS_KEY]: 'older kits'})},
  });
  assert.equal(result.restore, RESTORE_RESULT.kept);
  assert.equal(storage.getItem(PRESETS_KEY), 'current');
  assert.equal(storage.getItem(KITS_KEY), null);
  assert.equal(files.count('readFile'), 0);
});

test('another app\'s keys alone still count as empty storage', async () => {
  const {storage, result} = await install({
    initial: {[OTHER_KEY]: 'theirs'},
    files: {[BACKUP_PATH]: JSON.stringify({[PRESETS_KEY]: 'saved'})},
  });
  assert.equal(result.restore, RESTORE_RESULT.restored);
  assert.equal(storage.getItem(PRESETS_KEY), 'saved');
  assert.equal(storage.getItem(OTHER_KEY), 'theirs');
});

test('the temporary copy is used when a rename was cut short', async () => {
  const {storage, result} = await install({files: {[BACKUP_TEMP_PATH]: JSON.stringify({[PRESETS_KEY]: 'from the temporary copy'})}});
  assert.equal(result.restore, RESTORE_RESULT.restored);
  assert.equal(storage.getItem(PRESETS_KEY), 'from the temporary copy');
});

test('a first launch has no backup, and the first save makes one', async () => {
  const {storage, files, timer, messages, result} = await install();
  assert.equal(result.restore, RESTORE_RESULT.none);
  assert.equal(timer.pending.size, 0);
  storage.setItem(PRESETS_KEY, 'first');
  timer.fire();
  await until(() => files.files.has(BACKUP_PATH));
  assert.deepEqual(files.backup(), {[PRESETS_KEY]: 'first'});
  assert.deepEqual(messages, []);
});

test('many quick changes make one write, through the temporary file', async () => {
  const {storage, files, timer} = await install();
  storage.setItem(PRESETS_KEY, 'one');
  storage.setItem(PRESETS_KEY, 'two');
  storage.setItem(KITS_KEY, 'kits');
  storage.setItem(OTHER_KEY, 'not ours');
  storage.setItem(BACKUP_KEY_PREFIX + 'gone', 'x');
  storage.removeItem(BACKUP_KEY_PREFIX + 'gone');
  assert.equal(timer.pending.size, 1);
  assert.equal([...timer.pending.values()][0].delay, BACKUP_DELAY_MS);
  assert.equal(files.count('writeFile'), 0);
  timer.fire();
  await until(() => files.count('rename') === 1);
  assert.equal(files.count('writeFile'), 1);
  const [, written] = files.calls.find(([name]) => name === 'writeFile');
  assert.equal(written.path, BACKUP_TEMP_PATH);
  assert.equal(written.directory, BACKUP_DIRECTORY);
  assert.equal(written.encoding, 'utf8');
  const [, renamed] = files.calls.find(([name]) => name === 'rename');
  assert.deepEqual([renamed.from, renamed.to, renamed.directory, renamed.toDirectory], [BACKUP_TEMP_PATH, BACKUP_PATH, BACKUP_DIRECTORY, BACKUP_DIRECTORY]);
  assert.deepEqual(files.backup(), {[PRESETS_KEY]: 'two', [KITS_KEY]: 'kits'});
});

test('changes that are not this app\'s, or not this storage, schedule nothing', async () => {
  const {storage, twin, timer} = await install();
  storage.setItem(OTHER_KEY, 'x');
  storage.removeItem(OTHER_KEY);
  twin.setItem(PRESETS_KEY, 'session');
  twin.clear();
  assert.equal(timer.pending.size, 0);
  assert.equal(twin.getItem(PRESETS_KEY), null, 'the other storage still works');
});

test('clearing storage is backed up as empty', async () => {
  const {storage, files, timer} = await install({initial: {[PRESETS_KEY]: 'kept'}});
  timer.fire();
  await until(() => files.count('rename') === 1);
  storage.clear();
  timer.fire();
  await until(() => files.count('rename') === 2);
  assert.deepEqual(files.backup(), {});
});

test('data saved before backups existed gets a first backup without a change', async () => {
  const {files, timer} = await install({initial: {[PRESETS_KEY]: 'from an older build'}});
  assert.equal(timer.pending.size, 1);
  timer.fire();
  await until(() => files.files.has(BACKUP_PATH));
  assert.deepEqual(files.backup(), {[PRESETS_KEY]: 'from an older build'});
});

test('changes during a write fold into exactly one more write', async () => {
  const {storage, files, timer} = await install({holdWrites: true});
  storage.setItem(PRESETS_KEY, 'first');
  timer.fire();
  await until(() => files.count('writeFile') === 1);
  storage.setItem(PRESETS_KEY, 'second');
  storage.setItem(PRESETS_KEY, 'third');
  assert.equal(timer.pending.size, 0, 'no second timer while a write is running');
  files.release();
  await until(() => files.count('writeFile') === 2);
  files.release();
  await until(() => files.count('rename') === 2);
  assert.equal(files.count('writeFile'), 2);
  assert.deepEqual(files.backup(), {[PRESETS_KEY]: 'third'});
});

test('a failed write leaves storage intact, says so once, and the next change tries again', async () => {
  const {storage, files, timer, messages} = await install({failWrites: true});
  storage.setItem(PRESETS_KEY, 'safe');
  timer.fire();
  await until(() => messages.length === 1);
  storage.setItem(KITS_KEY, 'also safe');
  timer.fire();
  await until(() => files.count('writeFile') === 2);
  assert.equal(messages.length, 1);
  assert.equal(storage.getItem(PRESETS_KEY), 'safe');
  assert.equal(storage.getItem(KITS_KEY), 'also safe');
  files.failWrites = false;
  storage.setItem(KITS_KEY, 'written');
  timer.fire();
  await until(() => files.files.has(BACKUP_PATH));
  assert.deepEqual(files.backup(), {[PRESETS_KEY]: 'safe', [KITS_KEY]: 'written'});
});

test('a backup that cannot be read is never overwritten in that session', async () => {
  for (const options of [{readError: new Error('The file could not be opened')}, {files: {[BACKUP_PATH]: '{"cut short'}}, {files: {[BACKUP_PATH]: '[1,2]'}}]) {
    const {storage, files, timer, messages, result} = await install(options);
    assert.equal(result.restore, RESTORE_RESULT.failed);
    assert.equal(messages.length, 1);
    storage.setItem(PRESETS_KEY, 'new work');
    assert.equal(storage.getItem(PRESETS_KEY), 'new work');
    assert.equal(timer.pending.size, 0);
    assert.equal(files.count('writeFile'), 0);
  }
});

test('missing file plugins turn backups off without stopping the app', async () => {
  const {storage} = fakeStorage(), messages = [];
  const result = await installIpadBackup({storage, capacitor: {isNativePlatform: () => true, Plugins: {}}, notify: message => messages.push(message)});
  assert.equal(result.restore, RESTORE_RESULT.failed);
  assert.equal(messages.length, 1);
  storage.setItem(PRESETS_KEY, 'still works');
  assert.equal(storage.getItem(PRESETS_KEY), 'still works');
});

test('leaving the app writes a waiting backup at once', async () => {
  const {storage, files, timer, doc} = await install();
  doc.hide();
  assert.equal(files.count('writeFile'), 0, 'nothing waiting, nothing written');
  doc.visibilityState = 'visible';
  storage.setItem(PRESETS_KEY, 'saved just before leaving');
  doc.hide();
  assert.equal(timer.pending.size, 0);
  await until(() => files.files.has(BACKUP_PATH));
  assert.deepEqual(files.backup(), {[PRESETS_KEY]: 'saved just before leaving'});
});
