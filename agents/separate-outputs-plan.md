# Separate audio outputs for synth and drums

Status: S1 (engine) and S2 (Prefs setting, recording) done (2026-12-15). S3 (meters) done: the FX meter node has inputs for both chains; while split the drums taps feed the second half, `fx-levels` carries a separate `drums` side, and the FX page shows a synth and a drums meter per section plus both reductions. The header meter reads the SID mix and needed no change. ROADMAP Priority 3b, "Later: separate outputs".

## Goal

With a multichannel audio interface, send the synth to channels 1–2 and the drums to channels 3–4, so a mixer or DAW can treat them separately. Off by default. With it off, sound and timing are exactly as today.

## Decided

- Each side gets its own effects (Edward, 2026-12-15): in split mode a second copy of the FX chain runs with the same settings, so synth and drums each sound as they do in the app.

## How it works today

- The SID worklet (`residfp-worklet.js`) has three stereo outputs: the mix, the keys stem and the drums stem. The stems exist when the WASM build provides them (the worklet reports `fx-stems`).
- `master-fx-bus.js` holds one chain: distortion, phaser/flanger, delay, compressor, limiter. The FX page Keys/Drums switches choose what enters it; the rest goes round it dry.
- After the bus: an output guard (soft knee), a safety limiter, then the stereo `context.destination`.
- Recording and the FX meters tap the bus output.
- Prefs → Audio engine already has Output device (`setSinkId`), Buffer size and Sample rate, saved per machine.

## Design

**Setting.** Prefs → Audio engine → "Outputs": `Stereo mix` (default) or `Synth 1–2, drums 3–4`. Saved per machine in localStorage, never in patches. The split choice is enabled only when the stems exist and the current output device reports 4 or more channels (`destination.maxChannelCount`). A line under it says why when it is unavailable.

**Fallback.** If the saved choice is split but the device has fewer than 4 channels (unplugged, changed device, other browser), the engine plays the stereo mix and Prefs says so. The saved choice is kept, so the split returns with the interface. This follows the Output device rule: fall back to the default, never fail.

**Graph in split mode.**

```
keys stem  → FX chain A → guard → safety limiter ─┐
                                                   ├→ 4-channel merger → destination (4 ch, discrete)
drums stem → FX chain B → guard → safety limiter ─┘
```

- Chain A is the existing bus, fed only by the keys stem. Chain B is a second `createMasterFxBus` fed only by the drums stem. Both get every FX setting and tempo update.
- The FX page Keys/Drums switches keep their meaning: a side switched out of FX passes its chain dry.
- `destination.channelCount` is set to 4 with `channelInterpretation='discrete'`, so nothing is up- or down-mixed.
- In stereo mode the graph is the one we have now, untouched; chain B is not created.
- Switching modes rewires the output part of the graph. No engine restart. No fade (S1): a fade needs a gain node in the stereo path, which must stay exactly as it is; switching is a Prefs action, so a small click there is accepted.
- While the Diagnostics limiter-bypass comparison runs, the engine plays stereo; the bypass can't be started while split is active.

**What differs in sound.** The compressor and limiter react to each side alone, so the drums no longer duck the synth. This is expected for split outputs and is stated in the help text.

**Recording.** Keeps recording a stereo file: in split mode the two sides are summed for the recorder. The summed file can differ slightly from the stereo mix because of the separate compressors. Multichannel recording is not in scope.

**Meters.** The header master meter shows the louder of the two sides. The FX page meters show the synth chain in the first version; DRUMS bus meters are upstream and unchanged.

**CPU.** The second chain is Web Audio nodes only (no second SID render). Measured in slice S1 on this machine; Raiden and iPad are Edward's checks.

## Slices

1. **S1 Engine.** Split graph behind a function `setOutputLayout('stereo'|'split')` on the audio object, with the fallback rule; unit tests with the fake audio context; an offline-render check that stereo mode output is bit-identical to today and that split mode puts each stem on its own pair. No UI. (feat, minor)
2. **S2 Prefs.** The Outputs setting, saved choice, availability line, follows device changes; help text; `docs/daw-routing.md` section. (feat, minor)
3. **S3 Recording and meters.** Sum for the recorder, header meter, FX meters; smoke test with a fake 4-channel destination. (fix or feat as it lands)

## Answered (Edward, 2026-12-15)

- Per-SID outputs (8 channels) and a mono split for 2-channel devices: not wanted; the roadmap keeps the 4-channel split only.
- If a device reports fewer than 4 channels (some iPad setups), the setting stays disabled there.

## Risks

- `maxChannelCount` is wrong on some browsers or devices: the fallback covers it; the Diagnostics page will show the reported count.
- Two limiters instead of one: peaks on each pair are still caught; the sum of both pairs in an external mixer can exceed full scale, as with any multi-output instrument.
- I cannot test a real 4-channel interface here. Chromium's offline rendering and a fake destination cover the routing; hardware checks are Edward's.
