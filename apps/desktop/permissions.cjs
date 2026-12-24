// What the desktop shell lets the page ask Chromium for. Kept apart from main.cjs so it can be
// tested without starting Electron (test/desktop-permissions.test.js).

// The app's presets, preferences and MIDI settings live in localStorage, which belongs to this
// origin. Never change the scheme or host after release: every saved sound would seem lost.
const SCHEME = 'app';
const HOST = 'project6581';
const APP_ORIGIN = SCHEME + '://' + HOST;

/**
 * Electron's permission names the app needs:
 * - midi, midiSysex: controllers; sysex drives the Launchkey's DAW mode and screen.
 * - media (audio only): lets Prefs → Audio engine → Output device read the outputs' names.
 *   The microphone itself is never used.
 * - speaker-selection: sending the sound to the chosen output.
 * - clipboard-sanitized-write: the Copy buttons (diagnostic reports).
 */
const ALLOWED_PERMISSIONS = Object.freeze(['midi', 'midiSysex', 'media', 'speaker-selection', 'clipboard-sanitized-write']);

/** True for the app's own origin or any address inside it. */
function isAppUrl(url) {
  return typeof url === 'string' && (url === APP_ORIGIN || url.startsWith(APP_ORIGIN + '/'));
}

/**
 * @param {string} permission Electron's permission name.
 * @param {string} requester The requesting page's address or origin.
 * @param {string[]} [mediaTypes] For `media`: what was asked for ('audio', 'video'). Unknown kinds count as not audio.
 */
function allowsPermission(permission, requester, mediaTypes) {
  if (!isAppUrl(requester) || !ALLOWED_PERMISSIONS.includes(permission)) return false;
  if (permission !== 'media') return true;
  return Array.isArray(mediaTypes) && mediaTypes.length > 0 && mediaTypes.every(type => type === 'audio');
}

module.exports = {SCHEME, HOST, APP_ORIGIN, ALLOWED_PERMISSIONS, isAppUrl, allowsPermission};
