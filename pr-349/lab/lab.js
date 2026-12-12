import { captureSidRegisters, MAX_SID_BYTES } from '../src/features/sid-instrument-lab/capture-sid-registers.js?v=0.105.1+20261212T123642685Z';
import { createWorkerSidBackend } from '../src/features/sid-instrument-lab/capture-worker-backend.js?v=0.105.1+20261212T123642685Z';
import { parseSidHeader } from '../src/features/sid-instrument-lab/parse-sid-header.js?v=0.105.1+20261212T123642685Z';

import { discoverSidInstruments, createSidInstrumentExcerpt, excerptPitchNote } from '../src/features/sid-instrument-lab/discover-instruments.js?v=0.105.1+20261212T123642685Z';

import { exportSidInstrumentPreset } from '../src/features/sid-instrument-lab/export-instrument-preset.js?v=0.105.1+20261212T123642685Z';

import { mountReadout } from '../src/ui2/readout.js?v=0.105.1+20261212T123642685Z';
import { openHelp } from '../src/ui-help-dialog.js?v=0.105.1+20261212T123642685Z';
import { decodePcmWav } from '../src/lab-audition-keyboard.js?v=0.105.1+20261212T123642685Z';

const byId = id => document.getElementById(id);
const file = byId('file');
const labPanel = byId('labPanel');
const song = byId('song');
const model = byId('model');
const play = byId('play');
const stop = byId('stop');
const status = byId('status');
const elapsed = byId('elapsed');
const save = byId('save');
const discover = byId('discover');
const instrument = byId('instrument');
const auditionNote = byId('audition-note');
let selectedCandidate;
let keyboardAudition = false;
const hearSource = byId('hear-source');
const saveRegisters = byId('save-registers');
const savePreset = byId('save-preset');
const backend = createWorkerSidBackend();
const maxCycles = 20 * 985248;
const SYNTH_CHIP_LEVEL = 10 ** (18 / 20) / (6 * Math.SQRT2); // with the synth's +18 dB bus gain
const renderUrl = new URL('../src/features/sid-instrument-lab/audition-render-worker.js?v=0.105.1+20261212T123642685Z', import.meta.url);
let bytes;
let metadata;
let cachedTrace;
let job;
let context;
let playing;
let fileRevision = 0;
let wavUrl;
let animation;
let instruments = [];
let selectedExcerpt;
let registerUrl;
let presetUrl;
let auditionKind = 'tune';
let applying = false;
let activePreset;

// Picker fields over the Lab selects (integrated Studio page only).
let readouts = [];

function setMessage(message) {
  status.textContent = message;
  for (const readout of readouts) readout.refresh();
  play.disabled = !bytes || Boolean(job || playing);
  stop.disabled = !job && !playing;
  discover.disabled = !bytes || Boolean(job);
  auditionNote.disabled = !selectedExcerpt || Boolean(job);
  hearSource.disabled = !selectedExcerpt || Boolean(job);
  if (labPanel) byId('labApply').disabled = !presetUrl || Boolean(job) || applying;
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

function clipName(subtune, label) {
  return (metadata.title || 'sid-audio').replace(/[^a-z0-9_-]+/gi, '-') +
    '-subtune-' + subtune + '-' + label;
}

function selectInstrument() {
  if (registerUrl) URL.revokeObjectURL(registerUrl);
  registerUrl = undefined;
  if (presetUrl) URL.revokeObjectURL(presetUrl);
  presetUrl = undefined;
  savePreset.removeAttribute('href');
  savePreset.setAttribute('aria-disabled', 'true');
  selectedExcerpt = undefined;
  selectedCandidate = undefined;
  activePreset = undefined;
  saveRegisters.removeAttribute('href');
  saveRegisters.setAttribute('aria-disabled', 'true');
  const candidate = instrument.value === '' ? null : instruments[Number(instrument.value)];
  if (!candidate) { if (labPanel) renderSelection(); return; }
  selectedExcerpt = createSidInstrumentExcerpt(cachedTrace.trace, candidate, Number(model.value));
  selectedCandidate = candidate;
  if (keyboardAudition) void sendKeyboardSample();
  registerUrl = URL.createObjectURL(new Blob([JSON.stringify(selectedExcerpt, null, 2)], {
    type: 'application/json',
  }));
  saveRegisters.href = registerUrl;
  saveRegisters.download = clipName(Number(song.value), 'instrument-' + (Number(instrument.value) + 1)) + '.json';
  saveRegisters.setAttribute('aria-disabled', 'false');

  const number = Number(instrument.value) + 1;
  const label = ' · ' + song.value + '.' + number + ' · ' + model.value;
  const title = (metadata.title || 'SID Audio Lab').replace(/[\u0000-\u001f\u007f]/g, ' ').trim() || 'SID Audio Lab';
  const name = title.slice(0, 64 - label.length) + label;
  const preset = exportSidInstrumentPreset(candidate, { name, model: Number(model.value) });
  if (preset) {
    activePreset = JSON.parse(preset).preset;
    presetUrl = URL.createObjectURL(new Blob([preset], { type: 'application/json' }));
    savePreset.href = presetUrl;
    savePreset.download = clipName(Number(song.value), 'instrument-' + number + '-' + model.value) + '.project6581.json';
    savePreset.setAttribute('aria-disabled', 'false');
  }
  if (labPanel) renderSelection(candidate);
}

function resetInstruments() {
  instruments = [];
  instrument.replaceChildren(new globalThis.Option('—', ''));
  instrument.disabled = true;
  selectInstrument();
}

async function getTrace(subtune, pending) {
  if (cachedTrace?.subtune === subtune) return cachedTrace.trace;
  setMessage('Capturing subtune ' + subtune + '…');
  const trace = await captureSidRegisters(backend, bytes, { subtune, maxCycles, signal: pending.signal });
  if (job !== pending) return null;
  if (trace.completion.clock !== 'PAL') throw new Error('This preview plays PAL tunes. This subtune uses NTSC.');
  if (trace.completion.truncated) throw new Error('Capture ended early (' + trace.completion.reason + ').');
  cachedTrace = { subtune, trace };
  return trace;
}

async function findInstruments() {
  if (!bytes) return;
  stopPlayback();
  clearWav();
  resetInstruments();
  auditionKind = 'analysis';
  const pending = new AbortController();
  job = pending;
  setMessage('Finding recurring sounds…');
  try {
    const trace = await getTrace(Number(song.value), pending);
    if (!trace || job !== pending) return;
    instruments = discoverSidInstruments(trace);
    instrument.replaceChildren(...instruments.map(({ representative, waveform, count }, i) =>
      new globalThis.Option('Voice ' + representative.voice + ' · ' + waveform + ' · ' + count + ' notes', String(i))));
    instrument.disabled = !instruments.length;
    if (!instruments.length) instrument.add(new globalThis.Option('—', ''));
    selectInstrument();
    job = undefined;
    setMessage(instruments.length
      ? 'Found ' + instruments.length + ' recurring sounds.'
      : 'No recurring sounds found in the captured passage.');
  } catch (error) {
    if (job === pending) stopPlayback(error.message || 'Instrument analysis failed.');
  }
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

async function startPlayback(offset = 0, kind = 'tune') {
  if (!bytes) return;
  stopPlayback();
  clearWav();
  auditionKind = kind;
  const excerpt = selectedExcerpt;
  const pending = new AbortController();
  job = pending;
  setMessage('Preparing audio…');
  const subtune = Number(song.value);
  const voice = Number(labPanel ? byId('labVoice').value : document.querySelector('input[name=voice]:checked').value) || null;
  try {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    context ??= new Context();
    // Resume while handling the original tap, before waiting on either worker.
    await context.resume();
    if (job !== pending) return;
    const trace = kind === 'note' ? excerpt : await getTrace(subtune, pending);
    if (!trace || job !== pending) return;
    setMessage(kind === 'note' ? 'Rendering the instrument…' : 'Rendering ' + (voice ? 'voice ' + voice : 'the full chip') + '…');
    const wav = await renderWav(trace, kind === 'note' ? excerpt.instrument.voice : kind === 'source' ? null : voice, pending.signal);
    if (job !== pending) return;
    const clip = new Blob([wav], { type: 'audio/wav' });
    const audio = await context.decodeAudioData(wav.buffer);
    if (job !== pending) return;
    const source = context.createBufferSource();
    source.buffer = audio;
    // Play at the synth's level: the render restores a full chip; the synth mixes each chip
    // at 1/(6·√2) (render-residfp-offline.js) and then adds 18 dB (residfp-worklet.js).
    const level = context.createGain();
    level.gain.value = SYNTH_CHIP_LEVEL;
    source.connect(level).connect(context.destination);
    const start = offset < audio.duration ? offset : 0;
    source.start(0, start);
    playing = { source, startedAt: context.currentTime - start };
    source.onended = () => {
      if (playing?.source !== source) return;
      source.disconnect();
      level.disconnect();
      playing = undefined;
      stopPlayback('Playback finished.');
    };
    job = undefined;
    wavUrl = URL.createObjectURL(clip);
    save.href = wavUrl;
    const label = kind === 'note' ? 'instrument-' + (Number(instrument.value) + 1)
      : kind === 'source' ? 'source' : voice ? 'voice-' + voice : 'full';
    save.download = clipName(subtune, label) + '.wav';
    save.setAttribute('aria-disabled', 'false');
    setMessage(kind === 'note' ? 'Playing the reconstructed note'
      : kind === 'source' ? 'Playing the note in the tune' : voice ? 'Playing voice ' + voice : 'Playing full chip');
    showPosition();
  } catch (error) {
    if (job === pending) stopPlayback(error.message || 'Playback failed.');
  }
}

async function openFile(selected) {
  if (!selected) return;
  const revision = ++fileRevision;
  bytes = undefined;
  metadata = undefined;
  cachedTrace = undefined;
  if (keyboardAudition) setKeyboardAudition(false);
  resetInstruments();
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
    if (labPanel) byId('title').textContent = info.title || selected.name;
    song.replaceChildren(...Array.from({ length: info.songs }, (_, i) => new Option(String(i + 1))));
    song.value = String(info.startSong);
    song.disabled = false;
    const declaredModel = (info.flags >> 4) & 3;
    if (declaredModel === 1 || declaredModel === 2) model.value = declaredModel === 1 ? '6581' : '8580';
    setMessage('Ready to play.');
  } catch (error) {
    if (revision === fileRevision) setMessage(error.message || 'SID file could not be read.');
  }
}
file.addEventListener('change', () => {
  void openFile(file.files[0]);
  file.value = '';
});

function selectionChanged(preservePosition) {
  if (playing || (job && auditionKind !== 'analysis')) {
    void startPlayback(preservePosition && auditionKind === 'tune' ? position() : 0);
  }
  else { clearWav(); if (bytes) setMessage('Ready to play.'); }
}

play.addEventListener('click', () => { void startPlayback(); });
stop.addEventListener('click', () => stopPlayback());
song.addEventListener('change', () => {
  if (auditionKind !== 'tune') stopPlayback();
  resetInstruments();
  selectionChanged(false);
});
model.addEventListener('change', () => {
  if (auditionKind === 'note') stopPlayback();
  selectInstrument();
  selectionChanged(true);
});
discover.addEventListener('click', () => { void findInstruments(); });
instrument.addEventListener('change', () => {
  if (auditionKind === 'note' || auditionKind === 'source') {
    stopPlayback();
    clearWav();
  }
  selectInstrument();
  setMessage('Instrument selected.');
});
// Audition is a toggle: while on, the keyboard plays a rendering of this sound (the same
// exact render as before, not the live synth chips), transposed to the key pressed.
let keyboardJob;
async function sendKeyboardSample() {
  if (!labPanel) return;
  keyboardJob?.abort();
  const send = sample => labPanel.dispatchEvent(new CustomEvent('lab-keyboard', { detail: { sample } }));
  if (!keyboardAudition || !selectedCandidate || !cachedTrace) { send(null); return; }
  const job = keyboardJob = new AbortController();
  setMessage('Rendering the sound for the keyboard…');
  try {
    const excerpt = createSidInstrumentExcerpt(cachedTrace.trace, selectedCandidate, Number(model.value), { tailSeconds: 3 });
    const wav = await renderWav(excerpt, excerpt.instrument.voice, job.signal);
    const { pcm, sampleRate } = decodePcmWav(wav);
    if (job.signal.aborted) return;
    send({ pcm, sampleRate, note: excerptPitchNote(excerpt), level: SYNTH_CHIP_LEVEL });
    setMessage('The keyboard plays this sound as a recording; the synth chips are off.');
  } catch (error) {
    if (job.signal.aborted) return;
    setKeyboardAudition(false);
    setMessage(error.message || 'Could not render the sound for the keyboard.');
  }
}
function setKeyboardAudition(on) {
  keyboardAudition = on;
  auditionNote.setAttribute('aria-pressed', String(on));
  void sendKeyboardSample();
}
auditionNote.setAttribute('aria-pressed', 'false');
auditionNote.addEventListener('click', () => {
  if (!labPanel) { void startPlayback(0, 'note'); return; }
  setKeyboardAudition(!keyboardAudition);
});
hearSource.addEventListener('click', () => {
  void startPlayback(selectedExcerpt.sourceStartCycle / selectedExcerpt.completion.clockHz, 'source');
});
for (const radio of document.querySelectorAll('input[name=voice]')) {
  radio.addEventListener('change', () => selectionChanged(true));
}
globalThis.addEventListener('pagehide', () => stopPlayback(bytes ? 'Ready to play.' : 'Open a PAL PSID file to audition it.'));

function renderSelection(candidate) {
  const results = byId('labResults');
  if (results.childElementCount !== instruments.length || !instruments.length) {
    if (instruments.length) results.replaceChildren(...instruments.map((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'row';
      const voice = document.createElement('strong');
      voice.textContent = 'Voice ' + item.representative.voice;
      const waveform = document.createElement('span');
      waveform.textContent = item.waveform;
      const count = document.createElement('span');
      count.className = 'num';
      count.textContent = item.count;
      button.append(voice, waveform, count);
      button.addEventListener('click', () => {
        instrument.value = String(index);
        instrument.dispatchEvent(new Event('change'));
      });
      return button;
    }));
    else {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Find instruments to list recurring sounds.';
      results.replaceChildren(empty);
    }
  }
  for (const [index, row] of Array.from(results.children).entries()) {
    row.setAttribute('aria-pressed', String(String(index) === instrument.value));
  }
  byId('labSelection').textContent = candidate
    ? 'Voice ' + candidate.representative.voice + ' · ' + candidate.waveform : 'No instrument selected';
  const voice = activePreset?.settings.sound.engines[0].voice;
  byId('labAdsr').textContent = voice
    // The SID's decay and release run 3× slower than attack for the same setting.
    ? `A ${Math.round(voice.attack*1000)} ms　D ${Math.round(voice.decay*3000)} ms　S ${Math.round(voice.sustain*100)}%　R ${Math.round(voice.release*3000)} ms`
    : 'A —　D —　S —　R —';
  const { vibrato, glide } = candidate?.pitchModulation ?? {};
  const extras = [
    vibrato && `Vib ±${vibrato.depth} ct ${vibrato.rate.toFixed(1)} Hz${vibrato.delay ? ' after ' + vibrato.delay + ' ms' : ''}`,
    glide && `Glide ${glide.ms} ms`,
  ].filter(Boolean);
  if (extras.length) byId('labAdsr').textContent += '　' + extras.join('　');
  const sustainY = voice ? 94 - voice.sustain * 86 : 94;
  byId('labEnvelope').setAttribute('points', voice ? `0,94 88,8 177,${sustainY} 315,${sustainY} 449,94` : '');
}

if (labPanel) {
  readouts = [song, model, byId('labVoice')].map(select =>
    mountReadout(select, { name: select.getAttribute('aria-label') }));
  for (const button of labPanel.querySelectorAll('[data-help]')) {
    button.addEventListener('click', () => openHelp(button.dataset.help));
  }
  byId('labOpen').addEventListener('click', () => file.click());
  byId('labDemo').addEventListener('click', async () => {
    const demo = byId('labDemo');
    const revision = fileRevision;
    demo.disabled = true;
    try {
      const response = await fetch(new URL('../fixtures/original-music.sid', import.meta.url));
      if (!response.ok) throw new Error('Demo SID could not be loaded.');
      const data = await response.blob();
      if (fileRevision === revision) await openFile(new File([data], 'original-music.sid'));
    } catch (error) {
      if (fileRevision === revision) setMessage(error.message || 'Demo SID could not be loaded.');
    } finally {
      demo.disabled = false;
    }
  });
  byId('labVoice').addEventListener('change', () => selectionChanged(true));
  byId('labExport').addEventListener('click', () => byId('labExports').showModal());
  const panelObserver = new MutationObserver(() => {
    if (labPanel.hidden && (playing || job)) stopPlayback();
  });
  panelObserver.observe(labPanel, { attributes: true, attributeFilter: ['hidden'] });
  byId('labApply').addEventListener('click', async () => {
    if (!activePreset || applying) return;
    applying = true;
    stopPlayback('Loading patch…');
    try {
      const loaded = await new Promise((resolve, reject) => {
        labPanel.dispatchEvent(new CustomEvent('lab-apply-preset', { detail: { preset: activePreset, resolve, reject } }));
      });
      setMessage(loaded ? 'Patch loaded. Use the keyboard to play it.' : 'Patch load cancelled.');
      if (loaded) byId('tabVoice').click();
    } catch (error) {
      setMessage(error.message || 'Could not load patch.');
    } finally {
      applying = false;
      byId('labApply').disabled = !activePreset || Boolean(job);
    }
  });
}
