# C64-inspired factory sound bank

**Status:** **30-sound core bank** — 24 original new presets across Bass, Keys, Leads and Drums (six per group), plus the six original Project6581 factory sounds. **Ten additional layer presets** (IDs `complex-layer-*`) demonstrate **Layer (per SID)** routing; see the README factory section. **40 factory sounds total** on `main`. **Owner iPad listening (2026-11-16):** presets reported sounding fine in regular use; formal per-preset audition matrix still optional for HVSC-close tuning.

These are **original patches**, not reproductions or extracted settings from commercial games. **Step D references:** [c64-soundtrack-references.md](c64-soundtrack-references.md) (HVSC subtunes / listen windows) and [factory-audition-matrix.js](../src/factory-audition-matrix.js) (low/mid/high phrases per preset). Register traces remain manual when tuning a patch toward a reference.

The preset browser groups sounds as **Bass / Keys / Leads / Drums / Pad / FX**. Legacy Lead, Pluck and Pad presets appear under Leads or Keys without changing their stored metadata or preset IDs. Factory entries are defined in code and save/load through preset JSON **schema version 5** (imports still accept v3/v4).

## Expanded sound selection

| Group | Sound | Design intent | Quick audition |
| --- | --- | --- | --- |
| Bass | Tight Pulse Bass ✓ | Short, narrow pulse | C2, G2, C3 |
| Bass | PWM Drive Bass | Moving pulse-width texture | Hold C2, then repeat |
| Bass | Filtered Saw Bass | Low, rounded sawtooth | C2, F2, C3 |
| Bass | Hollow Square Bass | Band-pass hollow pulse | Hold C2 and C3 |
| Bass | Octave Runner Bass | Built-in four-step octave movement | Hold C2, then E2 |
| Bass | Warm Triangle Bass | Gentle low triangle | C2, G2, C3 |
| Keys | Shimmer PWM Keys ✓ | Soft PWM texture | C3, E4, G4 |
| Keys | Chip Pluck Keys | Quick, percussive pluck | Repeated C4, E4 |
| Keys | Bell Keys | Decaying triangular bell approximation | C4, C5, G4 |
| Keys | Chord Stab Keys | Two-oscillator unison chord stacks | C4–E4–G4 together |
| Keys | Organ Keys | Polyphonic held chords | Hold C4–E4–G4 |
| Keys | Slow Glass Pad | Slowly opening, modulated sustain | Hold C4–E4 |
| Leads | Bright Pulse Lead ✓ | Narrow, clear pulse lead | C4, G4, C5 |
| Leads | Nasal PWM Lead | Resonant, animated narrow pulse | Hold C4 and G4 |
| Leads | Smooth Legato Lead | Triangle with no-retrigger transitions | Overlap C4→E4→G4 |
| Leads | Tremolo Pulse Lead | Volume LFO creates audible amplitude tremolo | Hold C4 |
| Leads | Octave Chase Lead | Four-note Game Arp octave pattern | Hold C4 |
| Leads | Filtered Saw Lead | Resonant saw with moving cutoff | Hold C4, G4 |
| Drums | Noise Snare ✓ | Short filtered noise burst | Rapid C3, C4 hits |
| Drums | Low Thud Kick | Short low-pitched triangle | Repeat C1/C2 |
| Drums | Closed Noise Hat | Very short, high-passed noise | Rapid C4 |
| Drums | Open Noise Hat | Longer high-passed noise decay | C4 taps with space |
| Drums | Noise Clap | Short band-pass noise with amplitude modulation | Repeat C4 |
| Drums | Low Tom | Longer decaying triangular low tone | C2, G2 |

✓ means a prototype from the earlier four-sound batch. It **does not** imply the complete new bank has been acoustically verified.

The six original presets remain unchanged: Deep Bass, Arcade Lead, Chiptune Pluck, Pulsing Pad, Soft Flute and Filter Motion. The latter legacy categories are mapped into browser groups only.

## Current synthesis limitations

- **Static pitch:** A note's oscillator frequency does not have its own programmable envelope. The kick and tom are short triangular tones, not true descending pitch-swept SID drums. Noise clap/snare/hat patches are filtered noise approximations.
- **Octave phrases:** The octave bass and lead use the existing four-step Game Arp, producing discrete pitches rather than smooth bends. Neutral/reset Game Arp steps remain unchanged.
- **Tremolo is not vibrato:** The Tremolo Pulse Lead modulates **volume**; it does not modulate pitch.
- **No sampled soundtracks:** The presets use the existing SID controls and reSIDfp engine. No game music or copyrighted instrument samples are bundled.

See the [programmable pitch envelopes roadmap](../ROADMAP.md#programmable-pitch-envelopes-engine-shipped-presets-and-drums-open) for the separate feature needed to recreate fast kick/tom pitch falls and more expressive lead effects.

## iPad listening and interaction checks

**Owner sound pass (2026-11-16):** See [ipad-safari-qa.md](ipad-safari-qa.md) **Factory bank listening (Step D)**.

- [x] Audition factory patches in musical use on iPad Safari; owner reports levels and timbres sound fine (qualitative; not every phrase in `factory-audition-matrix.js`).
- [ ] Formal low, middle and high note pass per preset with recorded pass/adjust notes.
- [ ] Confirm the grouped preset picker scrolls and remains usable in iPad portrait and landscape, with the keyboard still accessible.
- [ ] Check rapid retriggers, release tails, Game Arp patterns, polyphonic chords, Stop All and switching between sounds while a note is held.
- [ ] Pay special attention to PWM audibility, note clicks, high-pass hats, noise-clap timbre, and filter/resonance differences between 6581 and 8580.
- [ ] Verify all saved version-3 user presets, import/export round trips and existing legacy sounds still work. No unexpected playback on selection.
- [ ] For any game-specific comparisons, document original C64 composer/subtune/time range and observable sound characteristics before claiming a match.

## Later improvements

Develop [programmable pitch envelopes](../ROADMAP.md#programmable-pitch-envelopes-engine-shipped-presets-and-drums-open) as an independent PR. Once available, revise kick/tom patches using genuine frequency sweeps. Investigate sequenced noise bursts or waveform changes only if the current controls cannot produce an adequate snare/clap. Subsequent expansion should be based on listening rather than patch counts alone.
