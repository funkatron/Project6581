// Saving files in the iPad app (iPad plan, step I2).
//
// The website and the desktop app save a file by clicking a link with a `download` name and a
// blob: address. An iPad web view ignores such a click. In the iPad app this module catches
// every such click in one place, writes the file into the app's cache folder in pieces, and
// hands it to the system share sheet, where people choose Save to Files.
//
// Nothing here runs on the website or in the desktop app.

/** Bytes read per piece. A multiple of 3, so the base64 pieces join into one valid file. */
export const CHUNK_BYTES = 3 * 1024 * 1024;
/** The cache subfolder for files waiting in the share sheet. Emptied when the app starts. */
export const EXPORTS_FOLDER = 'exports';
/** Capacitor's name for the app's cache directory. */
export const CACHE_DIRECTORY = 'CACHE';
/** What saveThroughShareSheet resolves to. */
export const SAVE_RESULT = Object.freeze({shared: 'shared', canceled: 'canceled'});
/** Used when a link's download name is empty once the unsafe characters are removed. */
export const FALLBACK_NAME = 'project6581-file';

const TEXT = Object.freeze({
  noPlugins: 'The app cannot reach its file and share features.',
  saveFailed: reason => 'The file could not be saved: ' + reason,
});

const DOWNLOAD_LINK = 'a[download]';
const SAVEABLE_ADDRESS = /^(?:blob|data):/;
const BASE64_PIECE = 32768;

function base64(bytes) {
  let binary = '';
  for (let start = 0; start < bytes.length; start += BASE64_PIECE)
    binary += String.fromCharCode(...bytes.subarray(start, start + BASE64_PIECE));
  return btoa(binary);
}

/** A download name as one file name: no folders, no leading dots. */
export function safeFileName(name) {
  const cleaned = String(name ?? '').replace(/[/\\:\0]/g, '-').replace(/^\.+/, '').trim();
  return cleaned || FALLBACK_NAME;
}

/**
 * The two native plugins the iPad app saves with. The app shell puts them on
 * Capacitor.Plugins; registerPlugin reaches them if a build does not.
 */
export function filePlugins(capacitor = globalThis.Capacitor) {
  const plugin = name => capacitor?.Plugins?.[name] ?? capacitor?.registerPlugin?.(name);
  const Filesystem = plugin('Filesystem'), Share = plugin('Share');
  if (!Filesystem || !Share) throw new Error(TEXT.noPlugins);
  return {Filesystem, Share};
}

/**
 * Write the file at `url` (a blob: or data: address) into the cache folder as `name`, then open
 * the share sheet on it. Resolves to SAVE_RESULT.shared, or .canceled if the sheet was dismissed.
 */
export async function saveThroughShareSheet({name, url, capacitor = globalThis.Capacitor, fetchFile = globalThis.fetch}) {
  // Fetch first and without waiting: callers may revoke a blob: address right after the click.
  const response = fetchFile(url);
  const {Filesystem, Share} = filePlugins(capacitor);
  const file = await (await response).blob();
  const path = EXPORTS_FOLDER + '/' + safeFileName(name);
  // No `encoding` option: Capacitor then reads `data` as base64, which keeps binary files intact.
  for (let start = 0; start === 0 || start < file.size; start += CHUNK_BYTES) {
    const data = base64(new Uint8Array(await file.slice(start, start + CHUNK_BYTES).arrayBuffer()));
    if (start === 0) await Filesystem.writeFile({path, data, directory: CACHE_DIRECTORY, recursive: true});
    else await Filesystem.appendFile({path, data, directory: CACHE_DIRECTORY});
  }
  const {uri} = await Filesystem.getUri({path, directory: CACHE_DIRECTORY});
  try {
    await Share.share({files: [uri]});
  } catch (error) {
    if (/cancel/i.test(error?.message || '')) return SAVE_RESULT.canceled;
    throw error;
  }
  return SAVE_RESULT.shared;
}

/** Remove files left in the cache by earlier share sheets. A missing folder is not an error. */
export async function clearExports(capacitor = globalThis.Capacitor) {
  try {
    await filePlugins(capacitor).Filesystem.rmdir({path: EXPORTS_FOLDER, directory: CACHE_DIRECTORY, recursive: true});
  } catch (error) {
    if (!/not exist|not found|no such/i.test(error?.message || '')) throw error;
  }
}

/**
 * In the iPad app, send every download-link click through the share sheet. Elsewhere does
 * nothing and returns false. `notify` tells the person about a save that failed.
 */
export function installIpadSaving({
  doc = document, capacitor = globalThis.Capacitor, fetchFile = globalThis.fetch,
  notify = message => doc.defaultView?.alert?.(message),
} = {}) {
  if (!capacitor?.isNativePlatform?.()) return false;
  const report = error => notify(TEXT.saveFailed(error?.message || String(error)));
  // Capturing, on the document: it sees taps on visible links and link.click() from code alike.
  doc.addEventListener('click', event => {
    const link = event.target?.closest?.(DOWNLOAD_LINK);
    if (!link || !SAVEABLE_ADDRESS.test(link.href || '')) return;
    event.preventDefault();
    saveThroughShareSheet({name: link.download, url: link.href, capacitor, fetchFile}).catch(report);
  }, true);
  // Housekeeping only: a cleanup that fails must not interrupt the person at startup.
  clearExports(capacitor).catch(error => console.warn('iPad export cleanup failed:', error?.message || error));
  return true;
}
