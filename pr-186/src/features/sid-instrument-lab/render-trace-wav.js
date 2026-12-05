/**
 * Export a captured SID register trace as a mono PCM WAV using Project6581's
 * existing reSIDfp WASM build and WAV encoder.
 */
import { createSidOfflineRenderer } from './render-residfp-offline.js?v=0.63.10+20261205T190755142Z';
import { encodeWav } from '../../wav-encoder.js?v=0.63.10+20261205T190755142Z';

export async function renderSidTraceWav(wasmBytes, events, {
  sampleRate = 48000, model = 6581, chip = 0, voice = null,
  endCycle, clock, instantiate,
} = {}) {
  const renderer = await createSidOfflineRenderer(wasmBytes, {
    sampleRate, model, clock, ...(instantiate ? { instantiate } : {}),
  });
  const result = renderer.render(events, { endCycle, chip, voice });
  return {
    wav: new Uint8Array(encodeWav([result.pcm], result.sampleRate)),
    frames: result.pcm.length,
    sampleRate: result.sampleRate,
    timing: result.timing,
    chip: result.chip,
    voice: result.voice,
  };
}
