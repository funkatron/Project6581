import { extractSidNoteCandidates } from './extract-note-candidates.js?v=0.63.3+20261205T160225783Z';

const waveforms = ['Triangle', 'Saw', 'Pulse', 'Noise'];

export function discoverSidInstruments(trace) {
  const { notes } = extractSidNoteCandidates(trace.events, { endCycle: trace.completion.elapsedCycles });
  const groups = new Map();
  for (const note of notes) {
    if (note.gateOffCycle === null || note.gateOffCycle === note.startCycle) continue;
    const [, , widthLo, widthHi, control, attackDecay, sustainRelease] = note.initialRegisters;
    const pulseWidth = control & 0x40 ? ((widthHi & 15) << 8) | widthLo : null;
    const signature = [note.chip, note.voice, control & 0xfe, attackDecay, sustainRelease, pulseWidth];
    const key = signature.join(':');
    if (!groups.has(key)) {
      const waveform = waveforms.filter((_, bit) => control & (0x10 << bit)).join(' + ') || 'No waveform';
      groups.set(key, { representative: note, waveform, count: 0 });
    }
    groups.get(key).count++;
  }
  return [...groups.values()]
    .filter(group => group.count >= 2)
    .sort((a, b) => a.representative.chip - b.representative.chip ||
      a.representative.voice - b.representative.voice || b.count - a.count);
}

export function createSidInstrumentExcerpt(trace, candidate, model) {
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

  let stopCycle = Math.min(elapsedCycles, gateOffCycle + Math.round(clockHz * 0.25));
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
