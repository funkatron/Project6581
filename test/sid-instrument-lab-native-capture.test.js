import test from 'node:test';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSidLabToneFixture } from './fixtures/sid-lab-tone.js';
import { createSidLabMusicFixture } from './fixtures/sid-lab-music.js';
import { extractSidNoteCandidates } from '../src/features/sid-instrument-lab/extract-note-candidates.js';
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


const needsNative = { skip: !binaryReady && 'Build native capture' };

test('native capture stops at the scheduler budget even without tune writes', needsNative, async () => {
  const sid = createSidLabToneFixture();
  sid[0x7c] = 0x60; // Return immediately from init as well as play.
  const backend = createProcessSidBackend(captureBinary);
  for (const maxCycles of [1, 600_001]) {
    const trace = await captureSidRegisters(backend, sid, { maxCycles });
    const { clockHz, ...completion } = trace.completion;
    assert.deepEqual(completion, {
      reason: 'cycle-budget', elapsedCycles: maxCycles, clock: 'PAL', truncated: false,
    });
    assert.ok(Math.abs(clockHz - 985248) < 1);
    assert.ok(trace.events.length <= 2, 'Only driver initialization should write to SID');
  }
});

test('native capture reports the selected clock and event-limit truncation', needsNative, async () => {
  const sid = createSidLabToneFixture();
  sid[0x77] = 0x08; // NTSC clock flag.
  const backend = createProcessSidBackend(captureBinary);
  const trace = await captureSidRegisters(backend, sid, { maxCycles: 500_000, maxEvents: 2 });
  assert.equal(trace.events.length, 2);
  assert.equal(trace.completion.reason, 'event-limit');
  assert.equal(trace.completion.truncated, true);
  assert.equal(trace.completion.clock, 'NTSC');
  assert.ok(Math.abs(trace.completion.clockHz - 1022727) < 1);
  assert.ok(trace.completion.elapsedCycles < 500_000);
  assert.ok(trace.completion.elapsedCycles >= trace.events.at(-1).cycle);
});

test('native capture rejects malformed Base64 and unsigned budgets', needsNative, () => {
  const sidBase64 = Buffer.from(createSidLabToneFixture()).toString('base64');
  for (const input of [
    { sidBase64: sidBase64.replace(/^[A-Za-z]/, '*') },
    { sidBase64, maxCycles: -1 },
    { sidBase64, maxCycles: 200_000_001 },
    { sidBase64, maxEvents: 1.5 },
    { sidBase64, schemaVersion: 2 },
  ]) {
    const result = spawnSync(captureBinary, { input: JSON.stringify(input), encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid|out of range/);
    assert.equal(result.stdout, '');
  }
});

test('three-voice fixture plays recurring bass, melody, percussion and filter writes', needsNative, async () => {
  const maxCycles = 985248 * 5;
  const backend = createProcessSidBackend(captureBinary);
  const trace = await captureSidRegisters(backend, createSidLabMusicFixture(), { maxCycles });
  assert.equal(trace.completion.elapsedCycles, maxCycles);
  const result = extractSidNoteCandidates(trace.events, { endCycle: maxCycles });
  const [bass, melody, drums] = [1, 2, 3].map(voice => result.notes.filter(note => note.voice === voice));
  assert.ok(bass.length >= 30);
  assert.equal(bass.length, melody.length);
  assert.ok(drums.length >= 22 && drums.length < bass.length);
  assert.ok(drums.every(note => note.initialRegisters[4] === 0x81));
  for (const notes of [bass, melody]) {
    assert.ok(new Set(notes.map(note => (note.initialRegisters[1] << 8) | note.initialRegisters[0])).size >= 5);
    for (let i = 1; i < notes.length; i++) {
      assert.ok(Math.abs(notes[i].startCycle - notes[i - 1].startCycle - 157248) < 100,
        'Expected eight PAL video frames between notes');
    }
  }
  assert.ok(melody.some(note => note.initialRegisters[4] === 0x41));
  assert.ok(melody.some(note => note.initialRegisters[4] === 0x11));
  const filter = result.chipFilterEvents[0].events;
  assert.ok(new Set(filter.filter(event => event.register === 22).map(event => event.value)).size >= 4);
});

test('full-system capture identifies writes to three SID addresses in one I/O bank', needsNative, async () => {
  const sid = new Uint8Array(0x7c + 17);
  sid.set(createSidLabToneFixture().subarray(0, 0x7c));
  sid[5] = 4; // PSID v4.
  sid[0x0d] = 16; // Play RTS at offset 16.
  sid[0x7a] = 0x42; // Second SID at $D420.
  sid[0x7b] = 0x44; // Third SID at $D440.
  sid.set([
    0xa9, 0x0f, 0x8d, 0x18, 0xd4,
    0xa9, 0x0e, 0x8d, 0x38, 0xd4,
    0xa9, 0x0d, 0x8d, 0x58, 0xd4,
    0x60, 0x60,
  ], 0x7c);
  const backend = createProcessSidBackend(captureBinary);
  const trace = await captureSidRegisters(backend, sid, { maxCycles: 100_000 });
  for (const chip of [0, 1, 2]) {
    assert.ok(trace.events.some(event => event.chip === chip && event.register === 0x18 && event.value === 15 - chip));
  }
});
