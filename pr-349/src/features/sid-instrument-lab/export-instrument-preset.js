import { defaultPresetSettings, exportPreset } from '../../preset-library.js?v=0.105.1+20261212T123642685Z';
import { ADSR_MS, WAVE } from '../../sid-registers.js?v=0.105.1+20261212T123642685Z';

const waveformNames = ['triangle', 'sawtooth', 'square', 'noise'];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function exportSidInstrumentPreset(candidate, { name, model }) {
  const [, , pulseLo, pulseHi, control, attackDecay, sustainRelease] = 
    candidate.representative.soundingRegisters ?? candidate.representative.initialRegisters;
  const waves = waveformNames.filter(wave => control & WAVE[wave]);
  if (!waves.length) return null;
  const settings = defaultPresetSettings();
  const engine = settings.sound.engines[0];
  engine.model = model;
  Object.assign(engine.voice, {
    wave: waves.join('+'),
    attack: clamp(ADSR_MS[attackDecay >>> 4] / 1000, 0, 2),
    decay: clamp(ADSR_MS[attackDecay & 15] / 1000, 0, 3),
    sustain: (sustainRelease >>> 4) / 15,
    release: clamp(ADSR_MS[sustainRelease & 15] / 1000, 0.01, 4),
  });
  // Pitch movement found in the tune: vibrato and glide (see detect-pitch-modulation.js).
  const { vibrato, glide } = candidate.pitchModulation ?? {};
  // Step Hz copies the player's fixed frequency step (depth given at middle C).
  if (vibrato) Object.assign(engine.voice, {
    vibratoDepth: clamp(vibrato.stepDepth ?? vibrato.depth, 0, 100), vibratoRate: clamp(vibrato.rate, 0.5, 12),
    vibratoSync: false, vibratoDelay: clamp(vibrato.delay, 0, 1000), vibratoStepHz: vibrato.stepDepth != null,
  });
  if (glide) Object.assign(engine.voice, { glideTime: clamp(glide.ms, 0, 2000), glideMode: 'always', glideCurve: 'time' });
  if (control & WAVE.square) {
    const width = ((pulseHi & 15) << 8) | pulseLo;
    engine.voice.pulse = clamp(width * 100 / 4095, 5, 95);
    // Pulse-width sweep: the synth's PWM is a sine around the centre of the tune's sweep.
    const pwm = candidate.pwm;
    if (pwm) Object.assign(engine.voice, {
      pulse: clamp(pwm.center, 5, 95), pwmDepth: clamp(pwm.depth, 0, 45), pwmRate: clamp(pwm.rate, 0.1, 12),
    });
  }
  // Filter and volume as the tune set them. A voice the tune leaves unfiltered gets the
  // widest low-pass (the synth always routes its voices through the filter).
  const filter = candidate.filter;
  if (filter) {
    const routed = filter.routed && filter.mode !== 0;
    const mode = filter.mode & 0x10 ? 'lowpass' : filter.mode & 0x20 ? 'bandpass' : 'highpass';
    Object.assign(engine.filter, routed
      ? { cutoff: Math.round(50 + filter.cutoff / 2047 * 9950), resonance: Math.round(filter.resonance * 100 / 15), mode }
      : { cutoff: 10000, resonance: 0, mode: 'lowpass' });
    if (filter.volume > 0) engine.filter.volume = Math.round(filter.volume * 100 / 15);
  }
  return exportPreset({ name, settings });
}
