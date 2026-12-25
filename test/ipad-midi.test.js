import assert from 'node:assert/strict';
import test from 'node:test';
import {setImmediate} from 'node:timers';
import {
  BLUETOOTH_BUTTON_ID, BLUETOOTH_ROW_ID, BLUETOOTH_STATUS_ID, ENABLE_ID, OFFSET_SAMPLES, PLUGIN_NAME, SCREEN_READOUT_ID,
  createMidiBridge, installIpadMidi, mountBluetoothRow, useAppHelpText,
} from '../src/platform/ipad-midi.js';

const LAUNCHKEY = {id: '101', name: 'Launchkey MK3 37 MIDI', manufacturer: 'Focusrite - Novation'};
const DAW = {id: '102', name: 'Launchkey MK3 37 DAW', manufacturer: 'Focusrite - Novation'};
const OTHER = {id: '-7', name: 'Clock box', manufacturer: ''};
const LAUNCHKEY_OUT = {id: '201', name: 'Launchkey MK3 37 MIDI', manufacturer: 'Focusrite - Novation'};
const DAW_OUT = {id: '202', name: 'Launchkey MK3 37 DAW', manufacturer: 'Focusrite - Novation'};

/**
 * A native MIDI plugin that never touches hardware. `nativeTimes` are what now() resolves to,
 * in order; `emit` plays the part of Core MIDI sending an event to the page.
 */
function fakePlugin({inputs = [LAUNCHKEY], outputs = [], nativeTimes = []} = {}) {
  const listeners = new Map(), opened = [], sent = [];
  return {
    opened, listeners, sent,
    send(options) { sent.push(options); },
    async open(options) { opened.push(options); return {inputs, outputs}; },
    async now() { return {t: nativeTimes.length ? nativeTimes.shift() : 0}; },
    addListener(name, handler) { listeners.set(name, [...(listeners.get(name) ?? []), handler]); return {remove() {}}; },
    emit(name, data) { for (const handler of listeners.get(name) ?? []) handler(data); },
  };
}

/** A clock that returns the given readings in order, then keeps returning the last one. */
function fakeClock(readings = [0]) {
  let index = 0;
  return {now: () => readings[Math.min(index++, readings.length - 1)]};
}

function fakeDocument() {
  const handlers = [];
  return {visibilityState: 'visible', handlers, addEventListener(type, handler) { handlers.push({type, handler}); }};
}

const native = plugin => ({isNativePlatform: () => true, Plugins: {[PLUGIN_NAME]: plugin}});

test('nothing is installed outside the iPad app, where Web MIDI exists, or without the plugin', () => {
  const plugin = fakePlugin();
  const cases = [
    {nav: {}, capacitor: undefined},
    {nav: {}, capacitor: {isNativePlatform: () => false, Plugins: {[PLUGIN_NAME]: plugin}}},
    {nav: {}, capacitor: {isNativePlatform: () => true, Plugins: {}}},
    {nav: {requestMIDIAccess: async () => 'the browser'}, capacitor: native(plugin)},
  ];
  for (const {nav, capacitor} of cases) {
    const had = nav.requestMIDIAccess;
    assert.equal(installIpadMidi({nav, capacitor, clock: fakeClock(), doc: fakeDocument()}), false);
    assert.equal(nav.requestMIDIAccess, had);
    assert.equal('permissions' in nav, false);
  }
});

test('in the app, requestMIDIAccess opens the plugin and lists its inputs in a Map', async () => {
  const plugin = fakePlugin({inputs: [LAUNCHKEY, DAW]});
  const nav = {};
  assert.equal(installIpadMidi({nav, capacitor: native(plugin), clock: fakeClock(), doc: fakeDocument()}), true);
  const access = await nav.requestMIDIAccess({sysex: false});
  assert.deepEqual(plugin.opened, [{sysex: false}]);
  assert.equal(access.sysexEnabled, false);
  assert.equal(access.inputs instanceof Map, true);
  assert.equal(access.outputs instanceof Map, true);
  assert.deepEqual([...access.inputs.keys()], ['101', '102']);
  assert.equal(access.inputs.has('101'), true);
  const input = access.inputs.get('101');
  assert.deepEqual(
    {id: input.id, name: input.name, manufacturer: input.manufacturer, type: input.type, state: input.state},
    {id: '101', name: LAUNCHKEY.name, manufacturer: LAUNCHKEY.manufacturer, type: 'input', state: 'connected'});
  assert.equal(await input.open(), input);
});

test('a message reaches onmidimessage as a Uint8Array with the clock offset applied', async () => {
  // Every round trip reads the page clock at 1000 and the native clock at 400: offset 600.
  const plugin = fakePlugin({nativeTimes: Array(OFFSET_SAMPLES).fill(400)});
  const bridge = createMidiBridge({plugin, clock: fakeClock([1000]), doc: fakeDocument()});
  const access = await bridge.requestAccess();
  const events = [];
  access.inputs.get('101').onmidimessage = event => events.push(event);
  plugin.emit('midiMessage', {id: '101', messages: [{t: 450, d: [0x90, 60, 100]}, {t: 451.5, d: [0x80, 60, 0]}]});
  assert.equal(events.length, 2);
  assert.equal(events[0].data instanceof Uint8Array, true);
  assert.deepEqual([...events[0].data], [0x90, 60, 100]);
  assert.equal(events[0].timeStamp, 1050);
  assert.equal(events[1].timeStamp, 1051.5);
  assert.equal(events[0].target, access.inputs.get('101'));
});

test('the round trip with the least delay sets the clock offset', async () => {
  // Five round trips as (before, after) page readings. The third takes 2 ms; the others 10 or more.
  const readings = [0, 40, 100, 110, 200, 202, 300, 330, 400, 420];
  // Native clock at each: the third sample's midpoint is 201, and native says 5201.
  const plugin = fakePlugin({nativeTimes: [9000, 9100, 5201, 9300, 9400]});
  const bridge = createMidiBridge({plugin, clock: fakeClock(readings), doc: fakeDocument()});
  await bridge.requestAccess();
  assert.equal(bridge.offset, 201 - 5201);
});

test('addEventListener listeners receive messages beside onmidimessage, and can be removed', async () => {
  const plugin = fakePlugin();
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  const input = (await bridge.requestAccess()).inputs.get('101');
  const seen = [];
  const clockListener = event => seen.push(['listener', event.data[0]]);
  input.onmidimessage = event => seen.push(['handler', event.data[0]]);
  input.addEventListener('midimessage', clockListener);
  input.addEventListener('midimessage', clockListener);
  plugin.emit('midiMessage', {id: '101', messages: [{t: 1, d: [0xF8]}]});
  assert.deepEqual(seen, [['handler', 0xF8], ['listener', 0xF8]]);
  input.removeEventListener('midimessage', clockListener);
  input.onmidimessage = null;
  plugin.emit('midiMessage', {id: '101', messages: [{t: 2, d: [0xF8]}]});
  assert.equal(seen.length, 2);
});

test('a message from a port that is not listed is ignored', async () => {
  const plugin = fakePlugin();
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  await bridge.requestAccess();
  plugin.emit('midiMessage', {id: 'gone', messages: [{t: 1, d: [0x90, 60, 100]}]});
});

test('a handler that throws is reported and does not stop the other handlers', async () => {
  const plugin = fakePlugin(), reported = [];
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument(), reportError: error => reported.push(error.message)});
  const access = await bridge.requestAccess();
  let reached = 0;
  access.inputs.get('101').onmidimessage = () => { throw new Error('handler failed'); };
  access.inputs.get('101').addEventListener('midimessage', () => { reached += 1; });
  access.onstatechange = () => { throw new Error('state handler failed'); };
  plugin.emit('midiMessage', {id: '101', messages: [{t: 1, d: [0xF8]}]});
  plugin.emit('portsChanged', {inputs: [], outputs: []});
  assert.equal(reached, 1);
  assert.deepEqual(reported, ['handler failed', 'state handler failed']);
  assert.equal(access.inputs.size, 0);
});

test('an unplugged port leaves the Map and fires onstatechange; a new port joins and fires it', async () => {
  const plugin = fakePlugin({inputs: [LAUNCHKEY, DAW]});
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  const access = await bridge.requestAccess();
  const launchkey = access.inputs.get('101');
  const changes = [];
  access.onstatechange = event => changes.push([event.port.id, event.port.state, access.inputs.has(event.port.id)]);

  plugin.emit('portsChanged', {inputs: [DAW], outputs: []});
  assert.deepEqual(changes, [['101', 'disconnected', false]]);
  assert.equal(launchkey.state, 'disconnected');
  assert.deepEqual([...access.inputs.keys()], ['102']);

  plugin.emit('portsChanged', {inputs: [DAW, LAUNCHKEY, OTHER], outputs: []});
  assert.deepEqual(changes.slice(1), [['101', 'connected', true], ['-7', 'connected', true]]);
  // A replugged device is a new port object; the DAW port that stayed is the same object.
  assert.notEqual(access.inputs.get('101'), launchkey);

  plugin.emit('portsChanged', {inputs: [DAW, LAUNCHKEY, OTHER], outputs: []});
  assert.equal(changes.length, 3);
});

test('a second requestMIDIAccess opens the plugin again and returns a new access object', async () => {
  const plugin = fakePlugin();
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  const first = await bridge.requestAccess({sysex: false});
  const second = await bridge.requestAccess({sysex: true});
  assert.notEqual(first, second);
  assert.equal(second.sysexEnabled, true);
  assert.deepEqual(plugin.opened, [{sysex: false}, {sysex: true}]);
  // The native listeners are added once, however many access objects exist.
  assert.equal(plugin.listeners.get('midiMessage').length, 1);
  assert.equal(plugin.listeners.get('portsChanged').length, 1);
  const seen = [];
  second.inputs.get('101').onmidimessage = event => seen.push(event.data[0]);
  plugin.emit('midiMessage', {id: '101', messages: [{t: 1, d: [0xFA]}]});
  assert.deepEqual(seen, [0xFA]);
});

test('the clock offset is measured again when the page becomes visible', async () => {
  const plugin = fakePlugin({nativeTimes: [...Array(OFFSET_SAMPLES).fill(0), ...Array(OFFSET_SAMPLES).fill(-500)]});
  const doc = fakeDocument();
  const bridge = createMidiBridge({plugin, clock: fakeClock([100]), doc});
  await bridge.requestAccess();
  assert.equal(bridge.offset, 100);
  const visibility = doc.handlers.filter(({type}) => type === 'visibilitychange');
  assert.equal(visibility.length, 1);
  doc.visibilityState = 'hidden';
  visibility[0].handler();
  doc.visibilityState = 'visible';
  visibility[0].handler();
  // Each now() is one promise turn; wait for the offset itself to change.
  for (let turn = 0; turn < 1000 && bridge.offset === 100; turn += 1) await Promise.resolve();
  assert.equal(bridge.offset, 600);
});

test('a failed open rejects requestMIDIAccess', async () => {
  const plugin = fakePlugin();
  plugin.open = async () => { throw new Error('Core MIDI could not start'); };
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  await assert.rejects(bridge.requestAccess(), /Core MIDI could not start/);
});

test('in the app a MIDI permission query answers granted, and other queries go to the web view', async () => {
  const asked = [];
  const nav = {permissions: {query: async descriptor => { asked.push(descriptor.name); return {state: 'prompt'}; }}};
  installIpadMidi({nav, capacitor: native(fakePlugin()), clock: fakeClock(), doc: fakeDocument()});
  assert.equal((await nav.permissions.query({name: 'midi', sysex: true})).state, 'granted');
  assert.equal((await nav.permissions.query({name: 'camera'})).state, 'prompt');
  assert.deepEqual(asked, ['camera']);

  const bare = {};
  installIpadMidi({nav: bare, capacitor: native(fakePlugin()), clock: fakeClock(), doc: fakeDocument()});
  assert.equal((await bare.permissions.query({name: 'midi'})).state, 'granted');
  await assert.rejects(bare.permissions.query({name: 'camera'}), TypeError);
});

test('outputs are listed in a Map, and send passes the port ID and a plain number array', async () => {
  const plugin = fakePlugin({outputs: [LAUNCHKEY_OUT, DAW_OUT]});
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  const access = await bridge.requestAccess({sysex: false});
  assert.equal(access.outputs instanceof Map, true);
  assert.deepEqual([...access.outputs.keys()], ['201', '202']);
  const output = access.outputs.get('202');
  assert.deepEqual({id: output.id, name: output.name, type: output.type, state: output.state},
    {id: '202', name: DAW_OUT.name, type: 'output', state: 'connected'});
  output.send(new Uint8Array([0x9F, 0x0C, 0x7F]));
  output.send([0xB0, 0x07, 0x7F], 12345);
  assert.deepEqual(plugin.sent, [{id: '202', data: [0x9F, 0x0C, 0x7F]}, {id: '202', data: [0xB0, 0x07, 0x7F]}]);
  assert.equal(Array.isArray(plugin.sent[0].data), true);
});

test('sending sysex throws without sysex access and goes through with it', async () => {
  const plugin = fakePlugin({outputs: [DAW_OUT]});
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  const sysex = [0xF0, 0x00, 0x20, 0x29, 0xF7];
  const plain = (await bridge.requestAccess({sysex: false})).outputs.get('202');
  assert.throws(() => plain.send(sysex), {name: 'InvalidAccessError'});
  assert.deepEqual(plugin.sent, []);
  const allowed = (await bridge.requestAccess({sysex: true})).outputs.get('202');
  allowed.send(sysex);
  assert.deepEqual(plugin.sent, [{id: '202', data: sysex}]);
  // The first access object still may not send it.
  assert.throws(() => plain.send(sysex), {name: 'InvalidAccessError'});
});

test('sending data that is not bytes throws a TypeError and sends nothing', async () => {
  const plugin = fakePlugin({outputs: [DAW_OUT]});
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  const output = (await bridge.requestAccess()).outputs.get('202');
  for (const data of [[0x90, 256, 0], [0x90, -1, 0], [0x90, 1.5, 0], [0x90, '60', 0], [0x90, NaN, 0]])
    assert.throws(() => output.send(data), TypeError);
  assert.deepEqual(plugin.sent, []);
});

test('incoming sysex reaches only an access that asked for sysex', async () => {
  const plugin = fakePlugin();
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  const plain = await bridge.requestAccess({sysex: false});
  const allowed = await bridge.requestAccess({sysex: true});
  const seen = [];
  plain.inputs.get('101').onmidimessage = event => seen.push(['plain', event.data[0]]);
  allowed.inputs.get('101').onmidimessage = event => seen.push(['allowed', event.data[0]]);
  plugin.emit('midiMessage', {id: '101', messages: [{t: 1, d: [0xF0, 0x7E, 0xF7]}, {t: 2, d: [0xF8]}]});
  assert.deepEqual(seen.filter(([who]) => who === 'plain'), [['plain', 0xF8]]);
  assert.deepEqual(seen.filter(([who]) => who === 'allowed'), [['allowed', 0xF0], ['allowed', 0xF8]]);
});

test('an unplugged output leaves the Map, fires onstatechange and refuses to send; a new one joins', async () => {
  const plugin = fakePlugin({inputs: [], outputs: [LAUNCHKEY_OUT, DAW_OUT]});
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  const access = await bridge.requestAccess();
  const daw = access.outputs.get('202');
  const changes = [];
  access.onstatechange = event => changes.push([event.port.type, event.port.id, event.port.state]);

  plugin.emit('portsChanged', {inputs: [], outputs: [LAUNCHKEY_OUT]});
  assert.deepEqual(changes, [['output', '202', 'disconnected']]);
  assert.deepEqual([...access.outputs.keys()], ['201']);
  assert.throws(() => daw.send([0x90, 60, 100]), {name: 'InvalidStateError'});
  assert.deepEqual(plugin.sent, []);

  plugin.emit('portsChanged', {inputs: [LAUNCHKEY], outputs: [LAUNCHKEY_OUT, DAW_OUT]});
  assert.deepEqual(changes.slice(1), [['input', '101', 'connected'], ['output', '202', 'connected']]);
  access.outputs.get('202').send([0x90, 60, 100]);
  assert.deepEqual(plugin.sent, [{id: '202', data: [0x90, 60, 100]}]);
});

// Step I6: the virtual port and the Bluetooth devices button.

const VIRTUAL = {id: '-900', name: 'Project6581', manufacturer: '', virtual: true};

/** Just enough of a document for the Bluetooth row: elements with ids, children and listeners. */
function prefsDocument({withMidiStatus = true} = {}) {
  const byId = new Map();
  function element(tag) {
    const node = {
      tag, children: [], parent: null, className: '', textContent: '', attributes: {}, listeners: [],
      set id(value) { byId.set(value, node); }, get id() { return [...byId].find(([, found]) => found === node)?.[0] ?? ''; },
      setAttribute(name, value) { node.attributes[name] = value; },
      append(...nodes) { for (const child of nodes) { child.parent = node; node.children.push(child); } },
      before(...nodes) {
        const siblings = node.parent.children;
        siblings.splice(siblings.indexOf(node), 0, ...nodes);
        for (const sibling of nodes) sibling.parent = node.parent;
      },
      addEventListener(type, handler) { node.listeners.push({type, handler}); },
      click() { return Promise.all(node.listeners.filter(({type}) => type === 'click').map(({handler}) => handler())); },
    };
    return node;
  }
  const group = element('div');
  if (withMidiStatus) {
    const status = element('p');
    status.id = 'midiStatus';
    group.append(status);
  }
  return {group, createElement: element, getElementById: id => byId.get(id) ?? null, visibilityState: 'visible', addEventListener() {}};
}

const settled = () => new Promise(resolve => setImmediate(resolve));

test('the virtual port is an input with its ID, under a name of the app\'s own', async () => {
  const plugin = fakePlugin({inputs: [LAUNCHKEY, VIRTUAL]});
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  const access = await bridge.requestAccess();
  const input = access.inputs.get(VIRTUAL.id);
  assert.equal(input.type, 'input');
  assert.notEqual(input.name, VIRTUAL.name);
  assert.ok(input.name.length > 0);
  assert.equal(access.inputs.get(LAUNCHKEY.id).name, LAUNCHKEY.name);
  const received = [];
  input.onmidimessage = event => received.push([...event.data]);
  plugin.emit('midiMessage', {id: VIRTUAL.id, messages: [{t: 0, d: [0x90, 60, 100]}]});
  assert.deepEqual(received, [[0x90, 60, 100]]);
});

test('a virtual port that arrives with a port change is renamed too', async () => {
  const plugin = fakePlugin({inputs: [LAUNCHKEY]});
  const bridge = createMidiBridge({plugin, clock: fakeClock(), doc: fakeDocument()});
  const access = await bridge.requestAccess();
  plugin.emit('portsChanged', {inputs: [LAUNCHKEY, VIRTUAL], outputs: []});
  assert.notEqual(access.inputs.get(VIRTUAL.id).name, VIRTUAL.name);
});

test('the Bluetooth row sits above the MIDI status line, and its button opens the devices sheet', async () => {
  const doc = prefsDocument(), shown = [];
  const button = mountBluetoothRow({doc, plugin: {async showBluetooth(options) { shown.push(options); }}});
  assert.equal(button, doc.getElementById(BLUETOOTH_BUTTON_ID));
  assert.equal(button.type, 'button');
  const ids = doc.group.children.map(child => child.id);
  assert.deepEqual(ids, [BLUETOOTH_ROW_ID, BLUETOOTH_STATUS_ID, 'midiStatus']);
  assert.equal(doc.getElementById(BLUETOOTH_STATUS_ID).textContent, '');
  await button.click();
  assert.equal(shown.length, 1);
  assert.equal(doc.getElementById(BLUETOOTH_STATUS_ID).textContent, '');
});

test('a devices sheet that cannot open says so, and a later success clears it', async () => {
  const doc = prefsDocument();
  let fail = true;
  const button = mountBluetoothRow({doc, plugin: {async showBluetooth() { if (fail) throw new Error('no window'); }}});
  const status = doc.getElementById(BLUETOOTH_STATUS_ID);
  await button.click();
  assert.match(status.textContent, /no window/);
  assert.equal(status.attributes.role, 'status');
  fail = false;
  await button.click();
  assert.equal(status.textContent, '');
});

test('the Bluetooth row is added once, and not without the Prefs markup', () => {
  const doc = prefsDocument(), plugin = {async showBluetooth() {}};
  assert.ok(mountBluetoothRow({doc, plugin}));
  assert.equal(mountBluetoothRow({doc, plugin}), null);
  assert.equal(doc.group.children.length, 3);
  assert.equal(mountBluetoothRow({doc: prefsDocument({withMidiStatus: false}), plugin}), null);
  assert.equal(mountBluetoothRow({doc: fakeDocument(), plugin}), null);
});

test('installing MIDI in the app adds the Bluetooth row; outside the app it does not', async () => {
  const inApp = prefsDocument();
  assert.equal(installIpadMidi({nav: {}, capacitor: native(fakePlugin()), clock: fakeClock(), doc: inApp}), true);
  assert.ok(inApp.getElementById(BLUETOOTH_BUTTON_ID));
  const onWebsite = prefsDocument();
  assert.equal(installIpadMidi({nav: {}, capacitor: {isNativePlatform: () => false}, clock: fakeClock(), doc: onWebsite}), false);
  assert.equal(onWebsite.getElementById(BLUETOOTH_BUTTON_ID), null);
  await settled();
});

test('in the app the browser help text under two MIDI controls is replaced; other rows are left alone', () => {
  const BROWSER_TEXT = 'written for browsers';
  const rows = new Map(['midiEnable', 'midiLcd', 'midiDawMode'].map(id => [id, {textContent: BROWSER_TEXT}]));
  const doc = {getElementById: id => (rows.has(id) ? {closest: () => ({querySelector: () => rows.get(id)})} : null)};
  useAppHelpText(doc);
  assert.notEqual(rows.get(ENABLE_ID).textContent, BROWSER_TEXT);
  assert.notEqual(rows.get(SCREEN_READOUT_ID).textContent, BROWSER_TEXT);
  assert.equal(rows.get('midiDawMode').textContent, BROWSER_TEXT);
  assert.doesNotThrow(() => useAppHelpText({getElementById: () => null}));
  assert.doesNotThrow(() => useAppHelpText(fakeDocument()));
});
