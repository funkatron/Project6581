import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createSidLabToneFixture } from '../test/fixtures/sid-lab-tone.js';
import { createSidLabMusicFixture } from '../test/fixtures/sid-lab-music.js';
import { captureSidRegisters } from '../src/features/sid-instrument-lab/capture-sid-registers.js';
import { extractSidNoteCandidates } from '../src/features/sid-instrument-lab/extract-note-candidates.js';
import { renderSidTraceWav } from '../src/features/sid-instrument-lab/render-trace-wav.js';
import { createProcessSidBackend } from './sid-lab-process-backend.mjs';

const root = new URL('../', import.meta.url);
const out = new URL('dist/sid-lab-listening/', root);
await mkdir(out, { recursive: true });
const backend = createProcessSidBackend(fileURLToPath(new URL('dist/sid-lab-capture', root)), { timeoutMs: 30000 });
const wasm = await readFile(new URL('dist/residfp.wasm', root));

async function record(stem, sid, maxCycles, traceFile) {
  const trace = await captureSidRegisters(backend, sid, { subtune: 1, maxCycles });
  if (trace.completion?.reason !== 'cycle-budget') throw new Error(`${stem} did not reach its cycle budget`);
  await writeFile(new URL(`${stem}.sid`, out), sid);
  await writeFile(new URL(traceFile, out), JSON.stringify(trace, null, 2));
  return trace;
}

async function renderTake(file, trace, model, voice) {
  const { elapsedCycles, clock } = trace.completion;
  const result = await renderSidTraceWav(wasm, trace.events, { model, voice, endCycle: elapsedCycles, clock });
  const data = new DataView(result.wav.buffer, result.wav.byteOffset, result.wav.byteLength);
  let min = 32767;
  let max = -32768;
  let squares = 0;
  let sum = 0;
  let railSamples = 0;
  for (let i = 44; i < data.byteLength; i += 2) {
    const value = data.getInt16(i, true);
    min = Math.min(min, value);
    max = Math.max(max, value);
    squares += value * value;
    sum += value;
    if (value === -32768 || value === 32767) railSamples++;
  }
  if (max - min <= 10) throw new Error(`Constant or silent PCM in ${file}`);
  await writeFile(new URL(file, out), result.wav);
  return {
    file, model, voice, frames: result.frames, sampleRate: result.sampleRate,
    min, max, rms: Math.sqrt(squares / result.frames), dcOffset: sum / result.frames, railSamples,
    timing: result.timing, sha256: createHash('sha256').update(result.wav).digest('hex'),
  };
}

const tone = await record('original-tone', createSidLabToneFixture(), 985248 * 2, 'trace.json');
const music = await record('original-music', createSidLabMusicFixture(), 985248 * 5, 'music-trace.json');
const notes = extractSidNoteCandidates(music.events, { endCycle: music.completion.elapsedCycles });
await writeFile(new URL('music-notes.json', out), JSON.stringify(notes, null, 2));

const report = [];
const takes = [];
for (const model of [6581, 8580]) {
  report.push(await renderTake(`original-tone-${model}.wav`, tone, model, 1));
  for (const voice of [null, 1, 2, 3]) {
    const part = voice === null ? 'full' : `voice-${voice}`;
    takes.push(await renderTake(`original-music-${model}-${part}.wav`, music, model, voice));
  }
}
const output = {
  events: tone.events.length,
  report,
  music: { events: music.events.length, notes: notes.notes.length, completion: music.completion, takes },
};
await writeFile(new URL('report.json', out), JSON.stringify(output, null, 2));
console.log(JSON.stringify(output, null, 2));
