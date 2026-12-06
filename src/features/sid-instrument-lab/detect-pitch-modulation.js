/**
 * Pitch movement inside one note, read from the captured frequency writes:
 * vibrato (a small, repeating wobble) and glide (a slide from the previous note).
 * Structural analysis of register writes, sampled once per PAL frame.
 */
const FRAME_CYCLES = 19656; // one PAL frame (50 Hz player call)
const MIN_FRAMES = 8;
const QUIET_SEMITONES = 0.03; // ±3 cents counts as steady
const MAX_VIBRATO_SEMITONES = 1; // wider swings are arpeggios or trills, not vibrato
// Middle C (261.63 Hz) as a PAL frequency register: Step Hz depth is given here.
const MIDDLE_C_REGISTER = Math.round(261.6256 * 16777216 / 985248);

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
  // Players add a fixed register step, so express that step as cents at middle C too.
  const step = 2 ** (centre / 12) * (2 ** (amplitude / 12) - 1);
  return {
    depth: Math.round(amplitude * 100),
    stepDepth: Math.round(1200 * Math.log2(1 + step / MIDDLE_C_REGISTER)),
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
      stepDepth: Math.round(median(vibratos.map(v => v.stepDepth ?? v.depth))),
      rate: Math.round(median(vibratos.map(v => v.rate)) * 10) / 10,
      delay: Math.round(median(vibratos.map(v => v.delay)) / 10) * 10,
    },
    glide: glides && { ms: Math.round(median(glides.map(g => g.ms)) / 10) * 10 },
  };
}

/** Pulse width (percent) once per frame, like notePitchTrack. `voiceEvents` are that voice's pulse writes. */
export function notePulseTrack(note, voiceEvents, endCycle) {
  const base = (note.voice - 1) * 7;
  let width = note.initialRegisters[2] | ((note.initialRegisters[3] & 15) << 8);
  let index = 0;
  while (index < voiceEvents.length && voiceEvents[index].cycle <= note.startCycle) index++;
  const track = [];
  const frames = Math.min(Math.max(0, Math.floor((endCycle - note.startCycle - (FRAME_CYCLES >> 1) - 1) / FRAME_CYCLES) + 1), 500);
  for (let frame = 0; frame < frames; frame++) {
    const at = note.startCycle + frame * FRAME_CYCLES + (FRAME_CYCLES >> 1);
    for (; index < voiceEvents.length && voiceEvents[index].cycle <= at; index++) {
      const { register, value } = voiceEvents[index];
      if (register === base + 2) width = (width & 0xf00) | value;
      else if (register === base + 3) width = (width & 0xff) | ((value & 15) << 8);
    }
    track.push(width * 100 / 4095);
  }
  return track;
}

/**
 * Pulse-width sweep within a note: {center, depth, rate} in synth units
 * (percent, ± percent, Hz), or null. Ping-pong sweeps give their own period;
 * one-way sweeps give the rate a sine would need to cover the same range.
 */
export function detectPwm(track) {
  // Ignore the frames before the player sets a width (often 0 at note-on).
  const start = track.findIndex(v => v > 0.5);
  const values = start < 0 ? [] : track.slice(start);
  if (values.length < 4) return null;
  const min = Math.min(...values), max = Math.max(...values);
  const range = max - min;
  if (range < 2) return null;
  const turns = [];
  let direction = 0;
  for (let i = 1; i < values.length; i++) {
    const step = Math.sign(values[i] - values[i - 1]);
    if (step && direction && step !== direction) turns.push(i - 1);
    if (step) direction = step;
  }
  let rate;
  if (turns.length >= 2) rate = 50 / (2 * (turns.at(-1) - turns[0]) / (turns.length - 1));
  else {
    const speed = Math.abs(values.at(-1) - values[0]) / ((values.length - 1) / 50);
    if (!(speed > 0)) return null;
    rate = speed / (2 * range);
  }
  return {
    center: Math.round((min + max) / 2 * 10) / 10,
    depth: Math.round(range / 2 * 10) / 10,
    rate: Math.round(Math.max(0.1, Math.min(12, rate)) * 10) / 10,
  };
}

/** Median pulse-width sweep when most notes have one, else null. */
export function summarizePwm(results) {
  const usable = results.filter(r => r !== undefined);
  const found = usable.filter(Boolean);
  if (!usable.length || found.length * 2 < usable.length) return null;
  return {
    center: Math.round(median(found.map(r => r.center)) * 10) / 10,
    depth: Math.round(median(found.map(r => r.depth)) * 10) / 10,
    rate: Math.round(median(found.map(r => r.rate)) * 10) / 10,
  };
}
