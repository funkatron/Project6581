import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDrumGroove, parseDrumGrooveText, serializeDrumGroove} from '../src/drum-groove.js';
import {defaultDrumKit, defaultDrumSequence, hitsOnStep, validateDrumSequence} from '../src/drum-step-sequencer.js';
import {drumOwnerKey} from '../src/drum-lane-trigger.js';
import {defaultFxChain} from '../src/fx-chains.js';
import {defaultPresetSettings, validatePresetSettings} from '../src/preset-library.js';

test('6581drum groove round-trip', () => {
  const seq = defaultDrumSequence();
  seq.grid[0][0] = true;
  seq.grid[1][4] = true;
  const kit = defaultDrumKit();
  kit.name = 'Test groove';
  const groove = buildDrumGroove({name: kit.name, drumSequence: seq, drumKit: kit});
  const parsed = parseDrumGrooveText(serializeDrumGroove(groove));
  assert.equal(parsed.name, 'Test groove');
  assert.equal(parsed.drumSequence.grid[0][0], true);
  assert.equal(parsed.drumKit.lanes.kick.level, 100);
});

test('preset settings include drum pattern and kit defaults', () => {
  const settings = defaultPresetSettings();
  assert.ok(settings.performance.drumSequence);
  assert.ok(settings.performance.drumKit.lanes.kick);
  const clone = structuredClone(settings);
  clone.performance.drumSequence.grid[0][0] = true;
  const validated = validatePresetSettings(clone);
  assert.equal(validated.performance.drumSequence.grid[0][0], true);
});

test('four simultaneous lane hits use distinct drum owners', () => {
  const seq = validateDrumSequence(defaultDrumSequence());
  seq.grid.forEach((row) => {
    row[0] = true;
  });
  const hits = hitsOnStep(seq, 0);
  assert.equal(hits.length, 4);
  const owners = hits.map((h) => drumOwnerKey(h.lane));
  assert.equal(new Set(owners).size, 4);
});
// ── Grooves carry SID 4–6 model, boost and filter (drumSids) ────────────────
import {FACTORY_DRUM_KITS, factoryDrumKit, kitPatch, matchKit} from '../src/drum-kits.js';

function grooveFromKit(id) {
  const patch = kitPatch(factoryDrumKit(id));
  return buildDrumGroove({name: patch.drumKit.name, drumSequence: defaultDrumSequence(), drumKit: patch.drumKit,
    drumLfos: patch.drumLfos, drumSids: patch.engines});
}

test('a groove saved from any kit round-trips its SID 4–6 rows and reads back as that kit', () => {
  for (const kit of FACTORY_DRUM_KITS) {
    const parsed = parseDrumGrooveText(serializeDrumGroove(grooveFromKit(kit.id)));
    assert.deepEqual(parsed.drumSids, kitPatch(kit).engines, kit.id);
    const engines = defaultPresetSettings().sound.engines.map((engine, chip) => chip >= 3 ? {...engine, ...parsed.drumSids[chip - 3]} : engine);
    assert.deepEqual(matchKit(parsed.drumKit, engines, parsed.drumLfos), {id: kit.id, edited: false}, kit.id);
  }
});

test('a groove without drumSids (saved before them) still loads, with drumSids null', () => {
  const text = serializeDrumGroove(buildDrumGroove({name: 'Old', drumSequence: defaultDrumSequence(), drumKit: defaultDrumKit()}));
  assert.equal(JSON.parse(text).drumSids, undefined, 'nothing written when absent');
  assert.equal(parseDrumGrooveText(text).drumSids, null);
});

test('invalid drumSids throw', () => {
  const good = JSON.parse(serializeDrumGroove(grooveFromKit('electro')));
  const cases = {
    'two rows': g => { g.drumSids.pop(); },
    'bad model': g => { g.drumSids[1].model = 6582; },
    'bad boost': g => { g.drumSids[2].outputBoostDb = 5; },
    'no filter': g => { delete g.drumSids[0].filter; },
  };
  for (const [label, breakIt] of Object.entries(cases)) {
    const groove = structuredClone(good);
    breakIt(groove);
    assert.throws(() => parseDrumGrooveText(JSON.stringify(groove)), error => error instanceof TypeError || error instanceof RangeError, label);
  }
});

test('a groove carries the kit\'s Drums chain; one without it has none', () => {
  const fx = defaultFxChain();
  fx.delay.enabled = true;
  const kit = defaultDrumKit();
  const withFx = parseDrumGrooveText(serializeDrumGroove(buildDrumGroove({name: 'Fx', drumSequence: defaultDrumSequence(), drumKit: kit, drumFx: fx})));
  assert.equal(withFx.drumFx.delay.enabled, true);
  const plain = buildDrumGroove({name: 'Plain', drumSequence: defaultDrumSequence(), drumKit: kit});
  assert.equal(plain.drumFx, null);
  assert.equal('drumFx' in JSON.parse(serializeDrumGroove(plain)), false);
});
