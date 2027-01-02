# Played notes on time, by taking turns: implementation plan

Written 2027-01-01 · from `main` 0.218.0 (`ba7c40d`) · follows [synth-notes-on-time-plan.md](synth-notes-on-time-plan.md), whose decision 7 left these notes late.

**Tier:** Standard. It changes how played notes start and end on some patches. No saved keys, presets or settings change. **Status: waiting for Edward's OK. No code before that, and no merge before he has listened.**

## 1. Goal and scope

**Goal:** on a patch whose note uses one voice of its SID, a played note (keyboard, pads, MIDI) starts within -4 to +5 ms, however soon it follows the last one. Today nearly every quickly repeated note starts about 33 ms late, and the few that are on time stick out as uneven.

**Idea:** the one the drums use (Edward, 2026-12-11). The note goes to the SID's next voice, which has rested, and the voice before it is ended and rests in turn.

| In scope | Out of scope |
| --- | --- |
| Mono and Legato notes that use one voice, with the SID's other two free: 18 of the 61 factory patches outside Drums and SFX with the arp off (17 Mono, such as Tight Pulse Bass, Chiptune Pluck and Soft Flute, and Smooth Legato Lead), and two with an arp | Poly and Duo (a later plan: take the place that has rested longest; tails must ring on) |
| Route Layer, when each SID plays one voice and its budget is one | Mono and Legato with Unison 2 or 3 on one SID: no free voices |
| | Arp notes: on time already, and they must come out exactly as now |
| | Attacks of 38 ms or longer: they keep their timing (Edward, 2026-12-31) |
| | The engine (no WASM build), patch levels, the drums |

## 2. Cause (*ran*)

After a note, a voice is ready only when its release has ended and its rate counter has come to rest: release x 1.25 + 30 ms + 33 ms. Tight Pulse Bass's release of 0.06 s is step 5, 168 ms on the chip, so it needs about 273 ms of silence. The middle value of the 61 patches is about 1 s. Normal playing never leaves that, so the limit covers almost every note, not a rare one.

## 3. Measured (*ran*, 2027-01-01)

The real worklet and engine in Node. "New" is the design in section 4, built in a copy outside the repository. On time is -4 to +5 ms. Notes at 30 per case, the first left out.

| Case (envelope, step, gap between notes) | Today | New |
| --- | --- | --- |
| Tight Pulse Bass, 268 ms, 0 to 220 ms | 1 to 8 of 57 | 29 of 29 (gap 54) |
| Lead with a 0.3 s release, 268 and 134 ms | 0 or 1 of 36 to 57 | 29 of 29 each |
| The same at 44.1, 48 and 96 kHz; 8580 at 44.1 and 48 | not measured | 29 of 29 each, -1.5 to 2.5 ms |
| Tight, 62.5 and 47 ms steps | not measured | 29 of 29 each |
| Pluck, slow decay, 0.8 s release, 125 ms steps | not measured | 29 of 29 each, -1.8 to 2.8 ms |
| Route SID 2; route All with one voice | not measured | 29 of 29 each |
| Arps: all 1,209 notes of `synth-notes:timing`, 48 kHz | on time | on time; two cases compared sample by sample are identical |
| Attack 0.1 s (pad) | - | identical to today |

Two voices in turn are not enough (0 to 36 of 36, by case). Three are.

**What changes in the sound**, same phrase, new against today:

| Case | Level | Peak |
| --- | --- | --- |
| Tight, 268 / 134 / 62.5 ms steps | +0.3 / +0.8 / +1.7 dB | +0.2 / +1.1 / +3.1 dB |
| Lead, 268 / 134 ms steps | +1.3 / +2.5 dB | +3.1 / +4.4 dB |

The level rises because 33 ms of each note are no longer missing. The peak rises probably because the old voice still fades for a few milliseconds under the new attack (*inferred*).

## 4. Design

| # | Decision | Why |
| --- | --- | --- |
| 1 | The choice of voice is made in `UnisonSidController`, behind a new option `takeTurns`, off by default | It knows mode, Unison and route. The page's shadow controller, the page's own writer and the worklet's self-test keep today's writes |
| 2 | Only `src/residfp-worklet.js` switches it on | The tail has to be ended by the worklet (decision 4). Without the worklet's note controller nothing changes |
| 3 | A note takes turns only when its slot map holds one slot, the mode is Mono or Legato, and the SID is 1 to 3 | Otherwise the other voices may be in use |
| 4 | When the next note starts on another voice, the voice left behind gets `prepareSynthVoices([slot])`, which exists: on a released voice it writes `SR` and `AD` `$00` and rests it | One voice today also ends its tail when the next note starts. It gives the left voice two notes of time to rest |
| 5 | An arp note stays on the voice the SID used last (`sameVoice: true`) | The arps' preparation is approved and works on the voice that is held |
| 6 | A slow attack (rate above 3) stays on the voice used last | It swells from the tail before it; from silence it would be quieter |
| 7 | If the last voice is still held by a note from another route, the new note takes that voice | As today: the newest note wins |
| 8 | Always on, no setting | As for the arps and the drums |

```
 voice 1  |== note A ==|~ tail ~|x ended, rests .....................|== note D
 voice 2                        |== note B ==|~ tail ~|x ended, rests ....
 voice 3                                              |== note C ==|~ tail
                                 ^ B starts: A's tail ends, as it does today
```

Side effect: in **Active voices** on the SYNTH page the light moves from voice to voice, as the notes do.

## 5. Steps

One pull request, `feat:` (minor version). Tests first: cases 1 to 5 below must fail on `main`.

### T1. Timing cases (`scripts/synth-note-timing.mjs`)

- The Game Arp's step length goes through `validateSequence` (25 to 100 %) even for live notes, and refuses short gaps and long ones. In `renderSynthNotes`, give the transport `duration: live ? 100 : duration`. `playLive` keeps the real value.
- New exported `TURNS_TIMING_CASES`, added to `SYNTH_TIMING_CASES`, each `{arp:'live', notes:20}`:
  1. `bass`, `bpm:112, rate:2`, duration 80
  2. `bass`, `bpm:120, rate:4`, duration 75
  3. `long-release`, `bpm:120, rate:4`, duration 75
  4. `pluck`, `bpm:112, rate:2`, duration 100 (no gap)
  5. `bass`, `bpm:120, rate:4`, duration 75, `route:'sid2', hear:1`
- **Done when:** on `main` `npm run synth-notes:timing` fails these five, and only these.

### T2. The controller (`src/unison-sid-controller.js`)

- Import `closestRate` from `./sid-registers.js`. New constant `LAST_TURN_ATTACK_RATE=3`, with a comment that names `LAST_PREPARED_ATTACK` in `src/residfp-worklet.js` (the worklet file cannot import it).
- Constructor options `takeTurns=false`, `onVoiceLeft=()=>{}`. Field `lastVoice=[]`: per melodic SID, the slot its last one-voice note took. `configure()` clears it after `panic()`.
- New `nextSlots(slots, slotMap, getter, sameVoice)` returns the slots to play:
  - `slots` unchanged when `!takeTurns`, `slotMap.length!==1`, the chip is not melodic, or the chip has no `lastVoice`;
  - `[last]` when `sameVoice`, when `sounding.has(last)`, or when `getter` is given and `closestRate(getter(slots[0]).attack ?? 0.01) > LAST_TURN_ATTACK_RATE`;
  - else `[chip*3 + (last+1)%3]`.
- New `triggerNext(slots, note, getter, velocity, spread=null)`: with `takeTurns`, one slot, and another `lastVoice`, call `onVoiceLeft(last)`; store `lastVoice` (`undefined` for more than one slot); return `trigger(...)`.
- Use both, **after** the release of the earlier note, in three places: `noteOnLayer` (Mono and Legato), `noteOn` (Mono and Legato), and `noteOff`'s return to a key still held.
- Where `slotMap.length===1`, store the chosen slots as `currentSlotMap`, so that release, bend, detune, pulse and envelope edits reach the voice that plays. `layerStacks[chip].slots` holds them already.
- `noteOn` and `noteOnLayer` take `sameVoice=false`. `previewSlots` returns `nextSlots(..., null, true)` for Mono and Legato, so the arps prepare the voice they will take.

### T3. The worklet

- `src/worklet-note-controller.js`, `createWorkletNoteController`: option `takeTurns=false`; pass `takeTurns` and `onVoiceLeft: slot => prepareVoices([slot])` to the controller. `play()` adds `sameVoice:true`. The proxy does not change.
- `src/residfp-worklet.js`, `noteControllerApi()`: `takeTurns:true`. Correct the comment above `synthVoices`.
- `src/sequencer-worklet-modules.js`: version 12 to 13, because the page checks the modules it gets. Two tests name the number: `test/sid-startup.test.js` line 220 and `test/worklet-note-controller.test.js` line 199.

### T4. Tests

- `test/unison-sid-controller.test.js`, `takeTurns` on:
  - three notes one after another play on voices 0, 1, 2, and the fourth on 0; `onVoiceLeft` names the voice before, once, and after its gate has closed;
  - Mono with a key held: the new note, and the held one when it comes back, each take the next voice, and the last note-off closes the gate that is open;
  - bend, pulse and envelope edits reach the sounding voice;
  - stays put: slow attack, `sameVoice`, a voice still held by another route;
  - Unison 2, Duo and Poly: the same writes as with the option off;
  - `previewSlots` with `takeTurns` equals what `noteOn` with `sameVoice` then takes.
- `test/worklet-note-controller.test.js`: an arp note after played notes stays on the last voice. The existing comparisons between page and worklet stay as they are, with the option off.
- `test/synth-voices.test.js` renders every case of `SYNTH_TIMING_CASES` (line 164), so it takes in the new ones by itself.
- `.github/workflows/drum-audio.yml` runs the script at three rates already. Its `paths` already cover every file changed here (`src/worklet-*.js`, `src/unison-sid-controller.js`, `src/residfp-worklet.js`). No change.
- **Done when:** `npm run synth-notes:timing` passes at 44.1, 48 and 96 kHz and on the 8580; `npm run drum-audio:timing`, `npm test` and `npm run lint` pass.

### T5. In the browser, then ears, before the merge

- Chrome, with the website's recorder (`tools/samples` in `project6581-site`): 16 takes of `bass-2`. **Done when** no note is more than 5 ms from its usual place in 15 of 16 takes. On 0.218.0 that was 0 of the first 16.
- Peaks: play each of the 18 patches with the bass or lead line at velocity 127 and read the peak before the output guard, on `main` and on the branch. **Done when** none goes over full scale that did not before. If one does, lower its trim in `src/factory-patch-trims.js` in a step of its own, with Edward's OK.
- A private listening page, today and new, order hidden: Tight Pulse Bass, Chiptune Pluck, Soft Flute, Smooth Legato Lead (played with gaps), a patch with glide, a fast trill.
- A preview for the iPad: play with both hands on a Mono patch, with an arp on and then off, with threaded render, with MIDI.
- **Done when:** Edward has given his word.

### T6. Records, in the same pull request

`ROADMAP.md` (a line under the synth notes in "Drum hits on time"), decision 7 in `synth-notes-on-time-plan.md` (points here), `docs/live-sid-engine.md` (two lines).

## 6. Risks

| Risk | What to look at first |
| --- | --- |
| Higher peaks (up to 4.4 dB measured) round off in the output guard | T5's peak check |
| A short overlap of two voices is heard as a click or a thicker attack | T5's listening page. If so: end the left voice a block before the new gate, and accept one block (2.7 ms) |
| Glide from the last pitch: the new voice has never held that pitch | `trigger` writes the start pitch itself, so it should not matter (*read*); T5 has a glide patch |
| A note hangs because release goes to another voice than the gate | T4's held-key tests |
| The three voices of a 6581 differ | reSIDfp gives them the same settings (*inferred*); the drums have taken turns since December |

## 7. Edward's decisions

1. **Plan approved?** Waiting.
2. **After listening:** waiting.

## 8. Not established

- Nobody has listened. Measured with a steady test tone in Node, not with whole patches, and not in a browser, on the iPad or by MIDI.
- Glide, wave steps, pitch envelopes, threaded render, velocity and route Layer were not measured with the new design. 175 existing tests of the controllers, the arps and the drums pass in the copy.
- Whether poly patches gain from the same idea.
