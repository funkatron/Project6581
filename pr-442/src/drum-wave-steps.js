import {WAVE_BITS, sidSafeWaveByte} from './sid-waveform.js?v=0.157.0+20261217T184938981Z';

// Drum wave steps: a short run of steps at the start of a drum hit. Each step sets the
// waveform, a pitch offset, the pulse width and the gate for `stepMs`, then the lane's
// own wave takes over ('lane') or the last step holds ('hold'). The classic tracker
// drum: a noise burst, then pulse or triangle falling in pitch.
//
// Saved in the lane voice as `waveSteps`. The worklet runs it with the pitch envelope
// (residfp-worklet.js), so it plays the same from taps, the sequencer and MIDI.

export const WAVE_STEP_MAX = 8;
export const WAVE_STEP_WAVES = Object.freeze(['triangle', 'sawtooth', 'square', 'noise']);
export const WAVE_STEP_MS = Object.freeze([10, 20, 30, 40, 60]);
export const WAVE_STEP_THEN = Object.freeze(['lane', 'hold']);
const PITCH_RANGE = 48;

const step = (wave, semitones, pulse, gate = true) => ({wave, semitones, pulse, gate});

/** Off by default. The steps start as a noise burst into a falling pulse. */
export function defaultWaveSteps() {
  return {
    enabled: false,
    count: 4,
    stepMs: 20,
    then: 'lane',
    steps: [
      step('noise', 24, 50), step('square', 0, 12), step('square', -4, 12), step('square', -9, 14),
      step('square', -16, 16), step('square', -16, 18), step('triangle', -16, 50), step('triangle', -16, 50),
    ],
  };
}

const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

/**
 * Wave steps as saved, with anything missing or out of range set to its default, so an
 * old or damaged patch still loads (it never throws).
 */
export function normalizeWaveSteps(value) {
  const base = defaultWaveSteps();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return base;
  const steps = base.steps.map((fallback, i) => {
    const s = Array.isArray(value.steps) ? value.steps[i] : null;
    if (!s || typeof s !== 'object') return fallback;
    return {
      wave: WAVE_STEP_WAVES.includes(s.wave) ? s.wave : fallback.wave,
      semitones: Math.round(clamp(s.semitones, -PITCH_RANGE, PITCH_RANGE, fallback.semitones)),
      pulse: Math.round(clamp(s.pulse, 0, 100, fallback.pulse)),
      gate: typeof s.gate === 'boolean' ? s.gate : fallback.gate,
    };
  });
  return {
    enabled: value.enabled === true,
    count: Math.round(clamp(value.count, 1, WAVE_STEP_MAX, base.count)),
    stepMs: WAVE_STEP_MS.includes(Number(value.stepMs)) ? Number(value.stepMs) : base.stepMs,
    then: WAVE_STEP_THEN.includes(value.then) ? value.then : base.then,
    steps,
  };
}

/** How long the steps run, in ms (0 when off). */
export function waveStepsMilliseconds(waveSteps) {
  if (waveSteps?.enabled !== true) return 0;
  const w = normalizeWaveSteps(waveSteps);
  return w.count * w.stepMs;
}

/** SID pulse width register (0–4095) for a percentage, as sid-registers.js writes it. */
const pulseRegister = (percent) => Math.max(1, Math.min(4094, Math.round(percent / 100 * 4095)));

/**
 * What the worklet needs to play the steps of one hit: register values, worked out here so
 * the audio thread only writes them. `voice` is the lane's voice ({wave, pulse}). Null when off.
 */
export function waveStepsCommand(waveSteps, voice = {}) {
  if (waveSteps?.enabled !== true) return null;
  const w = normalizeWaveSteps(waveSteps);
  let laneControl;
  try { laneControl = sidSafeWaveByte(voice.wave); } catch { laneControl = WAVE_BITS.triangle; }
  return {
    stepMs: w.stepMs,
    then: w.then,
    laneControl: laneControl | 1,
    lanePulse: pulseRegister(clamp(voice.pulse, 0, 100, 50)),
    steps: w.steps.slice(0, w.count).map((s) => ({
      control: WAVE_BITS[s.wave] | (s.gate ? 1 : 0),
      pulse: pulseRegister(s.pulse),
      semitones: s.semitones,
    })),
  };
}
