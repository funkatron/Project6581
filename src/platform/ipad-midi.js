// Web MIDI for the iPad app (iPad plan, step I3: inputs).
//
// An iPad web view has no Web MIDI. The app's native side has a Core MIDI plugin
// (apps/ipad/ios/App/App/MidiPlugin.swift, reached as Capacitor.Plugins.Midi). This module puts
// navigator.requestMIDIAccess on top of it, so src/midi-input.js and the clock code run
// unchanged. Outputs and sysex come with the next step; until then `outputs` is empty.
//
// Nothing here runs on the website or in the desktop app.

/** The native plugin's name on Capacitor.Plugins. */
export const PLUGIN_NAME = 'Midi';
/** How many round trips measure the gap between the native clock and performance.now(). */
export const OFFSET_SAMPLES = 5;

const MESSAGE_EVENT = 'midiMessage';
const PORTS_EVENT = 'portsChanged';
const MIDI_PERMISSION = 'midi';

/** Lets an error from one handler surface as an uncaught error without stopping the others. */
function reportLater(error) {
  queueMicrotask(() => { throw error; });
}

/** One MIDI input, with the parts of the Web MIDI MIDIInput the app uses. */
function createInput({id, name, manufacturer}, reportError) {
  const listeners = new Set();
  const port = {
    id, name, manufacturer, version: '', type: 'input', state: 'connected', connection: 'open',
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
 * The bridge between the native plugin and any number of access objects. `plugin` has open(),
 * now() and addListener(); `clock` has now() on the scale MIDI time stamps must use;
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
      for (const {t, d} of messages ?? []) input.deliver(Uint8Array.from(d), t + offset);
    }
  }

  function onPorts({inputs}) {
    const present = new Map((inputs ?? []).map(description => [description.id, description]));
    for (const access of accesses) {
      for (const [id, input] of [...access.inputs]) {
        if (present.has(id)) continue;
        input.state = 'disconnected';
        input.connection = 'closed';
        access.inputs.delete(id);
        notifyState(access, input);
      }
      for (const [id, description] of present) {
        if (access.inputs.has(id)) continue;
        const input = createInput(description, reportError);
        access.inputs.set(id, input);
        notifyState(access, input);
      }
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
    const {inputs} = await plugin.open({sysex: Boolean(sysex)});
    if (offset === null) await measureOffset();
    listen();
    const access = {inputs: new Map(), outputs: new Map(), sysexEnabled: Boolean(sysex), onstatechange: null};
    for (const description of inputs ?? []) access.inputs.set(description.id, createInput(description, reportError));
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
  return true;
}
