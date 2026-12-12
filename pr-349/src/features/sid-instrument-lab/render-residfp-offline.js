/**
 * Headless reSIDfp WASM renderer for captured SID register events.
 *
 * No AudioContext/AudioWorklet is involved. Modern builds clock an isolated
 * SID to each register write; older builds replay on the PCM frame grid.
 */
import { validateSidEvents } from './analyze-register-events.js?v=0.105.1+20261212T123642685Z';

const PAL_CLOCK = 985248;
const MAX_SECONDS = 60;
const BLOCK_SIZE = 4096;
// Half a PAL second of silent clocking before each exact render (see render()).
const SETTLE_CYCLES = 492624;
// A centered chip contributes PCM / (sqrt(2) * 6 * 32768) per channel
// to the live bridge's float keys stem. Undo that scaling before rounding to PCM.
const KEYS_STEM_TO_PCM = 6 * Math.SQRT2 * 32768;

// Match the standalone WASM host used by scripts/smoke-test-sid.mjs.
async function instantiateStandalone(bytes) {
  const module = await WebAssembly.compile(bytes);
  const imports = {};
  for (const item of WebAssembly.Module.imports(module)) {
    if (item.kind !== 'function') throw new Error('Unsupported WASM import: ' + item.name);
    (imports[item.module] ??= {})[item.name] = () => 0;
  }
  return WebAssembly.instantiate(module, imports);
}

export async function createSidOfflineRenderer(wasmBytes, {
  sampleRate = 48000, model = 6581, clock = 'PAL', instantiate = instantiateStandalone,
} = {}) {
  if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 96000) {
    throw new RangeError('Invalid sample rate');
  }
  if (![6581, 8580].includes(model)) throw new RangeError('Invalid SID model');
  if (clock !== 'PAL') throw new RangeError('Existing reSIDfp bridge currently supports PAL clock only');
  const instantiated = await instantiate(wasmBytes, {});
  const instance = instantiated.instance ?? instantiated;
  const e = instance.exports;
  const exact = ['init', 'write', 'clock', 'pcm_ptr']
    .every(name => typeof e['sid_lab_' + name] === 'function');
  const legacy = ['init', 'write', 'render', 'pcm_ptr', 'reset']
    .every(name => typeof e['sid_' + name] === 'function');
  if (!e.memory || (!exact && !legacy)) throw new Error('Missing required reSIDfp WASM exports');
  e._initialize?.();
  const init = exact ? e.sid_lab_init : e.sid_init;
  if (init(model, sampleRate) !== 1) throw new Error('reSIDfp initialization failed');
  const hasIsolatedStem = typeof e.sid_keys_pcm_ptr === 'function' &&
    typeof e.sid_set_chip_mute === 'function';
  const cyclesPerSecond = PAL_CLOCK;
  let hasRendered = false;
  return {
    render(events, { endCycle, chip = 0, voice = null } = {}) {
      const trace = validateSidEvents(events);
      const lastCycle = trace.at(-1)?.cycle ?? 0;
      const durationCycles = endCycle ?? lastCycle;
      if (!Number.isSafeInteger(durationCycles) || durationCycles < lastCycle) {
        throw new RangeError('Invalid end cycle');
      }
      if (!Number.isInteger(chip) || chip < 0 || chip > 2 ||
          (voice !== null && (![1, 2, 3].includes(voice)))) {
        throw new RangeError('Invalid chip or voice');
      }
      if (trace.some(event => event.chip > 2)) throw new RangeError('Unsupported SID chip index');
      const totalFrames = Math.ceil(durationCycles * sampleRate / cyclesPerSecond);
      if (totalFrames > MAX_SECONDS * sampleRate) throw new RangeError('Offline render exceeds 60-second frame budget');
      if (exact) {
        // SID reset does not restore every piece of resampler and chip state.
        if (hasRendered && init(model, sampleRate) !== 1) throw new Error('reSIDfp initialization failed');
        hasRendered = true;
        // A fresh chip's output starts with a large DC offset that takes a few hundred ms to
        // settle (heard as a thump). Run it silently first, at the trace's first volume.
        const volume = trace.find(event => event.chip === chip && event.register === 24);
        if (volume) e.sid_lab_write(24, volume.value);
        for (let left = SETTLE_CYCLES; left > 0; left -= BLOCK_SIZE) {
          if (e.sid_lab_clock(Math.min(BLOCK_SIZE, left)) < 0) throw new Error('reSIDfp cycle rendering failed');
        }
      } else {
        e.sid_reset();
        for (let i = 0; i < 6; i++) {
          e.sid_write(i * 32 + 24, 0);
          e.sid_set_chip_mute?.(i, i === chip ? 0 : 1);
        }
      }
      const pcm = new Int16Array(totalFrames);
      let frame = 0;
      let currentCycle = 0;
      const clockUntil = target => {
        while (currentCycle < target) {
          const cycles = Math.min(BLOCK_SIZE, target - currentCycle);
          const count = e.sid_lab_clock(cycles);
          if (count < 0 || count > cycles) throw new Error('reSIDfp cycle rendering failed');
          // The sinc resampler's fixed-point clock can emit extra frames over
          // a long capture. Keep the WAV at its requested nominal duration.
          const available = Math.min(count, totalFrames - frame);
          pcm.set(new Int16Array(e.memory.buffer, e.sid_lab_pcm_ptr(), available), frame);
          frame += available;
          currentCycle += cycles;
        }
      };
      const renderUntilFrame = target => {
        while (frame < target) {
          const count = Math.min(BLOCK_SIZE, target - frame);
          if (e.sid_render(count) !== count) throw new Error('reSIDfp rendering failed');
          const view = hasIsolatedStem
            ? new Float32Array(e.memory.buffer, e.sid_keys_pcm_ptr(), count * 2)
            : new Int16Array(e.memory.buffer, e.sid_pcm_ptr(), count * 2);
          const scale = hasIsolatedStem ? KEYS_STEM_TO_PCM : 1;
          for (let i = 0; i < count; i++) {
            const sample = Math.round((view[i * 2] + view[i * 2 + 1]) * 0.5 * scale);
            pcm[frame + i] = Math.max(-32768, Math.min(32767, sample));
          }
          frame += count;
        }
      };
      const advance = exact ? clockUntil : cycle => {
        renderUntilFrame(Math.min(totalFrames, Math.round(cycle * sampleRate / cyclesPerSecond)));
      };
      for (const event of trace) {
        if (event.chip !== chip || event.register > 24) continue;
        if (voice !== null && event.register <= 20 && Math.floor(event.register / 7) + 1 !== voice) continue;
        advance(event.cycle);
        if (exact) e.sid_lab_write(event.register, event.value);
        else e.sid_write(chip * 32 + event.register, event.value);
      }
      if (exact) clockUntil(durationCycles);
      else renderUntilFrame(totalFrames);
      return { pcm, sampleRate, clock, timing: exact ? 'cycle-timed' : 'sample-quantized', chip, voice };
    },
  };
}
