// A backup of saved sounds in the iPad app (iPad plan, step I5).
//
// Presets, kits, grooves, sequences and preferences live in the web view's localStorage. iPadOS
// can clear that storage when the iPad runs short of space. In the iPad app this module keeps a
// copy of every Project6581 key in one file in the app's Library folder, which iPadOS does not
// clear and which device backups include. If the app starts with its storage empty, the copy is
// put back before the studio reads anything.
//
// Nothing here runs on the website or in the desktop app.

import {filePlugins} from './ipad-save.js?v=__BUILD_ID__';

/** Every key the app saves starts with this (checked across src/, 2026-12-24). */
export const BACKUP_KEY_PREFIX = 'project6581.';
/** Capacitor's name for the app's Library directory. */
export const BACKUP_DIRECTORY = 'LIBRARY';
/** The backup: one JSON object of {key: value}, both strings. */
export const BACKUP_PATH = 'backup/project6581-storage-v1.json';
/** Written first, then renamed over BACKUP_PATH, so a write that is cut short leaves the last good file. */
export const BACKUP_TEMP_PATH = BACKUP_PATH + '.tmp';
/** How long after the last change the backup is written. */
export const BACKUP_DELAY_MS = 2000;
/** What the promise from installIpadBackup resolves to, as `restore`. */
export const RESTORE_RESULT = Object.freeze({
  /** Storage already held saved data, so the backup was not read. */
  kept: 'kept',
  /** Storage was empty and there is no backup: a first launch. */
  none: 'none',
  /** Storage was empty and the backup was put back. */
  restored: 'restored',
  /** Storage was empty and the backup could not be used. Backups stay off until the next launch. */
  failed: 'failed',
});

const TEXT = Object.freeze({
  restoreFailed: 'Saved sounds could not be restored from the backup. Backups are off until the app restarts.',
  writeFailed: 'Backup could not be written. Saved sounds are still on this iPad.',
  unavailable: 'Backups are off: the app cannot reach its file features.',
});

const FILE_ENCODING = 'utf8';
const MISSING_FILE = /not exist|not found|no such/i;
const STATUS_ID = 'ipadBackupStatus';
const STATUS_CLASS = 'midi-status prefs-status';
const ENGINE_STATUS_ID = 'sidEngineStatus';
const HIDDEN = 'hidden';

/** Shows a message next to the SID engine status line (Prefs → Audio engine). */
function showStatus(doc, message) {
  let line = doc?.getElementById?.(STATUS_ID);
  if (!line) {
    const engineStatus = doc?.getElementById?.(ENGINE_STATUS_ID);
    if (!engineStatus) return;
    line = doc.createElement('p');
    line.id = STATUS_ID;
    line.className = STATUS_CLASS;
    line.setAttribute('role', 'status');
    engineStatus.after(line);
  }
  line.textContent = message;
}

function backedUpKeys(storage) {
  const keys = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(BACKUP_KEY_PREFIX)) keys.push(key);
  }
  return keys;
}

/** The backup file's text, or null when neither the file nor its temporary copy exists. */
async function readBackup(Filesystem) {
  // The native rename removes the old file before it moves the new one in. If the app stopped
  // between those two, only the temporary copy exists, and it is complete.
  for (const path of [BACKUP_PATH, BACKUP_TEMP_PATH]) {
    try {
      return (await Filesystem.readFile({path, directory: BACKUP_DIRECTORY, encoding: FILE_ENCODING})).data;
    } catch (error) {
      if (!MISSING_FILE.test(error?.message || '')) throw error;
    }
  }
  return null;
}

async function restore({storage, Filesystem, setItem}) {
  if (backedUpKeys(storage).length) return RESTORE_RESULT.kept;
  const text = await readBackup(Filesystem);
  if (text === null) return RESTORE_RESULT.none;
  const saved = JSON.parse(text);
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('The backup is not a list of saved keys');
  for (const [key, value] of Object.entries(saved))
    if (key.startsWith(BACKUP_KEY_PREFIX) && typeof value === 'string') setItem.call(storage, key, value);
  return RESTORE_RESULT.restored;
}

/**
 * In the iPad app: put the backup back if storage is empty, then keep the backup current.
 *
 * Returns null on the website and in the desktop app, without touching anything. In the iPad app
 * returns a promise that never rejects and resolves to {restore} (a RESTORE_RESULT) once storage
 * is ready to read; the studio must not start before then.
 *
 * `schedule` and `cancel` are the timer; `notify` tells the person about a backup that failed.
 */
export function installIpadBackup({
  storage = globalThis.localStorage, capacitor = globalThis.Capacitor, doc = globalThis.document,
  schedule = globalThis.setTimeout, cancel = globalThis.clearTimeout,
  notify = message => showStatus(doc, message),
} = {}) {
  if (!capacitor?.isNativePlatform?.()) return null;
  const report = (message, error) => {
    console.warn('iPad backup:', message, error?.message || error);
    notify(message);
  };
  return start({storage, capacitor, doc, schedule, cancel, report}).catch(error => {
    report(TEXT.unavailable, error);
    return {restore: RESTORE_RESULT.failed};
  });
}

async function start({storage, capacitor, doc, schedule, cancel, report}) {
  const {Filesystem} = filePlugins(capacitor);
  // Storage's methods live on its prototype; assigning storage.setItem would save a key named
  // "setItem" instead. sessionStorage shares the prototype, so each wrapper checks `this`.
  const proto = Object.getPrototypeOf(storage);
  const original = {setItem: proto.setItem, removeItem: proto.removeItem, clear: proto.clear};
  let result;
  try {
    result = await restore({storage, Filesystem, setItem: original.setItem});
  } catch (error) {
    // The file may still hold the person's sounds, so nothing overwrites it in this session.
    report(TEXT.restoreFailed, error);
    return {restore: RESTORE_RESULT.failed};
  }

  let timer = null, changed = false, writing = false, failureReported = false;

  async function write() {
    timer = null;
    if (writing) return;
    writing = true;
    // A change that arrives during a write sets `changed` again, so one more write follows.
    while (changed) {
      changed = false;
      const data = JSON.stringify(Object.fromEntries(backedUpKeys(storage).map(key => [key, storage.getItem(key)])));
      try {
        await Filesystem.writeFile({path: BACKUP_TEMP_PATH, data, directory: BACKUP_DIRECTORY, encoding: FILE_ENCODING, recursive: true});
        await Filesystem.rename({from: BACKUP_TEMP_PATH, to: BACKUP_PATH, directory: BACKUP_DIRECTORY, toDirectory: BACKUP_DIRECTORY});
      } catch (error) {
        if (!failureReported) report(TEXT.writeFailed, error);
        failureReported = true;
        break;
      }
    }
    writing = false;
  }

  function noteChange() {
    changed = true;
    if (writing) return;
    if (timer !== null) cancel(timer);
    timer = schedule(write, BACKUP_DELAY_MS);
  }

  const watched = (target, key) => target === storage && String(key).startsWith(BACKUP_KEY_PREFIX);
  proto.setItem = function setItem(key, value) {
    const returned = original.setItem.call(this, key, value);
    if (watched(this, key)) noteChange();
    return returned;
  };
  proto.removeItem = function removeItem(key) {
    const returned = original.removeItem.call(this, key);
    if (watched(this, key)) noteChange();
    return returned;
  };
  proto.clear = function clear() {
    const returned = original.clear.call(this);
    if (this === storage) noteChange();
    return returned;
  };

  // Leaving the app: iPadOS may suspend it before the timer fires, so write now.
  doc?.addEventListener?.('visibilitychange', () => {
    if (doc.visibilityState !== HIDDEN || timer === null) return;
    cancel(timer);
    write();
  });

  // Data saved before this build had backups gets its first backup without waiting for a change.
  if (result === RESTORE_RESULT.kept) noteChange();
  return {restore: result};
}
