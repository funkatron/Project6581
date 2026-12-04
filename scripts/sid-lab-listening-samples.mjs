import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createSidLabToneFixture } from '../test/fixtures/sid-lab-tone.js';
import { captureSidRegisters } from '../src/features/sid-instrument-lab/capture-sid-registers.js';
import { renderSidTraceWav } from '../src/features/sid-instrument-lab/render-trace-wav.js';
import { createProcessSidBackend } from './sid-lab-process-backend.mjs';

const root = new URL('../', import.meta.url);
const out = new URL('dist/sid-lab-listening/', root);
await mkdir(out, { recursive: true });
const sid = createSidLabToneFixture();
const backend = createProcessSidBackend(fileURLToPath(new URL('dist/sid-lab-capture', root)), { timeoutMs: 30000 });
const trace = await captureSidRegisters(backend, sid, { subtune: 1, maxCycles: 985248 * 2 });
const wasm = await readFile(new URL('dist/residfp.wasm', root));
await writeFile(new URL('original-tone.sid', out), sid);
await writeFile(new URL('trace.json', out), JSON.stringify(trace, null, 2));
const report = [];
for (const model of [6581, 8580]) {
  const result = await renderSidTraceWav(wasm, trace.events, { model, voice: 1, endCycle: trace.maxCycles });
  const data = new DataView(result.wav.buffer, result.wav.byteOffset, result.wav.byteLength);
  let min = 32767, max = -32768, sum = 0;
  for (let i = 44; i < data.byteLength; i += 2) {
    const value = data.getInt16(i, true);
    min = Math.min(min, value); max = Math.max(max, value); sum += value * value;
  }
  if (max - min <= 10) throw new Error('Constant or silent PCM for ' + model);
  const file = 'original-tone-' + model + '.wav';
  await writeFile(new URL(file, out), result.wav);
  report.push({ file, model, frames: result.frames, sampleRate: result.sampleRate, min, max, rms: Math.sqrt(sum / result.frames), timing: result.timing });
}
await writeFile(new URL('report.json', out), JSON.stringify({ events: trace.events.length, report }, null, 2));
console.log(JSON.stringify(report, null, 2));
