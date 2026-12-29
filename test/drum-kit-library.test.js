import test from 'node:test';
import assert from 'node:assert/strict';
import {FACTORY_DRUM_KITS, findKit, kitPatch, matchKit} from '../src/drum-kits.js';
import {
  DRUM_KIT_BANK_FORMAT, DRUM_KIT_FILE_FORMAT, MAX_USER_DRUM_KITS, USER_DRUM_KIT_STORAGE_KEY,
  checkKitNames, kitFromCurrent, mergeImportedKits, newUserKitId, parseKitFileText, readUserKits,
  serializeKitBank, serializeKitFile, writeUserKits
} from '../src/drum-kit-library.js';
import {createDefaultEngines} from '../src/sid-engines.js';
import {defaultFxChain} from '../src/fx-chains.js';

function memoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  const writes = [];
  return {
    getItem: key => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => { writes.push(key); items.set(key, String(value)); },
    items,
    writes
  };
}

/** The current-drums inputs for a kit, as the studio holds them (six engines). */
function currentFrom(kit) {
  const patch = kitPatch(kit);
  const engines = createDefaultEngines(6581);
  patch.engines.forEach((engine, i) => Object.assign(engines[3 + i], engine, {filter: {...engine.filter}}));
  return {drumKit: patch.drumKit, engines, drumLfos: patch.drumLfos};
}

function userKit(name, base = FACTORY_DRUM_KITS[0]) {
  return kitFromCurrent({id: newUserKitId(), name, ...currentFrom(base)});
}

const storedBank = kits => JSON.stringify({version: 2, kits});
const withoutIdAndName = ({id: _id, name: _name, ...rest}) => rest;

test('newUserKitId gives distinct ids that a kit accepts', () => {
  const a = newUserKitId(), b = newUserKitId();
  assert.notEqual(a, b);
  assert.match(a, /^user-/);
  assert.doesNotThrow(() => userKit('Id check'));
});

test('findKit finds factory kits by id and returns null otherwise', () => {
  assert.equal(findKit('electro')?.id, 'electro');
  assert.equal(findKit('nope'), null);
  const kit = userKit('Mine');
  assert.equal(findKit(kit.id, [...FACTORY_DRUM_KITS, kit]), kit);
});

test('kitFromCurrent of Factory 6581, renamed, matches it apart from id and name', () => {
  const factory = FACTORY_DRUM_KITS[0];
  const kit = kitFromCurrent({id: 'user-test', name: '  My kit ', ...currentFrom(factory), trim: factory.trim});
  assert.equal(kit.name, 'My kit');
  assert.deepEqual(withoutIdAndName(kit), withoutIdAndName(factory));
  const current = currentFrom(kit);
  assert.deepEqual(matchKit(current.drumKit, current.engines, current.drumLfos, [...FACTORY_DRUM_KITS, kit]),
    {id: 'user-test', edited: false});
});

test('kitFromCurrent refuses an empty or too-long name', () => {
  const current = currentFrom(FACTORY_DRUM_KITS[0]);
  assert.throws(() => kitFromCurrent({id: 'user-x', name: '   ', ...current}), RangeError);
  assert.throws(() => kitFromCurrent({id: 'user-x', name: 'x'.repeat(65), ...current}), RangeError);
});

test('a kit whose lane names a missing sound still validates', () => {
  const kit = userKit('Ghost');
  kit.lanes.kick.presetId = 'no-such-sound';
  assert.equal(writeUserKits(memoryStorage(), [kit])[0].lanes.kick.presetId, 'no-such-sound');
});

test('checkKitNames refuses duplicate ids, duplicate names (any case) and factory names', () => {
  const a = userKit('A kit');
  assert.throws(() => checkKitNames([a, {...a, name: 'B kit'}]), RangeError);
  assert.throws(() => checkKitNames([a, {...userKit('other'), name: 'a KIT'}]), RangeError);
  assert.throws(() => checkKitNames([{...a, name: 'electro'}]), RangeError);
  assert.doesNotThrow(() => checkKitNames([a, userKit('B kit')]));
});

test('no stored kits reads as an empty list', () => {
  assert.deepEqual(readUserKits(memoryStorage()), []);
});

test('write then read round-trips', () => {
  const storage = memoryStorage();
  const kits = [userKit('One'), userKit('Two', FACTORY_DRUM_KITS[2])];
  const written = writeUserKits(storage, kits);
  assert.deepEqual(readUserKits(storage), written);
  assert.equal(JSON.parse(storage.items.get(USER_DRUM_KIT_STORAGE_KEY)).version, 2);
});

test('a stored kit named like a factory kit reads back as "(mine)" and the bank is rewritten', () => {
  const kit = {...userKit('Placeholder'), name: 'Electro'};
  const storage = memoryStorage({[USER_DRUM_KIT_STORAGE_KEY]: storedBank([kit])});
  const [read] = readUserKits(storage);
  assert.equal(read.name, 'Electro (mine)');
  assert.equal(read.id, kit.id);
  assert.equal(storage.writes.length, 1);
  assert.equal(JSON.parse(storage.items.get(USER_DRUM_KIT_STORAGE_KEY)).kits[0].name, 'Electro (mine)');
  readUserKits(storage);
  assert.equal(storage.writes.length, 1, 'no second rewrite');
});

test('"(mine)" skips a name already taken', () => {
  const kits = [{...userKit('Placeholder'), name: 'Electro'}, userKit('Electro (mine)')];
  const storage = memoryStorage({[USER_DRUM_KIT_STORAGE_KEY]: storedBank(kits)});
  assert.deepEqual(readUserKits(storage).map(kit => kit.name), ['Electro (mine 2)', 'Electro (mine)']);
});

test('a bad stored bank throws: version 3, more than 50 kits, duplicate names', () => {
  const kit = userKit('One');
  const bad = [
    JSON.stringify({version: 3, kits: [kit]}),
    storedBank(Array.from({length: MAX_USER_DRUM_KITS + 1}, (_, i) => ({...kit, id: 'user-' + i, name: 'Kit ' + i}))),
    storedBank([kit, {...kit, id: 'user-other'}])
  ];
  for (const raw of bad) {
    assert.throws(() => readUserKits(memoryStorage({[USER_DRUM_KIT_STORAGE_KEY]: raw})), RangeError);
  }
});

test('nothing is written when writeUserKits throws', () => {
  const storage = memoryStorage();
  writeUserKits(storage, [userKit('Keep')]);
  const before = storage.items.get(USER_DRUM_KIT_STORAGE_KEY);
  assert.throws(() => writeUserKits(storage, [userKit('Dup'), userKit('dup')]), RangeError);
  assert.throws(() => writeUserKits(storage, [{...userKit('Factory clash'), name: 'Clean 8580'}]), RangeError);
  const many = Array.from({length: MAX_USER_DRUM_KITS + 1}, (_, i) => userKit('Kit ' + i));
  assert.throws(() => writeUserKits(storage, many), RangeError);
  assert.equal(storage.items.get(USER_DRUM_KIT_STORAGE_KEY), before);
  assert.equal(storage.writes.length, 1);
});

test('a kit file and a bank file round-trip with new ids', () => {
  const one = userKit('Solo');
  const file = JSON.parse(serializeKitFile(one));
  assert.equal(file.format, DRUM_KIT_FILE_FORMAT);
  const [parsed] = parseKitFileText(serializeKitFile(one)).kits;
  assert.notEqual(parsed.id, one.id);
  assert.deepEqual(withoutIdAndName(parsed), withoutIdAndName(one));
  assert.equal(parsed.name, 'Solo');

  const kits = [userKit('A'), userKit('B', FACTORY_DRUM_KITS[3])];
  assert.equal(JSON.parse(serializeKitBank(kits)).format, DRUM_KIT_BANK_FORMAT);
  const bank = parseKitFileText(serializeKitBank(kits)).kits;
  assert.deepEqual(bank.map(kit => kit.name), ['A', 'B']);
  assert.ok(bank.every((kit, i) => kit.id !== kits[i].id));
});

test('parseKitFileText throws on bad JSON, an unknown format or version, and a bad kit', () => {
  const kit = userKit('Solo');
  assert.throws(() => parseKitFileText('{not json'), SyntaxError);
  assert.throws(() => parseKitFileText(JSON.stringify({format: '6581drum', version: 1, kit})), RangeError);
  assert.throws(() => parseKitFileText(JSON.stringify({format: DRUM_KIT_FILE_FORMAT, version: 3, kit})), RangeError);
  assert.throws(() => parseKitFileText(JSON.stringify({format: DRUM_KIT_FILE_FORMAT, version: 1, kit: {...kit, sids: []}})), RangeError);
  assert.throws(() => parseKitFileText(JSON.stringify({format: DRUM_KIT_FILE_FORMAT, version: 1, kit: null})), TypeError);
});

test('mergeImportedKits replaces by name, keeping the stored id', () => {
  const stored = userKit('Shared');
  const incoming = userKit('shared', FACTORY_DRUM_KITS[2]);
  const result = mergeImportedKits([stored], [incoming]);
  assert.equal(result.kits.length, 1);
  assert.equal(result.kits[0].id, stored.id);
  assert.deepEqual(result.kits[0].lanes, incoming.lanes);
  assert.deepEqual(result.replaced, ['shared']);
});

test('mergeImportedKits renames a factory name clash to "(imported)", then "(imported 2)"', () => {
  const first = mergeImportedKits([], [{...userKit('x'), name: 'Electro'}]);
  assert.deepEqual(first.renamed, ['Electro (imported)']);
  const second = mergeImportedKits(first.kits, [{...userKit('y'), name: 'Electro'}]);
  assert.deepEqual(second.renamed, ['Electro (imported 2)']);
  assert.equal(second.kits.length, 2);
  assert.doesNotThrow(() => checkKitNames(second.kits));
});

test('mergeImportedKits refuses a result over 50 kits', () => {
  const existing = Array.from({length: MAX_USER_DRUM_KITS}, (_, i) => userKit('Kit ' + i));
  assert.throws(() => mergeImportedKits(existing, [userKit('One more')]), RangeError);
  assert.equal(mergeImportedKits(existing, [userKit('kit 3')]).kits.length, MAX_USER_DRUM_KITS);
});

test('kitFromCurrent holds the Drums chain when given, and it survives storage and a kit file', () => {
  const fx = defaultFxChain();
  fx.distortion.enabled = true;
  const kit = kitFromCurrent({id: newUserKitId(), name: 'With effects', ...currentFrom(FACTORY_DRUM_KITS[0]), fx});
  assert.equal(kit.fx.distortion.enabled, true);
  const storage = memoryStorage();
  writeUserKits(storage, [kit]);
  assert.deepEqual(readUserKits(storage)[0].fx, kit.fx);
  assert.deepEqual(parseKitFileText(serializeKitFile(kit)).kits[0].fx, kit.fx);
  const plain = kitFromCurrent({id: newUserKitId(), name: 'No effects', ...currentFrom(FACTORY_DRUM_KITS[0])});
  assert.equal('fx' in plain, false);
  assert.equal('fx' in parseKitFileText(serializeKitFile(plain)).kits[0], false);
});

test('a kit keeps a second delay through storage and a file (agents/fx-slot-picker-plan.md, P2)', () => {
  const fx = {...defaultFxChain(), order: ['distortion', 'delay2', 'delay', 'eq', 'compressor', 'limiter'], delay2: {enabled: true, sync: false, timeMs: 250}};
  const kit = kitFromCurrent({id: newUserKitId(), name: 'Two delays', ...currentFrom(FACTORY_DRUM_KITS[0]), fx});
  assert.equal(kit.fx.delay2.timeMs, 250);
  const storage = memoryStorage();
  writeUserKits(storage, [kit]);
  assert.deepEqual(readUserKits(storage)[0].fx, kit.fx);
  assert.deepEqual(parseKitFileText(serializeKitFile(kit)).kits[0].fx, kit.fx);
});

// Level retune (agents/level-retune-plan.md, L2.4): version 1 banks and files hold Drums trims
// on the old scale, 18.5 dB higher.
test('a version 1 bank reads with its Drums trims 18.5 dB lower and is stored as version 2', () => {
  const kit = {...userKit('Old'), trim: 27};
  const storage = memoryStorage({[USER_DRUM_KIT_STORAGE_KEY]: JSON.stringify({version: 1, kits: [kit]})});
  assert.equal(readUserKits(storage)[0].trim, 8.5);
  const stored = JSON.parse(storage.items.get(USER_DRUM_KIT_STORAGE_KEY));
  assert.equal(stored.version, 2);
  assert.equal(stored.kits[0].trim, 8.5);
  assert.equal(readUserKits(storage)[0].trim, 8.5, 'a second read does not lower it again');
  assert.equal(storage.writes.length, 1);
});

test('a version 2 bank keeps its trims; a version 1 kit file is lowered, a version 2 file is not', () => {
  const kit = {...userKit('New'), trim: 8.5};
  const storage = memoryStorage({[USER_DRUM_KIT_STORAGE_KEY]: storedBank([kit])});
  assert.equal(readUserKits(storage)[0].trim, 8.5);
  assert.equal(storage.writes.length, 0);
  const file = version => JSON.stringify({format: DRUM_KIT_FILE_FORMAT, version, kit: {...kit, trim: 27}});
  assert.equal(parseKitFileText(file(1)).kits[0].trim, 8.5);
  assert.equal(parseKitFileText(file(2)).kits[0].trim, 27);
  assert.equal(JSON.parse(serializeKitFile(kit)).version, 2);
  const bank = JSON.stringify({format: DRUM_KIT_BANK_FORMAT, version: 1, kits: [{...kit, trim: 27}]});
  assert.equal(parseKitFileText(bank).kits[0].trim, 8.5);
});
