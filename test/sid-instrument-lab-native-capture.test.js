import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSidLabToneFixture } from './fixtures/sid-lab-tone.js';
import { assertToneFixtureWrites } from './fixtures/sid-lab-expected-writes.js';
import { captureSidRegisters } from '../src/features/sid-instrument-lab/capture-sid-registers.js';
import { createProcessSidBackend } from '../scripts/sid-lab-process-backend.mjs';

const captureBinary = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'sid-lab-capture');

let binaryReady = false;
try {
  await access(captureBinary);
  binaryReady = true;
} catch {
  binaryReady = false;
}

test('native libsidplayfp capture preserves fixture SID write order', {
  skip: binaryReady ? false : 'Run scripts/build-sid-lab-capture.sh to enable',
}, async () => {
  const backend = createProcessSidBackend(captureBinary, { timeoutMs: 30_000 });
  const envelope = await captureSidRegisters(backend, createSidLabToneFixture(), {
    subtune: 1,
    maxCycles: 500_000,
  });
  assert.equal(envelope.schemaVersion, 1);
  assert.equal(envelope.timebase, 'c64-cycles');
  assert.equal(assertToneFixtureWrites(envelope.events), true);
  const cycles = envelope.events.map(event => event.cycle);
  for (let i = 1; i < cycles.length; i++)
    assert.ok(cycles[i] >= cycles[i - 1], 'cycle timestamps should be monotonic');
});

const wasmPath = new URL('../dist/residfp.wasm', import.meta.url);
let wasmReady = false;
try { await access(wasmPath); wasmReady = true; } catch { /* Optional local artifact. */ }

test('native 6510 capture renders a nonconstant PCM WAV through real reSIDfp', {
  skip: !binaryReady || !wasmReady ? 'Build both native capture and reSIDfp WASM' : false,
}, async () => {
  const { renderSidTraceWav } = await import('../src/features/sid-instrument-lab/render-trace-wav.js');
  const backend = createProcessSidBackend(captureBinary, { timeoutMs: 30_000 });
  const trace = await captureSidRegisters(backend, createSidLabToneFixture(), {
    subtune: 1, maxCycles: 500_000,
  });
  assertToneFixtureWrites(trace.events);
  const result = await renderSidTraceWav(await readFile(wasmPath), trace.events, {
    endCycle: trace.maxCycles, voice: 1, sampleRate: 48000,
  });
  assert.equal(result.frames, Math.ceil(500_000 * 48000 / 985248));
  const wav = new DataView(result.wav.buffer, result.wav.byteOffset, result.wav.byteLength);
  assert.equal(wav.getUint32(40, true), result.frames * 2);
  let min = 32767, max = -32768;
  for (let i = 44; i < result.wav.byteLength; i += 2) {
    const sample = wav.getInt16(i, true);
    min = Math.min(min, sample);
    max = Math.max(max, sample);
  }
  assert.ok(max - min > 10, 'Expected varying PCM, not silence or a constant DC offset');
});
