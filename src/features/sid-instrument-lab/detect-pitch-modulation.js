/**
 * Pitch movement inside one note, read from the captured frequency writes:
 * vibrato (a small, repeating wobble) and glide (a slide from the previous note).
 * Structural analysis of register writes, sampled once per PAL frame.
 */
const FRAME_CYCLES = 19656; // one PAL frame (50 Hz player call)
const MIN_FRAMES = 8;
const QUIET_SEMITONES = 0.03; // ±3 cents counts as steady
const MAX_VIBRATO_SEMITONES = 1; // wider swings are arpeggios or trills, not vibrato

const semitonesOf = frequency => 12 * Math.log2(frequency);
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * The voice's pitch (semitones, any reference) once per frame from note-on until
 * `endCycle` (normally the next note on that voice, so the release tail counts:
 * many players keep their vibrato going after gate-off).
 * `voiceEvents` are that voice's frequency writes, sorted by cycle.
 */
export function notePitchTrack(note, voiceEvents = note.events, endCycle = note.gateOffCycle ?? note.endCycle) {
  const base = (note.voice - 1) * 7;
  let frequency = note.initialRegisters[0] | (note.initialRegisters[1] << 8);
  let lo = 0, hi = voiceEvents.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (voiceEvents[mid].cycle <= note.startCycle) lo = mid + 1; else hi = mid; }
  let index = lo;
  const track = [];
  // Only frames whose sample point falls before `endCycle` (never the next note's pitch).
  const frames = Math.min(Math.max(0, Math.floor((endCycle - note.startCycle - (FRAME_CYCLES >> 1) - 1) / FRAME_CYCLES) + 1), 500);
  for (let frame = 0; frame < frames; frame++) {
    // Sample half a frame in, after the player's writes for that frame.
    const at = note.startCycle + frame * FRAME_CYCLES + (FRAME_CYCLES >> 1);
    for (; index < voiceEvents.length && voiceEvents[index].cycle <= at; index++) {
      const { register, value } = voiceEvents[index];
      if (register === base) frequency = (frequency & 0xff00) | value;
      else if (register === base + 1) frequency = (frequency & 0xff) | (value << 8);
    }
    track.push(frequency > 0 ? semitonesOf(frequency) : null);
  }
  return track;
}

/**
 * Glide: the note starts near `previousPitch` and slides steadily to its own pitch.
 * Returns {semitones, ms} or null.
 */
export function detectGlide(track, previousPitch) {
  if (track.length < 3 || previousPitch == null || track[0] == null) return null;
  const target = median(track.slice(Math.floor(track.length / 2)).filter(v => v != null));
  const start = track[0] - target;
  if (Math.abs(start) < 0.5 || Math.abs(track[0] - previousPitch) > 0.5) return null;
  let frames = 0;
  for (let i = 1; i < track.length; i++) {
    const offset = track[i] - target;
    if (Math.abs(offset) <= 0.15) { frames = i; break; }
    // Each frame moves toward the target, never past or back.
    if (Math.sign(offset) !== Math.sign(start) || Math.abs(offset) > Math.abs(track[i - 1] - target) + 1e-9) return null;
  }
  return frames >= 2 ? { semitones: start, ms: frames * 20 } : null;
}

/** Vibrato after the note settles: {depth (cents), rate (Hz), delay (ms)} or null. */
export function detectVibrato(track, settleFrame = 0) {
  const values = track.slice(settleFrame);
  if (values.length < MIN_FRAMES || values.some(v => v == null)) return null;
  const centre = median(values);
  const offsets = values.map(v => v - centre);
  const amplitude = (Math.max(...offsets) - Math.min(...offsets)) / 2;
  if (amplitude < QUIET_SEMITONES || amplitude > MAX_VIBRATO_SEMITONES) return null;
  // Direction changes with a small hysteresis: each is half a cycle.
  const turns = [];
  let direction = 0;
  let extreme = offsets[0];
  for (let i = 1; i < offsets.length; i++) {
    const step = offsets[i] - extreme;
    if (direction >= 0 && offsets[i] > extreme) extreme = offsets[i];
    else if (direction <= 0 && offsets[i] < extreme) extreme = offsets[i];
    if (direction >= 0 && step < -QUIET_SEMITONES) { if (direction > 0) turns.push(i - 1); direction = -1; extreme = offsets[i]; }
    else if (direction <= 0 && step > QUIET_SEMITONES) { if (direction < 0) turns.push(i - 1); direction = 1; extreme = offsets[i]; }
  }
  if (turns.length < 3) return null;
  const halfCycles = turns.length - 1;
  const frames = turns.at(-1) - turns[0];
  if (frames <= 0) return null;
  const rate = halfCycles / 2 / (frames / 50);
  const firstMove = offsets.findIndex(v => Math.abs(v - offsets[0]) > QUIET_SEMITONES);
  return {
    depth: Math.round(amplitude * 100),
    rate: Math.round(rate * 10) / 10,
    delay: Math.max(0, (settleFrame + Math.max(0, firstMove - 1)) * 20),
  };
}

/** Pitch movement shared by most notes of one sound, or nulls. */
export function summarizePitchModulation(results) {
  const usable = results.filter(Boolean);
  const pick = key => {
    const found = usable.map(r => r[key]).filter(Boolean);
    return usable.length && found.length * 2 >= usable.length ? found : null;
  };
  const vibratos = pick('vibrato');
  const glides = pick('glide');
  return {
    vibrato: vibratos && {
      depth: Math.round(median(vibratos.map(v => v.depth))),
      rate: Math.round(median(vibratos.map(v => v.rate)) * 10) / 10,
      delay: Math.round(median(vibratos.map(v => v.delay)) / 10) * 10,
    },
    glide: glides && { ms: Math.round(median(glides.map(g => g.ms)) / 10) * 10 },
  };
}
