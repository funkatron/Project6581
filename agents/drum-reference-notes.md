# Drum reference notes: how classic SID tunes build their drums

Written 2026-12-12 for K2 (`agents/drum-kits-plan.md`). Edward asked for "SID songs for inspiration". Claude can't listen, so it read the register writes instead. `scripts/sid-drum-study.mjs` ran each tune in libsidplayfp (reSIDfp, PAL) and traced every SID write. It then rebuilt the voice registers frame by frame (50 Hz) and grouped the drum hits by recipe. No tune data is checked in; the tunes came from HVSC (`https://hvsc.c64.org/download/sids/<id>`).

| Tune (HVSC id) | Composer | Drums found |
|---|---|---|
| Commando (149387) | Rob Hubbard | Yes |
| Monty on the Run (138098) | Rob Hubbard | Yes |
| Cybernoid II (118501) | Jeroen Tel | Yes |
| Turrican 2: The Final Fight (143058) | Markus Siebold, Stefan Hartwig | Yes |
| The Last Ninja (140487) | Ben Daglish, Anthony Lees | Yes (song 1; none found in song 3) |
| Wizball (157572) | Martin Galway | None detected in songs 1, 2 and 4 (no gate or noise edges that look like drums); not studied further |

Frame = 20 ms. Pitches are the voice frequency in Hz.

## 1. Hubbard (Commando, Monty on the Run)

- **Gate off after the first frame.** The release (R 8–11) makes the tail; sustain is usually 0.
- **Kick and bass-drum notes:**
  - Frame 1 is pulse (narrow, PW about 9–13 %), frames 2–3 are noise, then back to pulse.
  - The pitch flips up an octave and back every frame (0, +12, 0, +12 …), which roughens the tail.
  - A softer kick (Commando, Monty) is pulse at 50 % with a short noise burst and a slow fall of about 15 Hz per frame.
- **Snare:** noise only, about 230–250 Hz, with the same octave flip; ADSR 0/9–10/0/9–10.
- **Hats:** noise at 780–3100 Hz; ADSR 0/2/0/8 (very short decay, release tail). Open and closed differ mainly in pitch and in the octave jump on frame 5.
- **Sync and ring hits:** pulse+sync (about 1 kHz) or triangle+ring, with two frames of noise in the middle. This is a metallic "clank" used as a second snare or percussion.
- **Filter:** none on drums.

## 2. Tel, Siebold and Hartwig (Cybernoid II, Turrican 2): the "tracker kick"

- **Kick:**
  - Frame 1 is the previous waveform (triangle); frame 2 is **noise, high** (780–1000 Hz).
  - Frame 3 is **pulse at about 150 Hz**, then the pitch falls **in a straight line, about 30 Hz per frame**: 150 → 120 → 90 → 60 Hz.
  - Gate off after frame 3. ADSR 0/0/10–12/8: full level at once, and the release makes the tail.
- **Snare:** triangle > noise (high) > pulse > noise > pulse > noise, alternating each frame while the pulse falls.
- **Hat:** triangle+sync+ring with **one frame of noise at about 3.7 kHz** in the middle.
- **Low pulse kick (Tel):** pulse at 67 Hz; one noise frame at 3.7 kHz; then pulse with the pulse width sweeping up about 2.5 % per frame.
- **Filter:** the tunes use LP / LP+BP filters, but the drum voices are **not routed** through them.

## 3. Daglish (The Last Ninja)

- **Kick and tom:**
  - The gate stays on; the voice **alternates noise and triangle every frame**.
  - The noise stays at about 1 kHz; the triangle falls about **30 Hz per frame** (228 → 198 → 168 → 137 → 107 → 77 Hz).
  - ADSR 0/8/0/0.
- **Notes:** the player rewrites every register every frame. The filter (LP, resonance 15) sweeps elsewhere in the tune, but the drum voice is not routed through it.

## What this means for Project6581

1. **Every classic recipe switches waveform frame by frame:** noise for 1–2 frames, then pulse or triangle, sometimes alternating. Project6581's drum lanes have **one waveform (or mix) per hit, plus a pitch envelope**. They can't do this yet.
2. **Pitch falls in a straight line in Hz, not in semitones:** about 30 Hz per frame. On the pitch envelope that's a curve: 150 → 120 → 90 → 60 Hz is 0, −3.9, −8.8 and −16 semitones at 0, 20, 40 and 60 ms.
3. **Short gate, long release.** The tail comes from release after an early gate-off, not from decay.
4. **No filter on drums.** The character comes from waveform, pitch and envelope. Project6581's bus filters are an addition, not a copy.

### Options for K2

- **A. Approximate (no new feature):**
  - **Pulse Kick:** pulse with a pitch envelope 0 → −16 st over 60 ms, and a noise mix for the click.
  - **Sync hats:** sync and ring pulse at a high pitch.
  - **Rimshot:** a very short noise+pulse.
  - The classic one-frame noise burst can't be matched exactly; mixing noise in with another waveform gets close.
- **B. Add "wave steps" to drum lanes first:** a short per-hit table of up to 8 frames (20 ms each, or the tempo-free 50 Hz rate). Each frame has a waveform (noise, pulse, triangle, saw, with sync and ring) and an optional pitch and pulse width. The worklet drum path would write the control register each frame (`src/worklet-drums.js`). This would let the kits use the real recipes above. It's a new slice (K2a) with its own plan and tests: register writes per frame, timing under threaded render, and no clicks.
