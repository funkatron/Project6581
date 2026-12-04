import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { createSidOfflineRenderer } from '../src/features/sid-instrument-lab/render-residfp-offline.js';

const wasmPath = new URL('../dist/residfp.wasm', import.meta.url);
let hasWasm = false;
try { await access(wasmPath); hasWasm = true; } catch { /* Build artifact optional locally. */ }

test('real reSIDfp WASM renders a PAL tone at the isolated chip level', { skip: !hasWasm && 'dist/residfp.wasm not present; run npm run build:wasm' }, async () => {
  const wasm = await readFile(wasmPath);
  const renderer = await createSidOfflineRenderer(wasm, { sampleRate: 48000, model: 6581 });
  const events = [
    { cycle: 0, chip: 0, register: 0, value: 0x00 },
    { cycle: 0, chip: 0, register: 1, value: 0x20 },
    { cycle: 0, chip: 0, register: 5, value: 0x09 },
    { cycle: 0, chip: 0, register: 6, value: 0xf0 },
    { cycle: 0, chip: 0, register: 24, value: 0x0f },
    { cycle: 0, chip: 0, register: 4, value: 0x21 },
    { cycle: 985248 / 2, chip: 0, register: 4, value: 0x20 },
  ];
  const result = renderer.render(events, { endCycle: 985248 });
  assert.equal(result.pcm.length, 48000);
  const peak = result.pcm.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  assert.ok(peak > 0, 'Expected non-silent reSIDfp audio');

  const module = await WebAssembly.compile(wasm);
  const hasCycleBridge = WebAssembly.Module.exports(module).some(({ name }) => name === 'sid_lab_clock');
  if (process.env.SID_LAB_REQUIRE_CYCLE_WASM === '1') assert.ok(hasCycleBridge, 'Expected the real cycle bridge');
  assert.equal(result.timing, hasCycleBridge ? 'cycle-timed' : 'sample-quantized');
  if (hasCycleBridge) {
    const repeat = renderer.render(events, { endCycle: 985248 }).pcm;
    assert.ok(repeat.every((sample, index) => Math.abs(sample - result.pcm[index]) <= 8),
      'Expected the second render to reproduce the tone within eight PCM counts');
  }

  const createLegacy = withStem => createSidOfflineRenderer(wasm, { instantiate: async () => {
    const imports = {};
    for (const { module: scope, name } of WebAssembly.Module.imports(module)) {
      (imports[scope] ??= {})[name] = () => 0;
    }
    const instance = await WebAssembly.instantiate(module, imports);
    const exports = { ...instance.exports };
    assert.equal(typeof exports.sid_keys_pcm_ptr, 'function');
    if (!withStem) delete exports.sid_keys_pcm_ptr;
    delete exports.sid_lab_clock;
    return { exports };
  } });
  const isolated = (await createLegacy(true)).render(events, { endCycle: 985248 }).pcm;
  const mixed = (await createLegacy(false)).render(events, { endCycle: 985248 }).pcm;
  const isolatedPeak = isolated.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  const mixedPeak = mixed.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  assert.ok(Math.abs(isolatedPeak - mixedPeak * 6 * Math.SQRT2) < 12, 'Expected the known panning and bus gain difference');
});
