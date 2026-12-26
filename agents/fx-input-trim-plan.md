# FX input trim: a Synth and a Drums trim before the effects

> Since 2026-12-25 the Pre-FX meter reads dBFS at the output, and factory kits and patches carry trims set for it: see `agents/level-retune-plan.md`. Levels below are on the older scale.
> Since 2026-12-26 the FX page shows the Trim faders without the Pre-FX meter; the meter is only in the Drums trim pop-up on DRUMS.

Status: planned (Edward, 2026-12-21). Design: board B on the art board
https://claude.ai/artifact/STJ326jA22avvCvuPUvPfh#artboard-B-Tab (picked; spacing and labels
reviewed). ROADMAP: "Planned: input trim per bus before the effects".

## Why

Factory patches and kits are held to a -6 dBFS peak before the effects (test/factory-headroom.test.js).
The drum kits were made louder with +18/+24 dB drum SID boosts so they held up against the synth.
A trim on each chain's input balances Synth and Drums in one place, and the PRE-FX meter shows
whether the signal going into the effects is under -6 dB.

## What the player sees (board B)

In each FX band's chain tab (`.ss-fx-band__side`), under the name, SID line and delay:

- An **INPUT** group label, underlined like the group labels on DRUMS (OUTPUT, FILTER).
- **TRIM**: a vertical fader (`mountFader`), -24 to +12 dB, 0.5 dB steps, double-tap resets to 0.
  Readout `+0.0 dB` (one decimal, signed, with the unit).
- **PRE-FX**: a stereo meter (`createMeter({cells:16,channels:2})`) with a scale beside it: a short
  tick and a label every 6 dB from `0 dB` down to `-48` (one mark every two cells). No line across
  the meter. Readout under it: the held peak, `-8.4 dB`; above -6.0 dB it is bold and `--sid1-ink`.
- Rows line up with the effect modules in the same band: label row 22 px, track 102 px, readout row
  12 px, 3 px between them; fader column 40 px; 12 px between TRIM and PRE-FX.
- Master has no trim (its input is the two chains).

The tab widens from 64 to 128 px (`.ss-fx-band__side`), and the effect modules share the rest.

## Where the trim sits in the audio graph

- With stems (every current WASM build): worklet output 1 (keys) → `bus.keysInput`, output 2
  (drums) → `drumsBus.drumsInput` (src/create-residfp-audio.js `setStems`). Each of those is a
  stereo GainNode at unity today (src/master-fx-bus.js `createMasterFxBus`) feeding both the chain
  and its dry (bypass) path. **Set the trim as the gain of these two nodes.** Everything downstream
  (effects, bypass, the master stage, the plain output, recordings, split outputs) then hears the
  trimmed signal; nothing else needs changing.
- Without stems (old WASM, mix on output 0 → `mixChain`/`mixDry`): the trims do nothing, and the
  PRE-FX meters show nothing. Say so in the help text; don't try to split the mix.
- Glide changes with `setTargetAtTime(gain, now, 0.005)`, as `applyOutputGains` does, so dragging
  the fader doesn't click.

## Meter scale

The meter is in dB relative to the engine's full scale, the same scale the headroom test measures
(the stems before `BUS_OUTPUT_GAIN`). The stems reaching the chains have already been multiplied by
`BUS_OUTPUT_GAIN` (10^(18/20)) in src/residfp-worklet.js, so: `dBFS = 20·log10(peak / BUS_OUTPUT_GAIN)`.
Export `BUS_OUTPUT_GAIN_DB = 18` from a module the page can import (src/fx-chains.js, next to the
level limits), and add a comment by `BUS_OUTPUT_GAIN` in the worklet saying the two must match.
Cells: 16, 3 dB each, top cell = 0 dB, lit cells = `clamp(ceil((dBFS + 48) / 3), 0, 16)`.
Peak readout: highest peak over the last 1.5 s, refreshed with the meter; `-inf` shows as `-∞ dB`.

## Steps

### 1. Model (src/fx-chains.js)

1. Add `export const FX_TRIM_MIN_DB=-24,FX_TRIM_MAX_DB=12;` and a `trim(value)` validator shaped like
   `level()` (undefined/null → 0; out of range or not a finite number → RangeError).
2. `defaultFxChain()` gains `trim:0`. `validateFxChain()` returns `trim:trim(chain.trim)`.
   `validateMasterStage()` is unchanged (no trim).
3. Export `fxInputGains(chains)` → `{synth:10**(trim/20), drums:10**(trim/20)}` from
   `validateFxChains(chains)`. Mutes and solo don't touch it (they act on the output).
4. `bypassFxChains()` keeps the trim (it only switches effects off), as it keeps levels.

### 2. Page controls (index.html, src/fx-chains-dom.js)

1. In `#fxNatives`, after `fxSynthLevel` / `fxDrumsLevel`, add
   `<input id="fxSynthTrim" type="range" min="-24" max="12" value="0" step="0.5" aria-label="Synth input trim">`
   and the same with `fxDrumsTrim` / "Drums input trim".
2. src/fx-chains-dom.js: `export const FX_TRIM_ID=Object.freeze({synth:'fxSynthTrim',drums:'fxDrumsTrim'});`
   `readPart`: for synth and drums, `out.trim=Number($(FX_TRIM_ID[part]).value)`.
   `writeFxPartDom`: for synth and drums, `setControlValue($(FX_TRIM_ID[part]),settings.trim,{emitChange:false})`.
   `fxControlIds`: add `Object.values(FX_TRIM_ID)` to `input`.
   Nothing else is needed for saving: the chain object travels with the patch (Synth) and the kit
   (Drums) wherever `level` already does, and old saves without `trim` load as 0.

### 3. Engine (src/create-residfp-audio.js)

1. Import `fxInputGains`. Add `applyInputGains()` beside `applyOutputGains()`:
   `bus.keysInput.gain.setTargetAtTime(g.synth,now,0.005)` and
   `drumsBus.drumsInput.gain.setTargetAtTime(g.drums,now,0.005)`; return early when closed or no bus.
2. Call it from `applyChains` right after `applyOutputGains()`.
3. Pre-FX taps: add `bus.keysInput` and `drumsBus.drumsInput` as the **last two** meter inputs
   (after the master stage's two), so existing tap indexes don't move. Pass them through
   `fxLevelsEvent` as a new `input:{synth:[l,r], drums:[l,r]}` (raw linear peaks).

### 4. Levels (src/fx-levels.js)

1. `fxLevelsEvent(peaks,taps,split,…)`: read the two extra pairs at
   `width*2+4 … width*2+8` into `input`.
2. `fxLevelsFromEvent`: pass `input` through, defaulting to `{synth:[0,0],drums:[0,0]}`.
3. Add and export `preFxDb(peak)` (the formula above, `-Infinity` for 0) and
   `preFxCells(db,cells=16)` (the lit-cell formula above), plus `formatPreFxDb(db)`
   (`-∞ dB`, else one decimal with sign and ` dB`).

### 5. FX page (src/ui2/page-fx.js, src/ui2/pages.css)

1. In the band loop, for `synth` and `drums` only, after the delay readout append to `side`:
   an `ss-fx-input` group: label `INPUT` (`ss-fx-input__label`), then a row with the TRIM fader
   (`mountFader($(FX_TRIM_ID[chain.key]),{label:'Trim',color:chain.tint,defaultValue:0,format:v=>formatSignedDb(Number(v))+' dB',doc})`)
   and the PRE-FX column: label, `createMeter({cells:16,channels:2,label:chain.title+' level before effects, left and right',doc})`,
   the scale (nine `ss-fx-scale__mark` spans, `0 dB`, `−6` … `−48`, placed by `top:calc(i/8*100%)`),
   and the peak readout `ss-fx-input__peak` with `role="status"` off (it updates 30×/s; give the meter's
   `aria-label` the job instead).
2. In `onFxLevels`, for synth and drums: `meter.set(preFxCells(dbL)/16, preFxCells(dbR)/16)`, keep a
   1.5 s peak hold per chain, write the readout only when its text changes, toggle
   `ss-fx-input__peak--over` when the held peak is above -6.
3. CSS (all sizes in `calc(N * var(--u))` like the rest of the file):
   `.ss-fx-band__side` width 64 → 128, `justify-content:flex-start`; the INPUT group takes the
   rest of the tab, background `color-mix(in srgb,var(--fx-tint) 18%,var(--panel))`, padding
   `0 6 15` (so its readout row ends level with the modules'), `justify-content:flex-end`.
   Label: `font:700 10px var(--font-sans)`, uppercase, `color:var(--ink)`, `border-bottom:1px solid var(--tick)`.
   Scale labels: `9px var(--font-mono)`, `color:var(--ink-muted)`; ticks 4 × 1 px `var(--tick)`.
   Peak over: `font-weight:700;color:var(--sid1-ink)`.
   Check at 1366 × 1024 that the five effect modules still fit (they did on the board with the
   tab at 128 px); if not, take the width from `.ss-fx-band__row` padding before shrinking faders.

### 6. Help (src/ui-help-content.js, 'fx-chains')

Add one bullet after the level bullet: "Trim sets how loud a chain goes into its effects. The
PRE-FX meter beside it shows that level: keep peaks under −6 dB to leave headroom. Trim is saved
with the patch (Drums: with the kit). It needs the SID engine's separate Synth and Drums outputs."

## Tests (node --test, no WASM rebuild)

- test/fx-chains.test.js: default and validated chains carry `trim:0`; `trim` out of range or
  NaN throws; old chains without `trim` load as 0; `bypassFxChains` keeps trim; `fxInputGains`
  gives 1 at 0 dB, 0.5011872 at -6 dB, and ignores mutes.
- test/fx-meters.test.js: `fxLevelsEvent` with taps+2 extra pairs returns `input.synth/drums`;
  `preFxDb(10**(18/20))` is 0, `preFxDb(10**(12/20))` is -6; `preFxCells(-6)` is 14,
  `preFxCells(0)` 16, `preFxCells(-60)` 0; `formatPreFxDb(-Infinity)` is `-∞ dB`.
- test/master-fx-bus.test.js (or a new test with the fake AudioContext the bus tests use): after
  `applyChains` with `synth.trim=-6`, `bus.keysInput.gain` targets 0.501…; drums the same on
  `drumsBus.drumsInput`.
- test/ui2-fx.test.js: the synth and drums bands have an INPUT group with a Trim fader bound to
  `fxSynthTrim`/`fxDrumsTrim` and a 16-cell stereo meter; master has none.
- A round trip: `writeFxPartDom` then `readFxChainsDom` keeps `trim`.

## Checks

Automated: `node --test`, `npm run lint`.
iPad / Mac:
- [ ] FX page at 1366 × 1024: the INPUT group's labels, track and readout line up with the
      effect modules; nothing overflows; dark and light themes.
- [ ] Dragging TRIM changes the level with no clicks; double-tap returns to 0.0 dB.
- [ ] With effects bypassed, trim still changes the level; recordings and split outputs follow it.
- [ ] A factory patch with keys held, and a factory kit playing, peak under −6 on PRE-FX at 0 dB trim.
- [ ] Saving and loading a patch keeps the Synth trim; a kit keeps the Drums trim.

## Release

`feat:` (minor bump), then `node scripts/sync-package-version.mjs` and `chore: sync package version`.
Later, separately: listen to the kits and decide whether to lower the +18/+24 dB drum SID boosts
now that the Drums trim exists.
