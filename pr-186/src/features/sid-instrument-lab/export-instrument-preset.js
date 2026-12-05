import { defaultPresetSettings, exportPreset } from '../../preset-library.js?v=0.63.10+20261205T190755142Z';
import { ADSR_MS, WAVE } from '../../sid-registers.js?v=0.63.10+20261205T190755142Z';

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
  if (control & WAVE.square) {
    const width = ((pulseHi & 15) << 8) | pulseLo;
    engine.voice.pulse = clamp(width * 100 / 4095, 5, 95);
  }
  return exportPreset({ name, settings });
}
