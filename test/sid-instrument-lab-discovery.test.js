import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverSidInstruments, createSidInstrumentExcerpt } from '../src/features/sid-instrument-lab/discover-instruments.js';

function fixture() {
  const writes = [
    [1, 23, 0x81], [2, 24, 0x1f], [3, 5, 0x05], [4, 6, 0xa4],
    [6, 0, 0x34], [7, 24, 0x1e], [7, 4, 0x21], [7, 24, 0x1f], [10, 4, 0x20],
    [11, 22, 0x32], [15, 0, 0x42], [16, 4, 0x21], [21, 4, 0x20],
    [22, 5, 0x16], [24, 4, 0x21], [27, 4, 0x20],
    [28, 5, 0x05], [30, 4, 0x21],
  ];
  return {
    source: { title: 'Test', subtune: 1 },
    completion: { clock: 'PAL', clockHz: 985248, elapsedCycles: 32 },
    events: writes.map(([cycle, register, value]) => ({ cycle, chip: 0, register, value })),
  };
}

test('groups recurring timbres across pitch while excluding incomplete and one-off notes', () => {
  const groups = discoverSidInstruments(fixture());
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].waveform, 'Saw');
  assert.equal(groups[0].representative.voice, 1);
});

test('reconstruction preserves filter order, adds gate-off and stops at the following note', () => {
  const trace = fixture();
  const excerpt = createSidInstrumentExcerpt(trace, discoverSidInstruments(trace)[0], 8580);
  assert.equal(excerpt.sourceEndCycle, 16);
  assert.equal(excerpt.instrument.model, 8580);
  assert.equal(excerpt.events.find(event => event.register === 24).value, 0x1e);
  const gateOn = excerpt.events.findIndex(event => event.register === 4 && event.value & 1);
  assert.deepEqual(excerpt.events.slice(gateOn).map(({ cycle, register, value }) => [cycle, register, value]),
    [[44, 4, 0x21], [44, 24, 0x1f], [47, 4, 0x20], [48, 22, 0x32], [52, 0, 0x42]]);
  assert.equal(excerpt.completion.elapsedCycles, 53);
});

test('takes the waveform from the frame after a gate-only note start', () => {
  const note = start => [[start, 4, 0x01], [start + 19656, 2, 0x66], [start + 19656, 4, 0x41],
    [start + 19700, 3, 0x09], [start + 39312, 4, 0x40]];
  const events = [...note(100), ...note(100000)].map(([cycle, register, value]) => ({ cycle, chip: 0, register, value }));
  const [group] = discoverSidInstruments({ events, completion: { elapsedCycles: 200000 } });
  assert.equal(group.waveform, 'Pulse');
  assert.equal(group.count, 2);
  assert.deepEqual(group.representative.soundingRegisters.slice(2, 5), [0x66, 0x09, 0x41]);
  assert.equal(group.representative.initialRegisters[4], 0x01);
});
