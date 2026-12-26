import {DRUM_LANE_IDS} from './drum-step-sequencer.js?v=__BUILD_ID__';
import {waveStepsMilliseconds} from './drum-wave-steps.js?v=__BUILD_ID__';

export function drumOwnerKey(laneId) {
  if (!DRUM_LANE_IDS.includes(laneId)) throw new RangeError('Unknown drum lane: ' + laneId);
  return 'drum:' + laneId;
}

export function isDrumOwner(ownerKey) {
  return typeof ownerKey === 'string' && ownerKey.startsWith('drum:');
}

/**
 * Voices a kit lane plays in place of its factory patch's own. Low Thud Kick got a new sound as a
 * patch (Edward, 2026-12-25: it was nearly silent on its own). Kits built on it, saved ones
 * included, name only the patch, so a lane keeps the voice they were tuned with.
 */
const LANE_VOICES = Object.freeze({
  'low-thud-kick': {
    voice: {
      wave: 'triangle+noise',
      pitchEnvelope: {
        enabled: true, interpolation: 'curve', end: 'hold',
        points: [{ms: 0, semitones: 0}, {ms: 28, semitones: -22}, {ms: 160, semitones: -8}],
      },
    },
    filter: {cutoff: 540},
  },
});

/** Factory preset voice (+ legacy filter snapshot). Lane level shapes loudness via sustain (shared bus filter). */
export function drumLaneTimbre(factorySettings, lane) {
  if (!factorySettings?.sound?.engines?.[0]) {
    throw new TypeError('Factory preset missing engine voice');
  }
  const source = factorySettings.sound.engines[0];
  const level = Math.max(0, Math.min(100, Math.round(Number(lane.level) || 0)));
  const own = Object.hasOwn(LANE_VOICES, lane.presetId ?? '') ? LANE_VOICES[lane.presetId] : null;
  const voice = structuredClone({...source.voice, ...own?.voice});
  const filter = structuredClone({...source.filter, ...own?.filter});
  if (lane.voice && typeof lane.voice === 'object') {
    Object.assign(voice, lane.voice);
    if (lane.voice.pitchEnvelope) {
      voice.pitchEnvelope = {...voice.pitchEnvelope, ...lane.voice.pitchEnvelope};
    }
  }
  if (lane.filter && typeof lane.filter === 'object') {
    Object.assign(filter, lane.filter);
  }
  const levelGain = level / 100;
  if (levelGain < 1 && Number.isFinite(voice.sustain) && voice.sustain > 0) {
    voice.sustain = Math.max(0, Math.min(1, voice.sustain * levelGain));
  }
  if (levelGain < 1 && Number.isFinite(voice.decay)) {
    voice.decay = Math.max(0.005, voice.decay * (0.5 + 0.5 * levelGain));
  }
  filter.volume = Math.round((Number(filter.volume) || 0) * levelGain);
  return {voice, filter};
}

/** 0–1 gain from lane level (0 = silent). */
export function drumLaneLevelGain(lane) {
  const level = Math.max(0, Math.min(100, Math.round(Number(lane?.level) || 0)));
  return level / 100;
}

/** Shared SID filter volume for one lane hit (engine bus × lane level). */
export function drumBusVolumeForLane(engineFilter, lane, laneId) {
  const gain = drumLaneLevelGain(lane);
  const busVol = Number(engineFilter?.volume);
  const base = Number.isFinite(busVol) ? busVol : 82;
  let scaled = base * gain;
  if (laneId === 'kick' && gain > 0) scaled *= 1.1;
  // 0.1 % steps: the drum SIDs take this as an output level (sid-filter-ui.js volumeRegisters).
  return Math.round(Math.max(0, Math.min(100, scaled)) * 10) / 10;
}

/** Approximate one-shot length in ms for scheduling noteOff (seconds-based ADSR). */
export function drumReleaseMilliseconds(voice) {
  const attack = Number(voice?.attack) || 0;
  const decay = Number(voice?.decay) || 0.1;
  const release = Number(voice?.release) || 0.05;
  const envelopeMs = (attack + decay + release) * 1000;
  const pe = voice?.pitchEnvelope;
  let peMs = 0;
  if (pe?.enabled && Array.isArray(pe.points) && pe.points.length) {
    const last = pe.points[pe.points.length - 1];
    peMs = Number(last?.ms) || 0;
  }
  // Short hats must gate off before the next 1/16 at typical tempos.
  // A 120 ms floor held closed hats into the following open-hat step.
  // Wave steps play to their end before the gate closes.
  const stepsMs = waveStepsMilliseconds(voice?.waveSteps);
  return Math.max(40, Math.ceil(Math.max(envelopeMs, peMs, stepsMs)));
}

export function drumBpm(sequence, masterBpm) {
  const sync = sequence.sync !== false;
  const local = Math.round(Number(sequence.localBpm) || 120);
  const master = Math.round(Number(masterBpm) || 120);
  const bpm = sync ? master : local;
  if (bpm < 40 || bpm > 240) throw new RangeError('Drum BPM out of range');
  return bpm;
}