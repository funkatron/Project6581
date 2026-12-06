import test from 'node:test';
import assert from 'node:assert/strict';
import { createSidOfflineRenderer } from '../src/features/sid-instrument-lab/render-residfp-offline.js';

function mockWasm({ stem = false } = {}) {
  const writes = [];
  const memory = { buffer: new ArrayBuffer(4096 * 4 + 128) };
  const exports = {
    memory,
    sid_init: () => 1,
    sid_reset: () => writes.push(['reset']),
    sid_write: (register, value) => writes.push([register, value]),
    sid_render: frames => {
      const view = new Int16Array(memory.buffer, 0, frames * 2);
      for (let i = 0; i < frames; i++) {
        view[i * 2] = 100;
        view[i * 2 + 1] = 300;
      }
      return frames;
    },
    sid_pcm_ptr: () => 0,
  };
  if (stem) {
    exports.sid_set_chip_mute = (chip, mute) => writes.push(['mute', chip, mute]);
    exports.sid_keys_pcm_ptr = () => {
      const pcm = new Float32Array(memory.buffer, 0, 4);
      pcm.set([3000, -3000].flatMap(sample => Array(2).fill(sample / (6 * Math.SQRT2 * 32768))));
      return 0;
    };
  }
  return { instantiate: async () => ({ instance: { exports } }), writes };
}
const event = (cycle, register, value, chip = 0) => ({ cycle, register, value, chip });

test('headless renderer reuses SID register writes and converts stereo PCM to mono', async () => {
  const wasm = mockWasm();
  const renderer = await createSidOfflineRenderer(new Uint8Array(), {
    sampleRate: 48000, instantiate: wasm.instantiate,
  });
  const result = renderer.render([event(0, 4, 0x21), event(985248, 4, 0x20)], {
    endCycle: 985248,
  });
  assert.equal(result.pcm.length, 48000);
  assert.equal(result.pcm[0], 200);
  assert.ok(wasm.writes.some(write => write[0] === 4 && write[1] === 0x21));
  assert.equal(result.timing, 'sample-quantized');
});

test('isolated rendering recovers the selected chip level before PCM quantization', async () => {
  const wasm = mockWasm({ stem: true });
  const renderer = await createSidOfflineRenderer(new Uint8Array(), { instantiate: wasm.instantiate });
  const result = renderer.render([event(0, 24, 15, 2)], { chip: 2, endCycle: 41 });
  assert.deepEqual(Array.from(result.pcm), [3000, -3000]);
  assert.deepEqual(wasm.writes.filter(([command]) => command === 'mute'), [
    ['mute', 0, 1], ['mute', 1, 1], ['mute', 2, 0],
    ['mute', 3, 1], ['mute', 4, 1], ['mute', 5, 1],
  ]);
});

test('cycle bridge keeps writes one cycle apart and preserves same-cycle order', async () => {
  const operations = [];
  const memory = { buffer: new ArrayBuffer(8) };
  const exports = {
    memory,
    sid_lab_init: () => { operations.push(['init']); return 1; },
    sid_lab_pcm_ptr: () => 0,
    sid_lab_write: (...args) => operations.push(['write', ...args]),
    sid_lab_clock: cycles => {
      operations.push(['clock', cycles]);
      return 0;
    },
  };
  const renderer = await createSidOfflineRenderer(new Uint8Array(), {
    instantiate: async () => ({ exports }),
  });
  const result = renderer.render([
    event(1, 24, 12, 1),
    event(2, 24, 9, 1),
    event(2, 4, 0x21, 1),
    event(3, 24, 0),
  ], { chip: 1, endCycle: 4100 });
  assert.equal(result.timing, 'cycle-timed');
  // Settling first: the first volume, then half a PAL second of silent clocking in 4096-cycle blocks.
  const settle = [['write', 24, 12]];
  for (let left = 492624; left > 0; left -= 4096) settle.push(['clock', Math.min(4096, left)]);
  assert.deepEqual(operations, [
    ['init'], ...settle, ['clock', 1], ['write', 24, 12], ['clock', 1],
    ['write', 24, 9], ['write', 4, 0x21], ['clock', 4096], ['clock', 2],
  ]);
});

test('voice isolation excludes other voice registers but retains filter writes', async () => {
  const wasm = mockWasm();
  const renderer = await createSidOfflineRenderer(new Uint8Array(), { instantiate: wasm.instantiate });
  renderer.render([
    event(0, 4, 0x21),
    event(0, 11, 0x41),
    event(0, 22, 0x7f),
  ], { endCycle: 100, voice: 1 });
  assert.ok(wasm.writes.some(write => write[0] === 4 && write[1] === 0x21));
  assert.ok(!wasm.writes.some(write => write[0] === 11));
  assert.ok(wasm.writes.some(write => write[0] === 22 && write[1] === 0x7f));
});

test('rejects invalid options and excessive durations', async () => {
  const wasm = mockWasm();
  await assert.rejects(createSidOfflineRenderer(new Uint8Array(), {
    model: 1234, instantiate: wasm.instantiate,
  }), /model/);
  const renderer = await createSidOfflineRenderer(new Uint8Array(), { instantiate: wasm.instantiate });
  assert.throws(() => renderer.render([], { endCycle: 985248 * 61 }), /budget/);
  assert.throws(() => renderer.render([], { voice: 4 }), /voice/);
});
