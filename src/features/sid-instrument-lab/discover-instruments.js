import { extractSidNoteCandidates } from './extract-note-candidates.js?v=__BUILD_ID__';
import { detectGlide, detectPwm, detectVibrato, notePitchTrack, notePulseTrack, summarizePitchModulation, summarizePwm } from './detect-pitch-modulation.js?v=__BUILD_ID__';

const waveforms = ['Triangle', 'Saw', 'Pulse', 'Noise'];

// Some players open the gate first and select the waveform one frame later.
const WAVE_DELAY_CYCLES = 2 * 19656; // two PAL frames
const SAME_UPDATE_CYCLES = 1000; // writes belonging to one player call

/** Voice registers as the note first sounds; the gate-on state if it never does. */
function soundingRegisters({ voice, startCycle, initialRegisters, events }) {
  if (initialRegisters[4] & 0xf0) return initialRegisters;
  const base = (voice - 1) * 7;
  const registers = [...initialRegisters];
  let soundCycle = null;
  for (const { cycle, register, value } of events) {
    if (cycle > (soundCycle === null ? startCycle + WAVE_DELAY_CYCLES : soundCycle + SAME_UPDATE_CYCLES)) break;
    const offset = register - base;
    if (offset === 4 && !(value & 1)) break;
    registers[offset] = value;
    if (soundCycle === null && offset === 4 && value & 0xf0) soundCycle = cycle;
  }
  return soundCycle === null ? initialRegisters : registers;
}

/**
 * The chip's shared filter and volume a frame into the representative note
 * (registers 21–24): whether this voice is routed through it, cutoff (0–2047),
 * resonance (0–15), mode bits and volume (0–15).
 */
function filterAt(events, note) {
  const at = note.startCycle + 19656;
  const registers = [0, 0, 0, 0];
  for (const event of events) {
    if (event.cycle > at) break;
    if (event.chip === note.chip && event.register >= 21 && event.register <= 24) registers[event.register - 21] = event.value;
  }
  const [low, high, routing, modeVolume] = registers;
  return {
    routed: Boolean(routing & (1 << (note.voice - 1))),
    cutoff: (high << 3) | (low & 7),
    resonance: routing >> 4,
    mode: modeVolume & 0x70,
    volume: modeVolume & 15,
  };
}

export function discoverSidInstruments(trace) {
  const { notes } = extractSidNoteCandidates(trace.events, { endCycle: trace.completion.elapsedCycles });
  const groups = new Map();
  const lastPitch = new Map();
  // Each voice's frequency writes, and each note's end of release (the next note on that voice).
  const voiceKeyOf = (chip, voice) => chip + ':' + voice;
  const frequencyWrites = new Map(), pulseWrites = new Map();
  for (const event of trace.events) {
    if (event.register > 20 || event.register % 7 > 3) continue;
    const key = voiceKeyOf(event.chip, Math.floor(event.register / 7) + 1);
    const writes = event.register % 7 <= 1 ? frequencyWrites : pulseWrites;
    if (!writes.has(key)) writes.set(key, []);
    writes.get(key).push(event);
  }
  const nextStart = new Map();
  for (let i = notes.length - 1; i >= 0; i--) {
    const key = voiceKeyOf(notes[i].chip, notes[i].voice);
    notes[i].releaseEndCycle = nextStart.get(key) ?? trace.completion.elapsedCycles;
    nextStart.set(key, notes[i].startCycle);
  }
  for (const note of notes) {
    const track = notePitchTrack(note, frequencyWrites.get(voiceKeyOf(note.chip, note.voice)) ?? [], note.releaseEndCycle);
    const voiceKey = note.chip + ':' + note.voice;
    const previous = lastPitch.get(voiceKey);
    const last = track.findLast(v => v != null);
    if (last != null) lastPitch.set(voiceKey, last);
    if (note.gateOffCycle === null || note.gateOffCycle === note.startCycle) continue;
    const glide = detectGlide(track, previous);
    const pulse = detectPwm(notePulseTrack(note, pulseWrites.get(voiceKeyOf(note.chip, note.voice)) ?? [], note.releaseEndCycle));
    const pitch = track.length >= 8
      ? { glide, vibrato: detectVibrato(track, glide ? Math.round(glide.ms / 20) : 0) } : null;
    const sounding = soundingRegisters(note);
    const [, , widthLo, widthHi, control, attackDecay, sustainRelease] = sounding;
    const pulseWidth = control & 0x40 ? ((widthHi & 15) << 8) | widthLo : null;
    const signature = [note.chip, note.voice, control & 0xfe, attackDecay, sustainRelease, pulseWidth];
    const key = signature.join(':');
    if (!groups.has(key)) {
      const waveform = waveforms.filter((_, bit) => control & (0x10 << bit)).join(' + ') || 'No waveform';
      groups.set(key, { representative: { ...note, soundingRegisters: sounding }, waveform, count: 0, pitches: [], pulses: [] });
    }
    const group = groups.get(key);
    group.count++;
    group.pitches.push(pitch);
    group.pulses.push(pulse);
  }
  for (const group of groups.values()) {
    group.pitchModulation = summarizePitchModulation(group.pitches);
    group.pwm = summarizePwm(group.pulses);
    group.filter = filterAt(trace.events, group.representative);
    delete group.pitches;
    delete group.pulses;
  }
  return [...groups.values()]
    .filter(group => group.count >= 2)
    .sort((a, b) => a.representative.chip - b.representative.chip ||
      a.representative.voice - b.representative.voice || b.count - a.count);
}

/** `tailSeconds`: how much release to keep after gate-off (stops early at the voice's next note). */
export function createSidInstrumentExcerpt(trace, candidate, model, { tailSeconds = 0.25 } = {}) {
  const { chip, voice, startCycle, gateOffCycle, startEventIndex, initialRegisters } = candidate.representative;
  const base = (voice - 1) * 7;
  const { clock, clockHz, elapsedCycles } = trace.completion;
  const filter = [0, 0, 0, 0];
  for (let i = 0; i < startEventIndex; i++) {
    const event = trace.events[i];
    if (event.chip === chip && event.register >= 21 && event.register <= 24) {
      filter[event.register - 21] = event.value;
    }
  }

  let stopCycle = Math.min(elapsedCycles, gateOffCycle + Math.round(clockHz * tailSeconds));
  // Keep setup writes distinct on the emulated bus before replaying the gate.
  const setup = [
    ...initialRegisters.map((value, i) => [base + i, i === 4 ? value & 0xfe : value]),
    ...filter.map((value, i) => [21 + i, value]),
  ];
  const lead = setup.length * 4;
  const events = setup.map(([register, value], i) => ({ cycle: i * 4, chip, register, value }));
  let gated = false;
  for (let i = startEventIndex; i < trace.events.length; i++) {
    const event = trace.events[i];
    if (event.cycle > stopCycle) break;
    if (event.chip !== chip) continue;
    const { register, value } = event;
    if (register === base + 4) {
      const nextGate = Boolean(value & 1);
      if (i > startEventIndex && !gated && nextGate) {
        stopCycle = event.cycle;
        break;
      }
      gated = nextGate;
    }
    if ((register >= base && register <= base + 6) || (register >= 21 && register <= 24)) {
      events.push({ ...event, cycle: lead + event.cycle - startCycle });
    }
  }
  return {
    schemaVersion: 1,
    kind: 'sid-instrument-excerpt',
    timebase: 'c64-cycles',
    source: trace.source,
    instrument: { chip, voice, waveform: candidate.waveform, matches: candidate.count, model },
    sourceStartCycle: startCycle,
    sourceGateOffCycle: gateOffCycle,
    sourceEndCycle: stopCycle,
    completion: { clock, clockHz, elapsedCycles: lead + stopCycle - startCycle },
    events,
    note: 'Reconstructed from a reset SID. Shared filter, ring modulation and oscillator sync may sound different from the source.',
  };
}

/**
 * The excerpt as a keyboard script for SID 1 voice 1: [seconds, register, value] with voice
 * registers as 0–6 and the routing bit moved to voice 1, plus the tune note (MIDI, fractional).
 */
export function excerptKeyboardScript(excerpt) {
  const { voice, model } = excerpt.instrument;
  const base = (voice - 1) * 7;
  const clockHz = excerpt.completion.clockHz;
  let frequency = 0;
  const writes = [];
  for (const { cycle, register, value } of excerpt.events) {
    let target = register;
    let byte = value;
    if (register >= base && register <= base + 6) target = register - base;
    else if (register === 23) byte = (value & 0xf0) | (value & (1 << (voice - 1)) ? 1 : 0);
    else if (register < 21 || register > 24) continue;
    if (target === 0) frequency = (frequency & 0xff00) | value;
    if (target === 1) frequency = (frequency & 0xff) | (value << 8);
    writes.push([cycle / clockHz, target, byte]);
  }
  const first = excerpt.events.find(e => e.register === base + 4 && e.value & 1);
  // Pitch at gate-on (frequency registers are set before the gate).
  const hz = frequency * clockHz / 16777216;
  let gateFrequency = 0;
  for (const e of excerpt.events) {
    if (first && e.cycle > first.cycle) break;
    if (e.register === base) gateFrequency = (gateFrequency & 0xff00) | e.value;
    if (e.register === base + 1) gateFrequency = (gateFrequency & 0xff) | (e.value << 8);
  }
  const gateHz = (gateFrequency || frequency) * clockHz / 16777216 || hz;
  return { writes, model, note: gateHz > 0 ? 69 + 12 * Math.log2(gateHz / 440) : 60 };
}
