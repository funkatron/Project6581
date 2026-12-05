import { captureSidRegisters, MAX_SID_BYTES } from '../src/features/sid-instrument-lab/capture-sid-registers.js?v=__BUILD_ID__';
import { createWorkerSidBackend } from '../src/features/sid-instrument-lab/capture-worker-backend.js?v=__BUILD_ID__';
import { parseSidHeader } from '../src/features/sid-instrument-lab/parse-sid-header.js?v=__BUILD_ID__';

const byId = id => document.getElementById(id);
const file = byId('file');
const song = byId('song');
const model = byId('model');
const play = byId('play');
const stop = byId('stop');
const status = byId('status');
const elapsed = byId('elapsed');
const save = byId('save');
const backend = createWorkerSidBackend();
const maxCycles = 20 * 985248;
const renderUrl = new URL('../src/features/sid-instrument-lab/audition-render-worker.js?v=__BUILD_ID__', import.meta.url);
let bytes;
let metadata;
let cachedTrace;
let job;
let context;
let playing;
let fileRevision = 0;
let wavUrl;
let animation;

function setMessage(message) {
  status.textContent = message;
  play.disabled = !bytes || Boolean(job || playing);
  stop.disabled = !job && !playing;
}

function position() {
  return playing ? Math.min(playing.source.buffer.duration, context.currentTime - playing.startedAt) : 0;
}

function showPosition() {
  const label = position().toFixed(1) + ' s';
  if (elapsed.value !== label) elapsed.value = label;
  if (playing) animation = requestAnimationFrame(showPosition);
}

function stopPlayback(message = 'Ready to play.') {
  job?.abort();
  job = undefined;
  if (playing) {
    const { source } = playing;
    playing = undefined;
    source.onended = null;
    source.stop();
    source.disconnect();
  }
  cancelAnimationFrame(animation);
  showPosition();
  setMessage(message);
}

function clearWav() {
  if (wavUrl) URL.revokeObjectURL(wavUrl);
  wavUrl = undefined;
  save.removeAttribute('href');
  save.setAttribute('aria-disabled', 'true');
}

function renderWav(trace, voice, signal) {
  return new Promise((resolve, reject) => {
    const worker = new globalThis.Worker(renderUrl, { type: 'module', name: 'sid-lab-audition' });
    const timer = setTimeout(() => finish(new Error('SID audio rendering timed out')), 30_000);
    const onAbort = () => finish(signal.reason);
    function finish(error, wav) {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
      if (error) reject(error);
      else resolve(wav);
    }
    signal.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = ({ data }) => {
      if (data.wav instanceof Uint8Array) finish(null, data.wav);
      else finish(new Error(data.error || 'SID audio rendering failed'));
    };
    worker.onerror = ({ message }) => finish(new Error(message || 'SID audio worker failed'));
    worker.onmessageerror = () => finish(new Error('SID audio worker response could not be read'));
    try {
      worker.postMessage({ trace, model: Number(model.value), voice });
    } catch (error) {
      finish(error);
    }
  });
}

async function startPlayback(offset = 0) {
  if (!bytes) return;
  stopPlayback();
  clearWav();
  const pending = new AbortController();
  job = pending;
  setMessage('Preparing audio…');
  const subtune = Number(song.value);
  const voice = Number(document.querySelector('input[name=voice]:checked').value) || null;
  try {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    context ??= new Context();
    // Resume while handling the original tap, before waiting on either worker.
    await context.resume();
    if (job !== pending) return;
    let trace = cachedTrace?.subtune === subtune ? cachedTrace.trace : null;
    if (!trace) {
      setMessage('Capturing subtune ' + subtune + '…');
      trace = await captureSidRegisters(backend, bytes, { subtune, maxCycles, signal: pending.signal });
      if (job !== pending) return;
      if (trace.completion.clock !== 'PAL') throw new Error('This preview plays PAL tunes. This subtune uses NTSC.');
      if (trace.completion.truncated) throw new Error('Capture ended early (' + trace.completion.reason + ').');
      cachedTrace = { subtune, trace };
    }
    setMessage('Rendering ' + (voice ? 'voice ' + voice : 'the full chip') + '…');
    const wav = await renderWav(trace, voice, pending.signal);
    if (job !== pending) return;
    const clip = new Blob([wav], { type: 'audio/wav' });
    const audio = await context.decodeAudioData(wav.buffer);
    if (job !== pending) return;
    const source = context.createBufferSource();
    source.buffer = audio;
    source.connect(context.destination);
    const start = offset < audio.duration ? offset : 0;
    source.start(0, start);
    playing = { source, startedAt: context.currentTime - start };
    source.onended = () => {
      if (playing?.source !== source) return;
      source.disconnect();
      playing = undefined;
      stopPlayback('Playback finished.');
    };
    job = undefined;
    wavUrl = URL.createObjectURL(clip);
    save.href = wavUrl;
    save.download = (metadata.title || 'sid-audio').replace(/[^a-z0-9_-]+/gi, '-') +
      '-subtune-' + subtune + (voice ? '-voice-' + voice : '-full') + '.wav';
    save.setAttribute('aria-disabled', 'false');
    setMessage(voice ? 'Playing voice ' + voice : 'Playing full chip');
    showPosition();
  } catch (error) {
    if (job === pending) stopPlayback(error.message || 'Playback failed.');
  }
}

file.addEventListener('change', async () => {
  const selected = file.files[0];
  if (!selected) return;
  const revision = ++fileRevision;
  bytes = undefined;
  metadata = undefined;
  cachedTrace = undefined;
  clearWav();
  stopPlayback('Reading SID file…');
  song.replaceChildren(new Option('—', ''));
  song.disabled = true;
  for (const field of ['title', 'author', 'released']) byId(field).textContent = '—';
  try {
    if (selected.size > MAX_SID_BYTES) throw new Error('SID file exceeds the 1 MB limit.');
    const input = await selected.arrayBuffer();
    if (revision !== fileRevision) return;
    const info = parseSidHeader(input);
    if (info.format !== 'PSID' || info.sid2AddressByte || info.sid3AddressByte) {
      throw new Error('This preview accepts PSID files for one SID chip.');
    }
    bytes = input;
    metadata = info;
    for (const field of ['title', 'author', 'released']) byId(field).textContent = info[field] || '—';
    song.replaceChildren(...Array.from({ length: info.songs }, (_, i) => new Option(String(i + 1))));
    song.value = String(info.startSong);
    song.disabled = false;
    const declaredModel = (info.flags >> 4) & 3;
    if (declaredModel === 1 || declaredModel === 2) model.value = declaredModel === 1 ? '6581' : '8580';
    setMessage('Ready to play.');
  } catch (error) {
    if (revision === fileRevision) setMessage(error.message || 'SID file could not be read.');
  }
});

function selectionChanged(preservePosition) {
  if (playing || job) void startPlayback(preservePosition ? position() : 0);
  else { clearWav(); if (bytes) setMessage('Ready to play.'); }
}

play.addEventListener('click', () => { void startPlayback(); });
stop.addEventListener('click', () => stopPlayback());
song.addEventListener('change', () => selectionChanged(false));
model.addEventListener('change', () => selectionChanged(true));
for (const radio of document.querySelectorAll('input[name=voice]')) {
  radio.addEventListener('change', () => selectionChanged(true));
}
globalThis.addEventListener('pagehide', () => stopPlayback(bytes ? 'Ready to play.' : 'Open a PAL PSID file to audition it.'));
