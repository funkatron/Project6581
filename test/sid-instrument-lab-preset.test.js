import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSidInstrumentPreset } from '../src/features/sid-instrument-lab/export-instrument-preset.js';
import { importPresetFile } from '../src/preset-library.js';
import { SidRegisters } from '../src/sid-registers.js';

const candidate = (control, ad, sr, width) => ({
  representative: { initialRegisters: [0, 0, width & 255, width >>> 8, control, ad, sr] },
});
const options = { name: 'Imported SID', model: 8580 };

test('export loads through the synth importer and maps back to the captured voice registers', () => {
  const output = exportSidInstrumentPreset(candidate(0x52, 0x35, 0xa4, 0x7f1), options);
  const [{ name, settings }] = importPresetFile(output);
  assert.equal(name, options.name);
  assert.equal(settings.performance.routing.keyboard, 'sid1');
  const engine = settings.sound.engines[0];
  assert.equal(engine.model, 8580);
  assert.equal(engine.voice.wave, 'triangle+square');
  const writes = new Map();
  new SidRegisters((register, value) => writes.set(register, value)).noteOn(0, 60, engine.voice);
  assert.deepEqual([2, 3, 4, 5, 6].map(register => writes.get(register)), [0xf1, 7, 0x51, 0x35, 0xa4]);
});

test('export keeps extremes importable and skips notes with no starting waveform', () => {
  const [{ settings }] = importPresetFile(exportSidInstrumentPreset(candidate(0x41, 0xff, 0xf0, 0), options));
  const { attack, decay, sustain, release, pulse } = settings.sound.engines[0].voice;
  assert.deepEqual({ attack, decay, sustain, release, pulse }, { attack: 2, decay: 3, sustain: 1, release: 0.01, pulse: 5 });
  assert.equal(exportSidInstrumentPreset(candidate(0x01, 0, 0, 0), options), null);
});
