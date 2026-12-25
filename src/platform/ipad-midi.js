// Web MIDI for the iPad app (iPad plan, steps I3, I4 and I6): inputs, outputs, sysex, hot-plug,
// the virtual port other apps send to, and the Bluetooth MIDI devices button.
//
// An iPad web view has no Web MIDI. The app's native side has a Core MIDI plugin
// (apps/ipad/ios/App/App/MidiPlugin.swift, reached as Capacitor.Plugins.Midi). This module puts
// navigator.requestMIDIAccess on top of it, so src/midi-input.js, src/launchkey-daw.js and the
// clock code run unchanged.
//
// Nothing here runs on the website or in the desktop app.

/** The native plugin's name on Capacitor.Plugins. */
export const PLUGIN_NAME = 'Midi';
/** How many round trips measure the gap between the native clock and performance.now(). */
export const OFFSET_SAMPLES = 5;

const MESSAGE_EVENT = 'midiMessage';
const PORTS_EVENT = 'portsChanged';
const MIDI_PERMISSION = 'midi';
const SYSEX_START = 0xF0;
/** The Bluetooth row is added to Prefs → MIDI controller → Connection, above this status line. */
const MIDI_STATUS_ID = 'midiStatus';
export const BLUETOOTH_ROW_ID = 'midiBluetoothRow';
export const BLUETOOTH_BUTTON_ID = 'midiBluetooth';
export const BLUETOOTH_STATUS_ID = 'midiBluetoothStatus';
/** Prefs controls whose help text in the page describes browsers, and is wrong in the app. */
export const ENABLE_ID = 'midiEnable';
export const SCREEN_READOUT_ID = 'midiLcd';
const PREFS_ROW = '.prefs-row';
const PREFS_ROW_HELP = '.prefs-row-desc';

const TEXT = Object.freeze({
  notBytes: 'MIDI data must be whole numbers from 0 to 255.',
  disconnected: 'The MIDI output is no longer connected.',
  sysexNotAllowed: 'Sysex was not asked for when MIDI access was requested.',
  // The app's virtual port is named "Project6581" for other apps. In the app's own port list
  // that name would say nothing, so the list names what it is for.
  virtualInput: 'Other apps on this iPad',
  bluetoothTitle: 'Bluetooth MIDI',
  bluetoothHelp: 'Connect a Bluetooth MIDI keyboard or controller. Once connected, it appears in MIDI input port.',
  bluetoothButton: 'Bluetooth devices',
  bluetoothSheetTitle: 'Bluetooth MIDI devices',
  enableHelp: 'Play from a MIDI keyboard or controller on the iPad’s USB-C port or over Bluetooth, or from another app. Turns back on when the app reopens.',
  screenReadoutHelp: 'Shows the name and value of the parameter a knob controls. Needs DAW mode.',
  bluetoothFailed: reason => 'The Bluetooth devices list could not open: ' + reason,
});

/** An error with the name Web MIDI uses for it, as code may check `error.name`. */
function midiError(message, name) {
  const {DOMException} = globalThis;
  return typeof DOMException === 'function' ? new DOMException(message, name) : Object.assign(new Error(message), {name});
}

/** Lets an error from one handler surface as an uncaught error without stopping the others. */
function reportLater(error) {
  queueMicrotask(() => { throw error; });
}

/** One MIDI input, with the parts of the Web MIDI MIDIInput the app uses. */
function createInput({id, name, manufacturer, virtual}, reportError) {
  const listeners = new Set();
  const port = {
    id, name: virtual ? TEXT.virtualInput : name, manufacturer, version: '', type: 'input', state: 'connected', connection: 'open',
    onmidimessage: null, onstatechange: null,
    addEventListener(type, handler) { if (type === 'midimessage' && typeof handler === 'function') listeners.add(handler); },
    removeEventListener(type, handler) { if (type === 'midimessage') listeners.delete(handler); },
    open: async () => port,
    close: async () => port,
    /** Hands one message to onmidimessage and to every listener. */
    deliver(data, timeStamp) {
      const event = {type: 'midimessage', data, timeStamp, target: port, currentTarget: port};
      for (const handler of [port.onmidimessage, ...listeners]) {
        if (typeof handler !== 'function') continue;
        try { handler.call(port, event); } catch (error) { reportError(error); }
      }
    },
  };
  return port;
}

/**
 * One MIDI output, with the parts of the Web MIDI MIDIOutput the app uses. Like Web MIDI, send()
 * throws at once for bad data, a port that has gone, or sysex without permission. The time
 * stamp argument is ignored: the app always sends now.
 */
function createOutput({id, name, manufacturer}, {plugin, sysexEnabled}) {
  const port = {
    id, name, manufacturer, version: '', type: 'output', state: 'connected', connection: 'open',
    onstatechange: null,
    open: async () => port,
    close: async () => port,
    clear() {},
    send(data) {
      const bytes = Array.from(data ?? []);
      if (!bytes.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) throw new TypeError(TEXT.notBytes);
      if (port.state !== 'connected') throw midiError(TEXT.disconnected, 'InvalidStateError');
      if (!sysexEnabled && bytes.includes(SYSEX_START)) throw midiError(TEXT.sysexNotAllowed, 'InvalidAccessError');
      plugin.send({id, data: bytes});
    },
  };
  return port;
}

/**
 * The bridge between the native plugin and any number of access objects. `plugin` has open(),
 * now(), send() and addListener(); `clock` has now() on the scale MIDI time stamps must use;
 * `reportError` receives what a handler threw.
 */
export function createMidiBridge({plugin, clock, doc, reportError = reportLater}) {
  const accesses = new Set();
  let offset = null, listening = false;

  // MIDI clock sync reads event.timeStamp, so native times must land on the page clock's scale.
  // The sample with the shortest round trip has the least bridge delay in it.
  async function measureOffset() {
    let best = null;
    for (let sample = 0; sample < OFFSET_SAMPLES; sample += 1) {
      const before = clock.now();
      const {t} = await plugin.now();
      const after = clock.now();
      if (!best || after - before < best.roundTrip) best = {roundTrip: after - before, offset: (before + after) / 2 - t};
    }
    offset = best.offset;
  }

  function onMessages({id, messages}) {
    for (const access of accesses) {
      const input = access.inputs.get(id);
      if (!input) continue;
      for (const {t, d} of messages ?? []) {
        // As in Web MIDI, sysex reaches only an access that asked for it.
        if (d[0] === SYSEX_START && !access.sysexEnabled) continue;
        input.deliver(Uint8Array.from(d), t + offset);
      }
    }
  }

  /** Brings one of an access's port Maps in line with the list the native side reports. */
  function syncPorts(access, ports, descriptions, create) {
    const present = new Map((descriptions ?? []).map(description => [description.id, description]));
    for (const [id, port] of [...ports]) {
      if (present.has(id)) continue;
      port.state = 'disconnected';
      port.connection = 'closed';
      ports.delete(id);
      notifyState(access, port);
    }
    for (const [id, description] of present) {
      if (ports.has(id)) continue;
      const port = create(description, access);
      ports.set(id, port);
      notifyState(access, port);
    }
  }

  const newInput = description => createInput(description, reportError);
  const newOutput = (description, access) => createOutput(description, {plugin, sysexEnabled: access.sysexEnabled});

  function onPorts({inputs, outputs}) {
    for (const access of accesses) {
      syncPorts(access, access.inputs, inputs, newInput);
      syncPorts(access, access.outputs, outputs, newOutput);
    }
  }

  function notifyState(access, port) {
    if (typeof access.onstatechange !== 'function') return;
    try { access.onstatechange({type: 'statechange', port, target: access}); } catch (error) { reportError(error); }
  }

  function listen() {
    if (listening) return;
    listening = true;
    plugin.addListener(MESSAGE_EVENT, onMessages);
    plugin.addListener(PORTS_EVENT, onPorts);
    // The two clocks can drift apart while the iPad sleeps, so measure again on return.
    doc?.addEventListener?.('visibilitychange', () => {
      if (doc.visibilityState === 'visible') measureOffset().catch(reportError);
    });
  }

  /** What navigator.requestMIDIAccess resolves to. Each call returns a new access object. */
  async function requestAccess({sysex} = {}) {
    const {inputs, outputs} = await plugin.open({sysex: Boolean(sysex)});
    if (offset === null) await measureOffset();
    listen();
    const access = {inputs: new Map(), outputs: new Map(), sysexEnabled: Boolean(sysex), onstatechange: null};
    for (const description of inputs ?? []) access.inputs.set(description.id, newInput(description));
    for (const description of outputs ?? []) access.outputs.set(description.id, newOutput(description, access));
    accesses.add(access);
    return access;
  }

  return {requestAccess, get offset() { return offset; }};
}

/**
 * In the iPad app the bridge needs no permission, so a query for MIDI answers "granted" and the
 * app turns a remembered MIDI input back on at launch. Every other query goes to the web view.
 */
function answerMidiPermission(nav) {
  const original = nav.permissions;
  const query = descriptor => (descriptor?.name === MIDI_PERMISSION
    ? Promise.resolve({name: MIDI_PERMISSION, state: 'granted', onchange: null})
    : original?.query ? original.query(descriptor) : Promise.reject(new TypeError('Unknown permission')));
  // An own property of navigator, which lives as long as the page: it hides the built-in one.
  Object.defineProperty(nav, 'permissions', {value: {query}, configurable: true});
}

/**
 * The page's MIDI help text is written for browsers ("Needs Web MIDI: desktop Chrome or Edge",
 * "Chrome asks once for SysEx permission"). In the app neither holds, so say what does.
 */
export function useAppHelpText(doc) {
  for (const [id, text] of [[ENABLE_ID, TEXT.enableHelp], [SCREEN_READOUT_ID, TEXT.screenReadoutHelp]]) {
    const help = doc?.getElementById?.(id)?.closest?.(PREFS_ROW)?.querySelector?.(PREFS_ROW_HELP);
    if (help) help.textContent = text;
  }
}

/**
 * Adds the Bluetooth MIDI row to Prefs → MIDI controller → Connection. Its button opens the
 * system's Bluetooth MIDI devices sheet; a device connected there joins the input port list
 * through the usual port change. Returns the button, or null where the Prefs markup is absent.
 */
export function mountBluetoothRow({doc, plugin}) {
  const midiStatus = doc?.getElementById?.(MIDI_STATUS_ID);
  if (!midiStatus || doc.getElementById(BLUETOOTH_ROW_ID)) return null;
  const element = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const row = element('div', 'prefs-row');
  row.id = BLUETOOTH_ROW_ID;
  const words = element('span', 'prefs-row-text');
  words.append(element('span', 'prefs-row-title', TEXT.bluetoothTitle), element('span', 'prefs-row-desc', TEXT.bluetoothHelp));
  const button = element('button', '', TEXT.bluetoothButton);
  button.id = BLUETOOTH_BUTTON_ID;
  button.type = 'button';
  const status = element('p', 'midi-status prefs-status');
  status.id = BLUETOOTH_STATUS_ID;
  // Empty until something fails: the Prefs styles hide an empty status line.
  status.setAttribute('role', 'status');
  row.append(words, button);
  midiStatus.before(row, status);
  button.addEventListener('click', async () => {
    try {
      await plugin.showBluetooth({title: TEXT.bluetoothSheetTitle});
      status.textContent = '';
    } catch (error) {
      status.textContent = TEXT.bluetoothFailed(error?.message || String(error));
    }
  });
  return button;
}

/**
 * In the iPad app, define navigator.requestMIDIAccess on the native MIDI plugin. Does nothing,
 * and returns false, outside the app, where Web MIDI already exists, or without the plugin.
 */
export function installIpadMidi({
  nav = globalThis.navigator, capacitor = globalThis.Capacitor, clock = globalThis.performance, doc = globalThis.document,
} = {}) {
  if (!capacitor?.isNativePlatform?.() || !nav || nav.requestMIDIAccess) return false;
  const plugin = capacitor.Plugins?.[PLUGIN_NAME];
  if (!plugin) return false;
  const bridge = createMidiBridge({plugin, clock, doc});
  Object.defineProperty(nav, 'requestMIDIAccess', {value: options => bridge.requestAccess(options), configurable: true, writable: true});
  answerMidiPermission(nav);
  mountBluetoothRow({doc, plugin});
  useAppHelpText(doc);
  return true;
}
