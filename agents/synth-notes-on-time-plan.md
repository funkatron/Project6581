# Synth and arp notes on time: implementation plan

Written 2026-12-31 · branch `docs/synth-notes-on-time-plan` · from `main` 0.215.1 (`8ce9abf`) · follows [drum-hits-on-time-plan.md](drum-hits-on-time-plan.md), which left SID 1 to 3 out.

**Tier:** Standard. It changes how every synth note starts. No saved keys, presets or settings change. **Approved by Edward, 2026-12-31. The arps (S3) are not merged before he has listened.**

## 1. Goal and scope

**Goal:** a Game Arp or Root Arp note starts within -4 to +5 ms of its step, as the drums do. Today most start 31 to 34 ms late, so an arp drags behind the drums.

**Live notes** (keyboard, pads, MIDI) get what can be given without delaying them: a voice that has rested starts at once.

**Out of scope:** the drums, the engine (no WASM rebuild, no change to reSIDfp), levels of patches, the page's timing, the website's samples (their own job afterwards, in `project6581-site`).

## 2. Measured (*ran*, 2026-12-31)

The real worklet and engine in Node, 0.215.0, one voice on SID 1, a steady high tone so that the level can be read every 0.5 ms. "Late" is more than 5 ms after the step. "New" is the design in section 4, written by a prototype outside the repository.

| Case (patch shape, step length, step) | Today: late | Today: middle value | New: late | New: range | New level / today's |
| --- | --- | --- | --- | --- | --- |
| Pluck, 100 / 75 / 50 %, 125 ms | 37 of 39 each | 33 ms | 0 | -1.0 to 1.5 ms | 1.01 |
| Bass, 100 %, 125 ms | 38 of 39 | 32.5 ms | 0 | -1.5 to 1.0 ms | 1.01 |
| Bass, 75 and 50 %, 125 ms | 39 of 39 | 32.5 ms | 0 | -1.0 to 1.5 ms | 0.99 |
| Slow decay, 100 / 75 / 50 %, 125 ms | 39, 30, 39 of 39 | 31 to 32.5 ms | 0 | -1.5 to 1.0 ms | 0.97, 0.97, 0.79 |
| Long release, 100 / 75 / 50 %, 125 ms | 39 of 39 | 31.5 to 32 ms | 0 | -2.0 to 1.5 ms | 1.00, 1.00, 0.93 |
| Bass, 100 %, 62.5 ms and 47 ms | 38 of 39 | 32 ms | 0 | -2.0 to 1.0 ms | 1.01, 1.00 |
| **Bass, 50 %, 62.5 ms and 47 ms** | 13 and 11 of 39 | notes mostly missing | 0 | -1.5 to 1.0 ms | **3.40, 3.17** |
| Bass, 75 %, 44.1 and 96 kHz, 6581 and 8580 | 36 to 39 of 39 | 31.5 to 33 ms | 0 | -2.0 to 1.0 ms | 0.99 |

Two things to hear, not only to measure:

- **Fast short steps come out about three times stronger (10 dB).** Today the gate closes before the late attack arrives, so most of the note never sounds.
- **A tail loses up to its last 37 ms** when the step is shorter than 100 % and the release is long.

## 3. Cause (*ran*)

The envelope's rate counter is never reset. A note's attack needs it below the attack rate's period. After a note it runs at the decay or release rate's period, usually longer, so the attack waits until it has wrapped: 32,768 cycles, 33.3 ms. It is how the chip works, and reSIDfp is right to do it.

| Prototype | Result |
| --- | --- |
| Decay = attack at the gate, nothing else (the drums' second half) | still late |
| Voice prepared 20 ms before the step | every note 12 to 14 ms late: 33 minus 20 |
| Voice prepared 34 ms or more before | no note late |
| Three voices in rotation, as the drums | on time once each voice has been used, but patches use all three voices |

So a voice needs its counter on the shortest period (rate 0) for 33.3 ms before the gate.

## 4. Design

**While a note is held, its voice can be prepared without a sound.** At the sustain level the decay rate only keeps the counter running. Writing decay 0 there brings the counter to the shortest period and leaves the level alone. C64 music drivers' "hard restart" cuts the note instead; that is needed only once the note has been released.

```
step n                                    next step - 37 ms         step n+1
 | gate on                                    | prepare               | gate on
 | AD: decay = attack, SR: sustain 15         |                       |
 | next block: the real AD and SR             |                       |

 still held at "prepare"      ->  AD = attack, decay 0   (silent)
 released before "prepare"    ->  SR = 0, AD = 0         (ends the tail)
 released after "prepare"     ->  SR = sustain, release 0, then gate off
```

| # | Decision | Why |
| --- | --- | --- |
| 1 | The register part is a new layer in `src/residfp-worklet.js`, `synthVoices(e)`, for SID 1 to 3 only, between `drumVoices` and `trackReleases` | One place for page notes, arps and threaded render. `UnisonSidController` keeps writing the patch's values |
| 2 | **At every gate 0 to 1:** `AD = attack·16 + attack`, `SR = $F0 + release`; the real values at the start of the next block | One rested voice in ten is late without it (drums' plan, section 3) |
| 3 | **Prepare 37 ms before the next sequenced note**, on the voices that note will use | 33.3 ms plus up to one block of 2.9 ms at 44.1 kHz |
| 4 | A step too short for 37 ms is prepared as soon as the real values of decision 2 are written | Measured on time down to 47 ms steps |
| 5 | A voice whose release has ended rests at `AD = 0`, `SR = 0` | Live notes on it start on time, with no delay added |
| 6 | Nothing is prepared when the next step is a rest, or no note is held for it | The last note keeps its own release |
| 7 | Live notes on a voice that still sounds stay late | No warning, and delaying them is worse to play |

**Corrections to the handoff's outline**

- There are no tied steps (*read*: `src/worklet-game-arp.js`, `src/worklet-generators.js`). A 100 % step releases its note in the same block in which the next one starts, also in Legato mode, because `playOne` releases its earlier note first. So a plain restart 40 ms ahead would cut a third of each 1/16 note at 120 BPM.
- Glide, wave steps and the pitch envelope start with the gate and write other registers. They do not move against the gate.

## 5. Steps

Each step is one pull request and leaves `main` working. S1 and S2 can be merged on their checks and Edward's word; S3 and S4 wait for his ears.

### S1. A check that fails today

- **New `scripts/synth-note-timing.mjs`**, on the model of `scripts/drum-hit-timing.mjs`.
  - `loadWorklet({sampleRate})` from `scripts/drum-sequence-node-render.mjs`; load `dist/residfp.wasm`; set each chip's model.
  - Notes through the real path: `node.port.onmessage` with `{type:'note-op', op:'init', options}`, one `{op:'live', chip, values}` for each of SID 1 to 3, the transport through `createMirrorSender().syncTransport(...)`, then `{type:'sequencer-generators', action:'run', run:1, firstAt, rootOn, gameOn, route, arpRoute, voiceEnabled, …}`. Shapes: `src/worklet-note-controller.js`, `test/worklet-generators.test.js`.
  - Test voice: sawtooth, no filter, steps on notes 96 and 98, so that the level can be read every 0.5 ms.
  - Exports `noteOnsetMs(pcm, stepFrame, sampleRate)`: from the lowest level between -4 and +45 ms, the first 1 ms window that has made 30 % of the rise to the note's peak; `null` when nothing rises. Exports `measureNoteTiming(options)` and `SYNTH_TIMING_CASES`.
  - Cases: the four shapes of section 2 at 100, 75 and 50 %; steps of 125, 62.5 and 47 ms; a pattern with rests; Unison 3; a three-note chord through the Root Arp; Root Arp alone; route All, Layer and one SID.
  - Prints one line for each case. Exits 1 when a note is outside `EARLIEST_MS` (-4) to `LATEST_MS` (5), both imported from `drum-hit-timing.mjs`. Options `--sample-rate HZ`, `--model 6581|8580`, `--report` (print only, exit 0).
- `package.json`: script `synth-notes:timing`.
- **Done when:** on `main` it reports about 33 ms late for the cases of section 2 and exits 1. If it does not, stop: the plan's cause does not hold on the real path. It is not in CI yet.
- **Built 2026-12-31, and it holds** (*ran*, `npm run synth-notes:timing`): at 48 kHz 1,008 of 1,149 notes are off time, 1,018 at 44.1 kHz and 1,039 at 96 kHz, the same on both models; the late ones start 32 to 33 ms after the step (middle value; 99 in 100 between 30 and 34 ms). Every gate opens on its step (0 to 2.7 ms early, the block's start), so the delay is in the envelope. With a prototype of section 4 outside the repository, the same check finds 0 of 1,149 off time at all three rates on both models (-2.0 to 1.3 ms at 48 kHz).
  - The run's first note, on a rested voice, is late at 48 kHz and on time at 44.1 and 96 kHz: probably the one-in-ten miss that decision 2 is for (*inferred*).
  - "Without a clear start" is a note whose level rises by less than a fifth: a slow decay that is still loud, or a gate that closes before the late attack.
  - For route All and Layer each SID is measured with the other two muted. Unison 3 on one SID shows only the first of its three voices.

### S2. The layer, and live notes (`src/residfp-worklet.js`)

- **New `synthVoices(e)`** returns `Object.create(e, {sid_write, sid_init, sid_reset?})`. In `load()`: `this.drumVoices(this.synthVoices(this.trackReleases(active)))`.
- State for each of nine voices: `ad`, `sr` (as last written from above), `gate`, `prepared` (boolean), `restAt` (frame, or Infinity). One list `this.synthVoiceDeferred` of `{voice, frame}`.
- `sid_write(register, value)` for chips 0 to 2, voice registers 0 to 20:
  - Offset 5 or 6: store. Pass on, except while a deferred entry for the voice waits (the entry sends it), and except while `prepared` (offset 5 passes `value & 0xf0`) or resting (nothing passes).
  - Offset 4, gate 0 to 1: `prepared = false`, `restAt = Infinity`; write the values of decision 2, then the control byte; add a deferred entry unless both equal the real ones.
  - Offset 4, gate 1 to 0: send a waiting deferred entry first. If `prepared`, write `SR = sr & 0xf0` before the control byte. Set `restAt = currentFrame + releaseFrames(sr)`, with `RELEASE_MS`, `RELEASE_SILENCE_MARGIN` and `RELEASE_SILENCE_PAD_MS`, as `ReleaseSilencer.releaseFrames` has them.
  - Everything else passes unchanged. `SidRegisters.noteOn` writes the control byte without and then with the gate: only the second is a gate 0 to 1.
- **New `runSynthVoices()`**, called in `process()` after `runDrumVoiceDeferred()`: sends deferred entries with `frame < currentFrame`; for a voice with `restAt <= currentFrame` writes `SR = 0`, `AD = 0`.
- `sid_init`, `sid_reset`: forget everything.
- **Tests, new `test/synth-voices.test.js`** (fake engine as in `test/drum-voices.test.js`): order and values at the gate; the real values one block later and not before; a note-off in the gate's own block sends the real values first; an envelope change while held; rest after the release and not before; the next note gets its own `AD` and `SR`; SID 4 to 6 and registers `$15` to `$19` pass unchanged; `sid_init` forgets.
- Rendered, skipped without the engine file: live notes with a rested voice between them start within -4 to +5 ms. A held note's level 50 ms after its start and its release are within 3 % of `main`.
- **Done when:** these pass, `npm run drum-audio:timing` passes at 44.1, 48 and 96 kHz, and `npm test` and `npm run lint` pass.
- **Built 2026-12-31.** Live notes with a pause between them: 0 of 60 off time at each of the three rates on both models (*ran*; before, 54 to 59 of 60). Three things differ from the text above:
  - `prepared` is left to S3, where its first caller is.
  - The state of a waiting envelope is kept with its voice (`gateFrame`), not in a list.
  - A voice that has not played yet counts as resting, so loading a patch does not wake its counter.
- The pause a voice needs: its release time and a quarter, 30 ms, and then up to 33 ms.
- Until S3, a phrase's first note after a pause is on time while the notes after it are late.

### S3. The arps

- **`src/unison-sid-controller.js`, new `previewSlots({chipMask, layerChip, layerGroup}, releasingToken)`**: the slots `noteOn` would take once that token's note is gone. Changes nothing. Mono and Legato: `stackSlots(0, slotMap)`; Duo and Poly: the lowest free index; layers through `layerPlan`, as `noteOnLayer`. `[]` when every place is taken by other notes.
- **`src/worklet-note-controller.js`**: new option `prepareVoices = () => {}` and new method `prepare({chipMask, layerChip, layerGroup}, token)`: calls `prepareVoices(controller.previewSlots(...))`.
- **`src/worklet-game-arp.js`**: new `nextGameGate(sequence)`: whether the next step has its gate on.
- **`src/worklet-generators.js`**:
  - `const PREPARE_MS = 37`.
  - The step clock gets `get nextFrame()`: the frame of the step not yet due, or null.
  - In `block(blockEnd, …)`, after the due steps: for the clock that sounds (Game, or Root when the Game Arp is off), once for each step, when `nextFrame - PREPARE_MS·sampleRate/1000 < blockEnd` and the next step will sound (game: `nextGameGate`, and a root from the same rule as `gameStep`; root alone: `arpNotes(transport)` or `chordNotes()` not empty): call `notes.prepare(...)` for the route's chips, split into layers exactly as `play()` does. Move that split into one function that both use.
  - Not in the block of the step itself: the real `AD` and `SR` come one block later (decision 4).
- **`src/residfp-worklet.js`**: `prepareVoices: slots => this.prepareSynthVoices(slots)`. For each slot below 9: gate open: `prepared = true`, write `AD = ad & 0xf0`. Gate closed: write `SR = 0`, `AD = 0`.
- `src/sequencer-worklet-modules.js`: version 11 to 12, because the page checks the modules it gets.
- **Tests:** `test/unison-sid-controller.test.js`: `previewSlots` equals what `noteOn` then takes, for every mode, voice count, unison and route. `test/worklet-generators.test.js`: one prepare for each sounding step, 37 ms ahead; none before a rest, after the last key is let go, or after stop; a changed route prepares the new chips. The existing written-out note lists stay as they are.
- `.github/workflows/drum-audio.yml`: run `synth-notes:timing` at the three rates after `drum-audio:timing`; add `scripts/synth-note-*.mjs` and `test/synth-voices.test.js` to `paths`.
- **Done when:** S1's script passes at 44.1, 48 and 96 kHz on both models.
- **Built 2026-12-31**, waiting for Edward's ears: 0 of 1,209 notes off time at the three rates on both models (*ran*; -2.0 to 1.3 ms at 48 kHz). What differs from the text above:
  - **A slow attack is left as it was** (attack rate 4, 38 ms, or longer: `LAST_PREPARED_ATTACK`). The first build cut a pad's tail before each step, and its next attack then started from silence: Slow Glass Pad under an arp was 12 dB quieter. Such a note can still start up to 33 ms late, inside a swell that is longer than that. Of the 94 factory patches under a 1/16 arp at 75 %, seven were 1.5 to 6 dB quieter before this, none after.
  - `unprepare()` beside `prepare()`: voices got ready go back to their own envelope when no note follows (last key let go, stop, changed route) or another voice took it. This is the remedy of the fifth risk in section 6.
  - `nextGameGate` also takes the Root Arp's trigger, because that can restart the phrase on the next step.
  - CI runs the timing check at the three rates on the 6581; the 8580 gives the same times.

### S4. Ears, before S3 is merged

- One private listening page. Pairs from the same build with and without S2 and S3, order hidden, equal start, no level matching: Chiptune Pluck with Adventure and with the Electro Funk groove; Step Arp Keys; Tight Pulse Bass with Sweep Riff; a fast 1/32 phrase at 50 %; a patch with a long release at 75 %; a live phrase.
- Then a preview for the iPad.
- Page, 2026-12-31: seven pairs at https://claude.ai/artifact/EvwYL2zg6xCCLH5wqCT2Rq. One performance each, captured from the real app in Chrome and rendered with the worklet before S2 and after S3; before the effects.
- **Done when:** Edward has picked for each pair and given his word.

### S5. Records

`ROADMAP.md` ("Drum hits on time" gets a synth part, with section 2's table and the values after S3), `docs/live-sid-engine.md` (two lines on prepared voices), help text only if Edward wants the change named. Versions: S1 patch, S2 and S3 minor.

## 6. Risks

| Risk | What to look at first |
| --- | --- |
| A patch still decaying when it is prepared: its level holds for up to 33 ms, then drops to the sustain level at once | The slow decay row: 0.79 at 50 %. If Edward hears it, prepare such a voice only when the decay has had time to end, and accept that note late |
| Fast short phrases are much louder than now | S4's 1/32 pair. If too loud, that is a level question for the patch, not for the timing |
| `ReleaseSilencer` reads `SR` to know when a release ends | It sees every write of this layer, since it sits below it; its test must still pass |
| MIDI clock moves a step closer than 37 ms | That one note is late by the difference |
| The player lets the last key go inside the 37 ms | The note's release is cut short. Check at the note-off whether the next step still sounds, and send the real `SR` if not |
| Threaded render | The writes take the same way as today's. Run S1 once with `threadedConfig` if the Node harness allows it; otherwise listen in the browser |

## 7. Edward's decisions

1. **Always on**, no setting (Edward, 2026-12-31), as for the drums, where timing was a fix and not an option. Saved patches with an arp will sound tighter, and fast short phrases stronger.
2. **After the listening test** (Edward, 2026-12-31): "Merge", for S2 and S3, so the shorter tails and the louder fast notes stay. He did not give a pick for each pair.
3. **Slow attacks** (38 ms or longer) keep their old timing (Edward, 2026-12-31).

## 8. Not established

- Nobody has listened. Measured with one voice and a test tone, not with a whole patch, and not in a browser, on the iPad or against a real SID.
- The prototype wrote the registers itself. That the real path has the same delay is what S1 shows; another chat measured 36 to 40 ms for the Game Arp in Chrome on 0.212.0 (`claude/synth-notes-late-findings-2026-12-31.md` in the claude.ai project).
- Decision 5 (live notes on a rested voice) follows from the same measurements, but was not measured by itself.
- Unison, chords and the Root Arp were not measured.
