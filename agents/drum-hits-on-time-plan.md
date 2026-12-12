# Drum hits on time: implementation plan

Written 2026-12-11 (night), built 2026-12-12 · branch `drum-hits-on-time` · starts from `main` v0.105.0 (`2519626`) · ROADMAP "Planned: drum hits on time (SID envelope delay)"

## 1. Goal and scope

**Goal:** every drum hit (pad, grid tap, sequencer; page path and worklet path; threaded render on or off) starts within one render block of its step. Today most start about 33 ms late.

**Out of scope:** drum sounds, levels, the melodic SIDs, the native engine (no WASM rebuild), the page's drum code, `createDrumPlayer`, `UnisonSidController`.

## 2. Measured on `main` (Node render, real worklet and reSIDfp, 120 BPM, 48 kHz)

Onset minus step time; "late" is more than 5 ms.

| Pattern | Late | Values (ms) |
|---|---|---|
| Kick on 1, 5, 9, 13 (2 bars) | 7 of 8 | 0.5, then 32.3–33.5 |
| Kick on every step | 31 of 32 | 0.5, then 31.3–33.5 |
| Snare on odd steps | 14 of 16 | 32.3–35.0; two near 1 |
| Closed hat on odd steps | 14 of 16 | 32.3–35.0; two near 0 |
| Open hat on 3, 7, 11, 15 | 6 of 8 | 32.0–34.3 |
| Closed and open hat alternating | 14 of 16 | 31.5–34.3 |

## 3. Cause, in two parts (both measured with raw register writes)

1. **A voice that is still releasing, or was left at its drum's release rate, is late.** The envelope's rate counter is never reset. After a hit it runs at the release rate's period (32 cycles and up); the attack (rate 0) needs it at 9 or below, otherwise it waits for a wrap (32,767 cycles, 33 ms).
2. **Even a rested voice is late one time in ten.** For the first cycle after the gate opens, the SID compares the counter with the **decay** rate, not the attack rate. A rested voice's counter loops over 10 values; on one of them the attack's match is skipped. Kick (attack 0, decay 0: the same rate) never showed it; snare and hats (decay 4, 8, 9) did.

Prototype results (same harness, raw writes):

| Variant | Late hits |
|---|---|
| Today (voice 1 only) | 70 of 90 |
| Rotate three voices, restart each after its release | 21 of 90 |
| Rotate, and restart the previous voice at the next hit | 13 of 90 (the one-in-ten of part 2) |
| The same, plus decay = attack at the gate, real values one block later | 0 of 118 at 125 ms steps (three open-hat readings under review, see Risks) |

## 4. Design

One new wrapper around the engine's `sid_write`, in `src/residfp-worklet.js`, for SID 4–6 only. Everything above it (page, controller, drum player, pitch envelopes, LFOs, priming) keeps writing **voice 1** of each drum SID, exactly as today. The wrapper sends those writes to one of the chip's three voices.

```
page / drum player / pitch envelope      (voice 1 registers, unchanged)
        │ sid_write
   scaleVolume → drumVolume → drumVoices (new) → trackReleases → engine
                               │ writes voice 1, 2 or 3
```

**Decisions**

| # | Decision |
|---|---|
| 1 | **Where:** in the worklet, at register level. One place covers the page path, the worklet path and threaded render, and works when the sequencer self-test fails. |
| 2 | **Each hit takes the next voice** (1 → 2 → 3 → 1). A hit is a gate bit going from 0 to 1 on voice 1's control register. |
| 3 | **The previous voice is restarted at the new hit:** its `SR` and `AD` are set to `$00` (its gate is already off). It fades within 6 ms once its counter allows (39 ms at most) and is then rested. This is also the choke: one hit at a time per drum SID, as today, where the next hit took the voice over. |
| 4 | **At the gate the voice gets `AD = attack·16 + attack` and `SR = $F0 + release`**; the real `AD` and `SR` follow at the start of the next block. Decay = attack removes the one-in-ten miss. Sustain 15 holds the level at the top for the fraction of a block between the attack's end (2,550 cycles) and the next block (2,627 cycles at 48 kHz, 2,859 at 44.1 kHz), so the hit's level and decay are unchanged. Skipped when decay already equals attack and sustain is 15. |
| 5 | **Filter routing:** when a write to `$17` routes voice 1 through the filter, all three voices are routed (bits 0–2); when it doesn't, none are. |
| 6 | **Writes while no hit is held** (frequency, pulse width, `AD`, `SR`, control without gate) are remembered and written to the next hit's voice, not to the old one. So the tail of the last hit no longer takes the next hit's pitch. |
| 7 | **Control `$00`–`$0F` (no waveform) without gate goes to all three voices:** Stop All, panic and `forceSilent` silence the whole chip. |
| 8 | **Writes to voice 2 and 3 registers of a drum SID from above are dropped.** Nothing writes them today except `forceSilent`'s control `$00`, which decision 7 covers. |
| 9 | **No change to `ReleaseSilencer`:** it already tracks all nine drum voices by register and parks each noise voice after its release. |
| 10 | **No saved keys, no preference.** Timing is a fix, not an option. |

**Limit:** a voice needs about 40 ms after it is restarted. A voice is reused two hits after its restart, so hits closer than 20 ms apart on one drum SID (a 1/16 note at 750 BPM) can still be late.

## 5. Steps

### D1. `drumVoices(e)` wrapper (`src/residfp-worklet.js`, changed)

- New constant near `DRUM_PARK_PAD_MS`: none needed. New method on `ReSidFpProcessor`, after `drumVolume(e)`:
  `drumVoices(e)` returns `Object.create(e, {sid_write, sid_init, sid_reset?})`.
- State per drum chip (index `chip − DRUM_CHIP_START`, 0–2): `voice` (0–2, starts at 2 so the first hit uses voice 0), `gate` (boolean), `shadow` (`Uint8Array(7)`: registers 0–6 as last written from above), `known` (bit mask of shadow entries written), and one list `this.drumVoiceDeferred` of `{chip, voice, frame}`.
- `sid_write(register, value)`:
  - `chip = register >> 5`, `offset = register & 0x1f`. Not a drum chip → `e.sid_write(register, value)`.
  - `offset === 0x17` → `e.sid_write(register, value & 1 ? value | 7 : value & ~7)`.
  - `offset >= 0x15` (other filter registers, `$18`) → pass through.
  - `offset >= 7` (voice 2, 3) → drop.
  - `offset !== 4` (0–3, 5, 6): store in `shadow`; if `gate`, write to the current voice (`chip·0x20 + voice·7 + offset`). For 5 and 6 while a deferred entry for this chip is waiting, the stored value is what the deferred write will send; write nothing now.
  - `offset === 4`, gate bit set, `gate` false → **hit:** (a) previous voice: write `+6 = 0`, then `+5 = 0`; (b) `voice = (voice + 1) % 3`; (c) write shadow 0–3 to the new voice (those marked in `known`); (d) `ad = shadow[5]`, `sr = shadow[6]`, `a = ad >> 4`; write `+5 = a << 4 | a`, `+6 = 0xf0 | (sr & 15)`; if either differs from the real value push `{chip, voice, frame: currentFrame}` to `drumVoiceDeferred`; (e) write `+4 = value & ~1`, then `+4 = value`; `gate = true`.
  - `offset === 4`, gate bit set, `gate` true → write to the current voice.
  - `offset === 4`, gate bit clear: if `gate` → flush this chip's deferred entry (D2), write to the current voice, `gate = false`. Else if `(value & 0xf0) === 0` → write `value` to all three voices. Else → store only (`shadow[4]`).
- `sid_init`, `sid_reset`: reset all state and clear `drumVoiceDeferred`, then call through.
- Wire in `load()`: `this.exports = this.scaleVolume(this.drumVolume(this.drumVoices(this.trackReleases(active))))`.
- **Done when:** `node --test test/drum-voices.test.js` passes (D3) and `test/release-silence.test.js`'s source assertion is updated to the new line.

### D2. Deferred `AD`/`SR` (`src/residfp-worklet.js`, changed)

- New method `runDrumVoiceDeferred()`: for each entry with `frame < currentFrame`, write the chip's `shadow[5]` to `voice·7 + 5` and `shadow[6]` to `voice·7 + 6` through the inner `e.sid_write` (kept in a closure by `drumVoices`), then remove it. An entry whose chip has since moved to another voice is dropped (that voice was restarted).
- Call it in `process()` directly after `this.runDrumPrimes()`, before the page's queued writes.
- **Done when:** unit test "real AD and SR arrive in the next block, not the same one" passes.

### D3. Unit tests (`test/drum-voices.test.js`, new; fake engine as in `test/drum-clicks.test.js`)

1. Three hits on SID 4 gate voices 1, 2, 3; the fourth gates voice 1 again (control registers `$64`, `$6B`, `$72`, `$64`).
2. A hit writes frequency and pulse width to the new voice, then `AD`, `SR`, control without gate, control with gate, in that order.
3. Snare values (`AD $08`, `SR $02`): at the gate `AD = $00`, `SR = $F2`; `runDrumVoiceDeferred()` in the same frame writes nothing; one block later it writes `$08` and `$02` once.
4. Kick values (`AD $00`, `SR $F2`-style equal case): nothing deferred.
5. The previous voice gets `SR $00` then `AD $00` at the next hit, before the new voice's writes.
6. Note-off (control without gate) goes to the voice that is sounding; frequency writes while held follow it; frequency writes after note-off write nothing until the next hit, which then uses them.
7. `$17`: `$F1` is written as `$F7`, `$F0` as `$F0`; `$15`, `$16`, `$18` unchanged.
8. Control `$00` without gate reaches all three voices; voice 2/3 registers from above are dropped.
9. Melodic SIDs (1–3) pass through unchanged, every register.
10. `sid_init` and `sid_reset` start over at voice 1 and clear deferred writes.
11. A note-off in the same block as its hit sends the real `AD`/`SR` first.

### D4. Rendered timing test (`test/drum-clicks.test.js` pattern, in `test/drum-voices.test.js`; skipped without `dist/residfp.wasm`)

- Helper `onsetMs(pcm, stepFrame)`: first 1 ms window, from 4 ms before the step, whose peak-to-peak passes the level before the step plus 20 % of the hit's rise.
- Cases, each 2 bars at 120 BPM: kick every step; snare odd steps; closed hat every step; closed and open hat alternating; factory-like kick 1, 5, 9, 13.
- Assert: every onset between −4 and +5 ms.
- Sound unchanged: for kick, snare and closed hat, peak-to-peak of an isolated hit (steps 500 ms apart) within 3 % of the value recorded on `main` before this change (numbers written into the test as measured).
- **Done when:** fails on `main` (31 of 32 kicks late), passes on the branch.

### D5. CI holds it (`.github/workflows/drum-audio.yml`, `scripts/`)

- New script `scripts/drum-hit-timing.mjs`: renders the D4 cases with `loadWorklet`/`pageMirrorMessages`, prints one line per case (late count, max), exits 1 if any onset is outside −4…+5 ms. Options `--sample-rate HZ`.
- `package.json` script `drum-audio:timing`.
- Workflow: one new step after "Analyze recordings vs profiles": `npm run drum-audio:timing`, then the same at 44100 and 96000. Add `scripts/drum-hit-timing.mjs` to the workflow's `paths` (already covered by `scripts/drum-sequence-*.mjs`? No: add `scripts/drum-hit-*.mjs`).
- **Done when:** the three runs print 0 late locally.

### D6. Checks that nothing else moved

- `npm test`, `npm run lint`.
- `npm run drum-audio:record` and `drum-audio:analyze` at 48, 44.1 and 96 kHz: profiles pass unchanged. If a profile fails only because hits moved 33 ms earlier, say so in the PR and update that profile deliberately.
- Idle hiss and DC with three voices routed: render 2 s with no hits before and after; peak and mean within 1 LSB-scale tolerance of `main` (numbers in the PR).
- `test/drum-clicks.test.js` rendered tests still pass (fade-outs, no DC step, hat levels).
- Sequencer self-test unchanged (`sequencer-support` version stays 10: the modules are not touched).

### D7. Docs

- `docs/daw-routing.md`: remove the "Known today … Clock offset around −30 ms" paragraph.
- `ROADMAP.md`: tick the three items under "drum hits on time", with the measured before/after.
- `docs/live-sid-engine.md`: two lines on drum SID voice rotation, if it describes drum voices.
- PR title `fix: drum hits start on time: each drum SID rotates its three voices` → patch bump, 0.105.1, version commit last.

## 6. Hands-on (Raiden, about 3 minutes, after the preview or merge)

1. Factory groove at 120 BPM against a DAW click or a metronome: kick lands on the click, not behind it.
2. Fast closed hats (1/16 at 160): even, no flam.
3. Open hat then closed hat: the open hat is choked, no click.
4. Pads: kick as fast as you can tap: every hit sounds, none swallowed.
5. Drum-clicks checklist sections A and C again (ends of hits, hard hits).

## 7. Risks

| Risk | What I check first |
|---|---|
| Three voices through the filter raise hiss or move DC | D6 idle render, before and after |
| Open hats repeated every step read 18 ms in the prototype (2 of 12) | Whether it is the onset detector on overlapping tails or a real delay; write-log and envelope-level render of that case |
| A choked hit's last 33 ms differs from today's | Listen (hands-on 3); compare rendered hat alternation with `main` |
| Hits under 20 ms apart | Documented limit; unit test shows no crash, no stuck gate |
| Pitch envelope on the kick (off by default) | Unit test 6 covers frequency writes following the sounding voice |

## 8. As built (differences from the plan)

- **D4 level check:** "within 3 % of `main`" was the wrong comparison. On `main` a late hit and an on-time hit of the same drum differ in level and length (closed hat peak 1,973 late, 1,153 on time; snare 8,269 late, 10,688 on time), because every later rate change of a late hit waits for a wrap too. The branch matches `main`'s **on-time** hits within 2 %. The test instead checks that three hits 2 s apart (one per voice) are alike within 15 % (measured: within 2 %).
- **Audible change to expect:** every hit now has the envelope its ADSR sets. Hats are shorter and quieter than the late hits were (closed hat peak about −5 dB, open hat about −2 dB); the snare is about 2 dB louder; the kick is unchanged in level.
- **D6 idle check:** with three voices routed, the idle output is quieter than on `main` (peak-to-peak 10 against 24 of 32,768). No hiss or DC step found.
- **D6 profiles:** the three drum fixtures pass their profiles unchanged at 48, 44.1 and 96 kHz.
- **`test/drum-node-render.test.js`:** its kick check read gate writes on register `$64` only; it now accepts the three voices' control registers.
- **Open hats on every step:** the 18 ms prototype reading is the onset detector: a new open hat over the full-level tail of the previous one does not rise by a fifth at once. All other fast cases read on time (kick every step at 200 BPM, closed hat every step at 240 BPM, three lanes on every step).
- **Timing result:** 112 hits in six patterns: 90 late on `main`, 0 on the branch, at 48, 44.1 and 96 kHz (−2.5…+2.3 ms).
