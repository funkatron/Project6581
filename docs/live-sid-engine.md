# Live SID engine integration

Playing a key or an arpeggiator sends register writes to the reSIDfp emulator. Each chip produces audio using its selected MOS 6581 or 8580 model.

## Engine components

| Layer | Location | Role |
| --- | --- | --- |
| WASM bridge | `native/sid_bridge.cpp` | Six emulated SID chips, stereo mixing, and per-chip peak meters |
| Build | `scripts/build-residfp.sh` | Emscripten compile; artifact `dist/residfp.wasm` |
| Audio thread | `src/residfp-worklet.js` | WASM render, write queue, pitch envelopes, LFO filter path, PCM recording |
| Main thread bootstrap | `src/create-residfp-audio.js` | `AudioContext`, worklet module, WASM fetch/compile, diagnostics |
| Register semantics | `src/sid-registers.js` | MIDI note → SID frequency, ADSR tables, gate, pulse width |
| Polyphony | `src/unison-sid-controller.js` | Up to **nine** oscillators (slots `0–8` → chips `0–2`, voices `0–2` each) |
| Engine state | `src/sid-engines.js` | Default per-chip settings, **routing** helpers (`sid1`…`layer`) |
| Studio glue | `src/sid-studio.js` | Keys, arps, three `engines[]`, layer play/stop, modulation |
| Write batching | `src/sid-write-batcher.js` | Coalesce port messages; immediate flush on note-on |
| Lifecycle | `src/sid-audio-lifecycle.js` | Bounded `AudioContext.close()` for startup retry |

There is **no** silent Web Audio oscillator fallback. If WASM download, compile, or `sid_init` fails, the UI reports the error and offers **Retry SID** / **Enable audio** as appropriate.

**Do not** use libsidplayfp-wasm `SidAudioEngine` for live keys: that stack targets C64 tune players, not per-register interactive chips.

## Keyboard and drum chips

SID 1–3 provide nine keyboard oscillators. SID 4–6 handle kick, snare, and hats. The diagram shows the keyboard allocation.

Each drum SID plays one hit at a time, and each hit uses the next of that SID's three voices. A SID voice that has just played starts its next note up to 33 ms late (the chip never resets its envelope's rate counter); a rested voice starts at once. The audio worklet does this at register level (`drumVoices` in `src/residfp-worklet.js`): the page and the drum player always write voice 1.

<<<<<<< HEAD
On SID 1 to 3 a patch can use all three voices, so they do not rotate. A voice rests once its release has ended (`AD` and `SR` `$00`, `synthVoices` in `src/residfp-worklet.js`), and its next note starts at once. Before each step of an arp, the worklet gets the voices of the coming note ready (`prepareSynthVoices`), except for patches with a slow attack. A live note on a voice that still sounds or releases can be up to 33 ms late, as on the chip.
=======
On SID 1 to 3 a patch can use all three voices, so they do not rotate. A voice rests once its release has ended (`AD` and `SR` `$00`, `synthVoices` in `src/residfp-worklet.js`), and its next note starts at once. A note on a voice that still sounds or releases can be up to 33 ms late, as on the chip.
>>>>>>> origin/main

```text
Chip 0 (SID 1)  voices 0,1,2  ─┐
Chip 1 (SID 2)  voices 3,4,5  ├─ UnisonSidController slot map (up to 9 slots)
Chip 2 (SID 3)  voices 6,7,8  ─┘
```

- **`engines[0..2]`** hold independent model, pan, filter, and voice settings.
- **`UnisonSidController.buildSlotMap(chipMask)`** chooses which physical slots participate. With `chipMask=[0,1,2]`, slots fill chip order until the **Voices** budget is reached.
- **`sid_set_chip_model(chip, model)`** and **`sid_set_pan(chip, percent)`** in WASM configure chips without reinitializing siblings.

## Note routing (keyboard, Root Arp, Game Arp)

Presets and the UI store routing under `performance.routing`:

| Route | `routeMask` | Playback behavior |
| --- | --- | --- |
| `sid1` / `sid2` / `sid3` | one chip index | Notes use that chip's slot map only |
| `all` | `[0,1,2]` | Shared voice pool across enabled chips (same as multi-chip mask) |
| `layer` | `[0,1,2]` | **One stack per enabled chip** for the same MIDI note (see below) |

`src/sid-studio.js`:

- **`play` / `stop`** read the route for the event source (`keyboard`, `arp`, `game`, or `key:<note>`).
- **`layer`:** calls `playOne` once per chip with owner keys `source@0`, `source@1`, `source@2` so release on one chip does not steal another.
- **`playOne`:** passes `chipMask` and `layerChip` into `sidController.noteOn`; per-engine **voice enable** skips disabled cards.

**Layer allocation** (`unison-sid-controller.js`, merged in [#94](https://github.com/meadestreet/Project6581/pull/94)):

- Each chip keeps its own `layerStacks[chip]` / `layerPoly` map instead of sharing the global poly map.
- `noteOnLayer` allocates at most one stack per chip; `noteOff` targets the correct chip when `layerChip` is set.
- Mono/legato/duo/poly rules apply **inside each chip** for layer routing.

Layer factory presets set `routing: { keyboard: 'layer', arp: 'layer', game: 'sid1' }`.

## WASM boundary (actual exports)

From `native/sid_bridge.cpp`:

- `sid_init(model, sample_rate)` — legacy all-chips-same-model bootstrap
- `sid_set_chip_model(chip, model)` — per-chip 6581/8580
- `sid_set_pan(chip, panPercent)` — stereo pan for that chip's contribution
- `sid_write(reg, value)` — six chip banks spaced by `0x20`, each with writable offsets `0x00–0x18`
- `sid_render(frames)` — mix six chips into stereo `int16` PCM (max 4096 frames per call)
- `sid_pcm_ptr()` — pointer into mixed buffer for the worklet
- `sid_reset()` — reset all chips; worklet also clears pitch-envelope state on `{type:'reset'}`
- `sid_init_stage()`, `sid_init_error()` — staged init diagnostics for failed startup

See [software notices](software-notices.md) for the emulator license and build notices.

## Real-time scheduling (as built)

- Rendering runs in an **`AudioWorklet`** (`residfp-processor`); WASM is passed in from the main thread (no fetch on the audio thread).
- Note and parameter changes use `AudioWorkletNode.port.postMessage`; batched `writes` arrays reduce per-turn traffic (`sid-write-batcher.js`).
- **Pitch envelopes** schedule in the worklet from `currentFrame` (see [pitch-envelope.md](pitch-envelope.md)).
- **LFO (hybrid):**
  - With **`useAudioClockLfo=true`** (current default), **cutoff, resonance, and volume** for each chip are modulated inside `applyAudioClockModulation()` every render quantum. The page is not told the moving values: SYNTH shows an LFO as a band on the fader.
  - **ADSR, pulse width, PWM, pan, and detune** targets are applied on the main thread in `updateModulation()` via `modulation.modulate()` → `UnisonSidController` / `setPan` helpers, using wall-clock phase for LFO waves. Extending audio-thread coverage is [roadmap](audio-clock-lfo-investigation.md) work.
- LFOs can target **all engines** or a single SID (`lfos[].engines`: `'all'|'1'|'2'|'3'`).

SID-specific rules enforced in JS:

- Frequency register: `round(hz * 2^24 / clock)` with clamp `0–65535`
- ADSR mapped through hardware rate/sustain tables in `sid-registers.js`
- Pulse width is 12-bit SID semantics; PWM sweeps the stored center width

Ring mod, sync, and test bit are not exposed in the current UI; gate retrigger and filter routing follow standard voice register layout.

## Pitch envelope (audio path)

When `voice.pitchEnvelope.enabled` is true, `UnisonSidController` invokes worklet start/stop/retune hooks. Preset formats **v5 and v6** store the envelope on each engine's `voice` block; imports from v3/v4 default it off.

## Presets and engine snapshot

- Presets store per-chip sounds, note routing, LFO settings, and sequencer state. See [preset format compatibility](versioning.md).
- Loading applies all three engines, chip models, pans, and routes; may call `ensureSidModel` when the primary chip model changes.

## Verification checklist

| Item | Status |
| --- | --- |
| libresidfp built to WASM in CI (`build-residfp.yml`) + smoke test | Automated |
| Register-write tests (pitch, ADSR, gate, filter, polyphony, unison, routing, engines) | Automated (`test/*`) |
| PCM golden compare vs native libresidfp for fixed traces | Not automated |
| Keyboard, multi-touch allocation, arpeggiators, latch, layer routing, stop-all | Partially automated; device QA pending |
| iPad Safari unlock, lifecycle, worklet performance | Device QA ([ipad-safari-qa.md](ipad-safari-qa.md)) |
| Explicit labeled fallback synth | **Intentionally not implemented** |
| Arps when the sequencer modules do not load | Silent, with a message in the status line and the way to fix it. Drums and keys play (`scripts/browser-smoke.mjs`) |
| GitHub Pages deployment vs CI | Separate manual verification |

Automated coverage mapping: [ipad-safari-automation-map.md](ipad-safari-automation-map.md).

## Related documents

- [README](../README.md) — quick start and workspace guide
- [ROADMAP](../ROADMAP.md) — latency, MIDI, PWA, factory bank
- [SID startup investigation](sid-startup-investigation.md)
- [Audio-clock LFO investigation](audio-clock-lfo-investigation.md)
- [Triple SID UI mockup](triple-sid-ui-mockup.md)