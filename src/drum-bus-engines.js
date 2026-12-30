const MODES = ['lowpass', 'bandpass', 'highpass'];

/** Filter defaults for SID 4 kick, SID 5 snare, and SID 6 cymbals. Each bus is its own chip. */
export const DRUM_BUS_COUNT = 3;

export const DRUM_BUS_TITLES = Object.freeze(['Kick bus', 'Snare bus', 'Hat bus']);

const defaultFilter = (cutoff, resonance, volume, mode) => ({
  cutoff,
  resonance,
  volume,
  mode,
});

/** SID 4 volume of the Factory 6581 kick. The kick lane plays 1.1 × this (drumBusVolumeForLane). */
const KICK_VOLUME = 20.6;

export function defaultDrumBusEngines() {
  return [
    // "Punch" kick (Edward, 2026-12-30): the lane has a body now, so SID 4 plays it at KICK_VOLUME.
    {filter: defaultFilter(4000, 15, KICK_VOLUME, 'lowpass')},
    // Low-pass for the "Fat" snare (Edward, 2026-12-20); was band-pass 1273 Hz, resonance 93, volume 73.
    {filter: defaultFilter(5000, 40, 90, 'lowpass')},
    {filter: defaultFilter(5958, 23, 100, 'highpass')},
  ];
}

/**
 * The buses of a patch saved with its own kit but without buses: SID 4 as it was before the
 * "Punch" kick, so the kick saved in that kit keeps its level.
 */
export function savedKitDrumBusEngines() {
  const [, ...others] = defaultDrumBusEngines();
  return [{filter: defaultFilter(2583, 100, 100, 'lowpass')}, ...others];
}

export function drumBusIndexForLane(laneId) {
  if (laneId === 'kick') return 0;
  if (laneId === 'sn') return 1;
  return 2;
}

function validateBusFilter(filter, fallback) {
  const f = filter && typeof filter === 'object' && !Array.isArray(filter) ? filter : {};
  const cutoff = Number(f.cutoff ?? fallback.cutoff);
  const resonance = Number(f.resonance ?? fallback.resonance);
  const volume = Number(f.volume ?? fallback.volume);
  const mode = MODES.includes(f.mode) ? f.mode : fallback.mode;
  return {
    cutoff: Math.max(50, Math.min(10000, cutoff)),
    resonance: Math.max(0, Math.min(100, resonance)),
    volume: Math.max(0, Math.min(100, volume)),
    mode,
  };
}

export function validateDrumBusEngines(value, defaults = defaultDrumBusEngines()) {
  if (!Array.isArray(value)) return defaults.map(bus => ({filter: {...bus.filter}}));
  const out = [];
  for (let i = 0; i < DRUM_BUS_COUNT; i++) {
    const row = value[i];
    const base = defaults[i] ?? defaults[0];
    out.push({
      filter: validateBusFilter(row?.filter, base.filter),
    });
  }
  return out;
}