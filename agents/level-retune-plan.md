# Plan: level retune, a dBFS PRE-FX meter, kits and patches at -6 dBFS (2026-12-25)

Status: built and merged: L1 (#493), L2 (#494), L3 and L4 (#495). Written at `main` `fab7f3d` (0.187.0).

What L3 does differently from the text below:

- **Played patches are 4 dB louder than planned** (Edward's first listen, 2026-12-25: the synth was too quiet). Target -16 dBFS with peaks to -3, in place of -20 and -6. SFX and Drums patches and the kits keep the planned figures.
- **Cap:** no factory patch is lifted more than +12 dB (Edward, 2026-12-25), `FACTORY_SYNTH_TRIM_MAX_DB` in `src/factory-patch-trims.js`. Nine drum and SFX sounds want more.
- **Mute on load:** a patch load that moves the Synth trim by more than 3 dB (`PATCH_TRIM_HOLD_DB`) mutes the Synth chain's input for 150 ms (`holdSynthInput` in `src/create-residfp-audio.js`). Without it the last patch's tail was lifted by the new trim, up to +18.7 dBFS at the output guard.
- **`factory()` sets the trim** and throws for a patch without one, in place of a mapping step after the list.
- **The volume LFOs of Noise Clap and Hit Damage are off** (Edward, 2026-12-25): on a 6581 every volume step clicks, so both buzzed with no note playing.
- **The table at the end is out of date.** Low Thud Kick (triangle and noise on one voice) empties the chip's noise generator, so the hats, clap and snare measured after it were nearly silent and got far too much trim. The survey script now measures such a patch last. The bug itself is on `main` and not fixed here.

Measurements: `claude/synth-volume-survey-2026-12-25.md` (project doc). The first build step copies this plan to `agents/level-retune-plan.md`.

## Goal

Synth and drums play at matching loudness, each peaking at -6 dBFS, and the PRE-FX meter shows that level in dBFS. The output guard is not changed.

## Edward's decisions (2026-12-25)

| Question | Decision |
| --- | --- |
| Meter | The PRE-FX meter reads dBFS as the level reaches the output: 0 is full scale. -6 dB is the target, the level a producer expects |
| Drums | Lower the factory kits so the loudest kit peaks at -6 dBFS (first choice was just under full scale; the -6 target replaced it) |
| Patches | Every one of the 93 factory patches gets its own Synth trim, measured to one loudness |
| Balance | Start with a held synth note at equal loudness to a kit's loudest moments; tune by ear on a preview |
| Saved data | Saved kits, grooves and patches with drums: their Drums trims drop by the same amount when read. Saved Synth trims are untouched |

## Numbers the plan uses

| Name | Value | Where it comes from |
| --- | --- | --- |
| `PRE_FX_OFFSET_DB` | 18.57 | What follows the stems before the guard: `BUS_OUTPUT_GAIN_DB` (18) + `OUTPUT_TRIM_DB` (0.57). dBFS = engine-scale dB + 18.57 |
| `DRUMS_TRIM_SHIFT_DB` | 18.5 | Loudest kit peak now is -6.1 on the engine's scale (+12.5 dBFS); down to -6 dBFS |
| `FACTORY_DRUMS_TRIM_DB` | 30.2 → 11.7 | Factory 6581 kit |
| `DEFAULT_DRUMS_TRIM_DB` | 24 → 5.5 | The trim of a Drums chain saved without one |
| `KIT_LOUDNESS_DB` | -27, now in dBFS | Kit RMS on the all-lanes groove: -45.5 on the engine's scale is -26.9 dBFS |
| Kit peak ceiling (test) | -6, now in dBFS | `test/factory-headroom.test.js` adds `PRE_FX_OFFSET_DB` to what it measures |
| Synth loudness target | -20.0 dBFS (-38.6 engine scale) | Median kit loudness after the shift |
| Synth peak ceiling | -6 dBFS (-24.5 engine scale, rounded) | Same as the kits |

In this plan, "engine scale" is what the survey doc's tables use (the old PRE-FX reading). The survey script reports dBFS from L1 on.

Factory kit trims, each old trim minus 18.5: Factory 6581 11.7, Clean 8580 8.5, Electro 10.8, Percussion 8.2, Arcade Blaster 14.2, Boss Fight 1.7, Space March 8, Lo-Fi Noise 6.3, Factory Floor 7.4, Power Station 5.1, Scrapyard 7.8, Glitch Bot 4.5, Tracker 6.2, Demo Scene 7.3.

## Out of scope

- Sound design of kits or patches (lane levels, filters, voices). Only trims move.
- Loudness matching between kits beyond what they have now (Boss Fight and Arcade Blaster stay the outliers).
- `BUS_OUTPUT_GAIN`, the output guard, the trim range (-24 to +36), the WASM.
- EQ Fit constants: tuned after this, by ear (E10 handoff).
- User patches' Synth trims. A user patch saved from a factory patch keeps trim 0 and will be quieter than the retuned factory patch.

## Assumptions

- A Drums trim is the only place saved data holds the drum level (checked: `kit.trim`, `kit.fx.trim`, `groove.drumFx.trim`, `groove.drumTrim`, `settings.sound.fx.drums.trim`).
- Kit lanes take only the voice of the factory preset they name (`lane('clean-kick',…)`), not its effects, so a Synth trim on a drum-sound patch does not change any kit. **Check this first in L3** (`src/drum-lane-trigger.js`); if wrong, stop and report.
- Desktop and iPad apps keep their own storage, so a newer storage version is never read by an older build on the same device.

## Steps

Three pull requests, in this order. `npm test` and `npm run lint` pass after each.

### L1. The survey script (pull request 1, `chore:`)

Makes the measurement repeatable. No app change.

- **New** `scripts/level-survey.mjs` and `scripts/level-survey-lib.mjs`, from the chat workspace's `survey.mjs`, `lib.mjs`, `analyze.mjs` (method in the survey doc). Import Playwright as `scripts/browser-smoke.mjs` does (`import {chromium} from 'playwright'`), `executablePath` from `CHROME_PATH` when set.
- Calls: `page.addInitScript` wraps `AudioWorkletNode` to keep the `residfp-processor` node; a `stem-meter` worklet (added with `audioWorklet.addModule` from a Blob URL) on `node.connect(meter,1,0)` (keys) and `node.connect(meter,2,1)` (drums); per 128-frame block it posts peak, sum of squares and K-weighted sum of squares.
- Data flow: factory list (`FACTORY_PRESETS`, `FACTORY_DRUM_KITS` imported in Node) → for each patch, click `#presetOpen`, then `#factoryPresetList button.preset-item[data-id]` → set the octave with `#octaveDown`/`#octaveUp` until `#octaveLabel` starts with the wanted C → computer keys `a` (note) and `a` `d` `g` (triad) held 2 s → meter rows → `{peak, rms, loud}` in dBFS at the output guard (stem level + 0.57; kits also + their trim).
- Options: `--out <file.json>`, `--ids a,b`, `--trims` prints the trim table for L3 (`min(target − max loud, ceiling − max peak)`, one decimal, clamped to the trim range), `--target` and `--ceiling` (defaults -20 and -6, in dBFS).
- No saved keys. No unit test (it needs Chrome and `dist/residfp.wasm`); `agents/level-retune-plan.md` says how to run it.
- **Done when:** `node scripts/level-survey.mjs --ids init,deep-bass --out /tmp/s.json` prints Init's note at peak -7.7 ± 1 and loud -15.8 ± 1 dBFS on `main`.

### L2. Drums down, saved data follows (pull request 2, `feat:`)

One pull request, so factory and saved drums never get out of step.

**L2.1 Constants** (`src/fx-chains.js`, changed)
- Add `export const DRUMS_TRIM_SHIFT_DB=18.5;` with a comment naming this plan. Set `DEFAULT_DRUMS_TRIM_DB=5.5` and `FACTORY_DRUMS_TRIM_DB=11.7`. Add `OUTPUT_TRIM_DB` to the existing import from `./master-fx.js` and `export const PRE_FX_OFFSET_DB=BUS_OUTPUT_GAIN_DB+OUTPUT_TRIM_DB;`.
- Add `export function lowerOldDrumsTrim(value)`: a finite number → `Math.max(FX_TRIM_MIN_DB, Math.round((value-DRUMS_TRIM_SHIFT_DB)*10)/10)`; anything else is returned unchanged.
- `index.html`: `#fxDrumsTrim` `value="11.7"`.

**L2.2 Factory kits** (`src/drum-kits.js`, changed)
- Each `trim:` literal becomes the value in the list above. `KIT_LOUDNESS_DB` stays -27; its comment and the one above `kitSids` say the figure is dBFS at the output guard.
- Factory grooves take `patch.trim` (`src/drum-grooves-factory.js`), so they follow with no edit.

**L2.3 Old boost data** (`src/drum-boost.js`, changed)
- `convertedDrumsTrim(oldTrim,top)` returns `clamp(base + top − DRUMS_TRIM_SHIFT_DB)`. Boost data is always old, so the shift belongs inside this one function. Every caller (`convertKitBoosts`, `convertGrooveBoosts`, `presetFx`) then needs no change.

**L2.4 Lowering saved trims at the storage and file readers.** New module `src/drums-trim-shift.js`:
- `hasBoost(rows)`: true when any row has `outputBoostDb` (those go through L2.3; lowering them here would shift twice).
- `lowerOldKit(kit)`: when `!hasBoost(kit.sids)`, returns the kit with `trim` and `fx.trim` passed through `lowerOldDrumsTrim`.
- `lowerOldGroove(groove)`: when `!hasBoost(groove.drumSids)` and `groove.drumEngine?.outputBoostDb===undefined`, lowers `drumFx.trim` and `drumTrim`.
- `lowerOldPresetSettings(settings)`: when `!hasBoost(settings.sound?.engines)`, lowers `settings.sound.fx.drums.trim`. A `sound.fx` without `synth`, `drums` or `master` keys (before v7) is left alone: it holds no Drums trim and gets the default.
- Each returns a copy; a missing field stays missing (the validators give it `DEFAULT_DRUMS_TRIM_DB`, already on the new scale).

Readers that call them, with the version that marks old data:

| Data | File | Marker | Change |
| --- | --- | --- | --- |
| User kits | `src/drum-kit-library.js` `readUserKits` | `bank.version` 1 | `USER_DRUM_KIT_VERSION=2`; accept 1 and 2; version 1: map `lowerOldKit` before `validateUserKit`, then write the bank back as 2 with the same `setItem` the rename path uses. Key stays `project6581.user-drum-kits.v1` |
| Kit and kit bank files | same file, `parseKitFileText` | `file.version` 1 | `KIT_FILE_VERSION=2`; accept 1 and 2; version 1: `lowerOldKit` each kit |
| A groove | `src/drum-groove.js` `validateDrumGroove` | `root.version` 1 | `DRUM_GROOVE_VERSION=2`; accept 1 and 2; version 1: `lowerOldGroove(root)` on the raw root, then `convertGrooveBoosts` as now; output is always version 2 |
| User grooves | `src/drum-groove-library.js` `readUserGrooves` | `bank.version` 1 | `USER_GROOVE_VERSION=2`; accept 1 and 2; version 1: each row goes to `validateDrumGroove` with `version:1` (not through `validateUserGroove`'s forced current version), then gets its id back; write back as 2 |
| Groove bank files | same file, `parseGrooveFileText` | `file.version` 1 | `BANK_VERSION=2`; accept 1 and 2; a row without its own `version` takes the bank's |
| User patches | `src/preset-library.js` `readUserPresets` | storage key | `PRESET_VERSION=9`, `PRESET_STORAGE_KEY='project6581.user-presets.v9'`, add `LEGACY_PRESET_STORAGE_KEY_V8`; `readStoredPresetBank(storage,key,version)` maps `lowerOldPresetSettings` over `p.settings` before `validatePreset` when `version<9`; put `[LEGACY_PRESET_STORAGE_KEY_V8,8]` first in the legacy loop |
| Patch files | same file, `importPresetFile` | `file.version` < 9 | add 9 to `IMPORTABLE_PRESET_VERSIONS`; lower before `normalizeImportedPreset`; the error text says v3 to v9 |
| Drafts | `src/drafts.js` `readDrafts` | `bank.version` 1 | `DRAFTS_VERSION=2`; accept 1 and 2; version 1: lower `row.data.settings`, `row.data.kit` or `row.data.groove` by `row.kind` before `validateDraft`; write back as 2 after a version 1 read |

Order matters in every reader: lower the **raw** data first, then validate. The boost check must see the raw rows, because the validators remove `outputBoostDb`.

Saved keys after L2: `project6581.user-drum-kits.v1` `{version:2,kits}`; `project6581.user-grooves.v1` `{version:2,grooves}`; `project6581.user-presets.v9` `{version:9,presets}` (v8 key removed after the move, as v3 to v7 are); `project6581.drafts.v1` `{version:2,drafts}`. The iPad backup copies every `project6581.` key, so it needs no change.

**L2.5 The PRE-FX meter reads dBFS** (`src/fx-levels.js`, `src/ui-help-content.js`, changed)
- `preFxDb(peak)` in `src/fx-levels.js` returns `20*Math.log10(value)+OUTPUT_TRIM_DB` (`-Infinity` for 0) in place of `20*Math.log10(value)-BUS_OUTPUT_GAIN_DB`; import `OUTPUT_TRIM_DB` from `./master-fx.js?v=__BUILD_ID__`. `peak` is the raw linear peak at `bus.keysInput` / `drumsBus.drumsInput`, after the trim, as now. `preFxCells` and `formatPreFxDb` are unchanged: the scale still runs 0 to -48, and 0 is now full scale.
- `PRE_FX_TARGET_DB=-6` in `src/ui2/fx-input.js` is unchanged and now true: the readout turns bold above -6 dBFS.
- Data flow: meter worklet peaks → `fxLevelsEvent` → `input.synth/drums` → `preFxDb` → `preFxCells` → `createMeter`, in the FX page's INPUT group and the Drums trim pop-up (`src/ui2/fx-input.js` serves both).
- Help (`drums-trim`, `fx-chains` in `src/ui-help-content.js`): PRE-FX reads in dBFS, 0 is full scale at the output; keep peaks near -6. No test on the wording.
- The EQ spectrum and Fit keep their own use of `BUS_OUTPUT_GAIN_DB`: they compare the chains with each other, so they need no change.
- `test/fx-meters.test.js`: `preFxDb(1)` is 0.57, `preFxDb(10**(-6.57/20))` is -6 within 0.001, `preFxDb(0)` is `-Infinity`.

**L2.6 Tests**
- `test/factory-headroom.test.js`: the kit tests add `PRE_FX_OFFSET_DB` to the rendered peak and RMS, so `FACTORY_PEAK_CEILING_DB=-6` and `KIT_LOUDNESS_DB=-27` now hold in dBFS. The SID 1 to 3 full-tilt test stays on the engine's scale under a new name, `ENGINE_FULL_TILT_DB=-6` (nine voices are +12.6 dBFS; the guard takes that). `LANE_PEAK_FLOOR_DB` stays -36, now in dBFS (the lanes drop 18.5 and the offset adds 18.57). Render tests need `dist/residfp.wasm`.
- `test/fx-chains.test.js`: defaults `[-24,36,5.5]`, fresh Drums trim 11.7; `lowerOldDrumsTrim(30.2)` is 11.7, `(-20)` is -24, `(undefined)` is undefined.
- New `test/drums-trim-shift.test.js`: for kit, groove and preset settings: an explicit trim drops 18.5; boost rows leave the raw trim alone and the validated result equals old trim + top boost − 18.5; a missing trim validates to 5.5; calling the validator again on its own output changes nothing.
- `test/drum-kit-library.test.js`, `test/drum-groove-library.test.js`, `test/drum-groove.test.js`, `test/preset-library.test.js`, `test/drafts.test.js`: a version 1 bank or file (v8 for patches) with trim 27 reads as 8.5 and is stored as the new version; a new-version bank with trim 8.5 reads as 8.5; an unknown version still throws; a v8 bank moves to the v9 key and the v8 key is gone.
- `test/drum-boost.test.js`: expected trims minus 18.5; the rendered parity check applies the new trim plus 18.5.
- Update the storage key in `scripts/drafts-smoke.mjs`, `scripts/preset-drums-smoke.mjs`, `scripts/preset-parts-smoke.mjs`, `test/ipad-backup.test.js`, and every test `grep -rln "30\.2\|user-presets.v8" test scripts` lists.

**Done when:** `npm test`, `npm run lint`; with `dist/residfp.wasm`, `node --test test/factory-headroom.test.js test/drum-boost.test.js` pass; `node scripts/level-survey.mjs` shows every kit's peak at or under -6 dBFS and 18.5 ± 0.3 lower than the survey doc's figure; the PRE-FX readout in the FX page shows the same peak within 0.5; in headless Chrome a v8 patch bank and a version 1 kit bank seeded in `localStorage` load with trims 18.5 lower and the page's console has no error; `scripts/browser-smoke.mjs` passes.

### L3. A Synth trim on every factory patch (pull request 3, `feat:`)

- First, the kit-lane assumption above.
- **New** `src/factory-patch-trims.js`: `export const FACTORY_SYNTH_TRIM_DB=Object.freeze({…})`, one entry per factory patch id, from `node scripts/level-survey.mjs --trims` run on the L2 build. Starting values from today's survey are in the table below; a rerun may move arpeggiated patches by up to 2 dB.
- `src/preset-library.js` (changed): after the `FACTORY_PRESETS` list is built, map each preset to a frozen copy whose `settings.sound.fx.synth.trim` is `FACTORY_SYNTH_TRIM_DB[preset.id]`, through `validatePresetSettings`. A factory patch without an entry throws at import, so a new patch cannot ship untrimmed.
- Data flow: table → `preset.settings.sound.fx.synth.trim` → loading the patch (`effects` part, which every factory patch holds) → `writeFxPartDom` sets `#fxSynthTrim` → `fxInputGains` → `bus.keysInput.gain`. The app starts on Init (`STARTUP_FACTORY_PRESET_ID`), so it starts at Init's trim. `defaultPresetSettings()` keeps Synth trim 0.
- No new saved keys.
- Tests: new `test/factory-patch-trims.test.js`: the table's keys equal the factory ids; every value is a number inside the trim range with one decimal; each factory preset's Synth trim equals its entry. `test/factory-headroom.test.js`'s "no per-SID gain" test is unchanged.
- **Done when:** `npm test`, `npm run lint`; `node scripts/level-survey.mjs` with trims applied shows every patch's louder take at -20 ± 1.5 dBFS or its peak at -6 ± 1.5 dBFS, and no peak above -4.5.
- Then a preview build on Edward's word, and his by-ear pass: three kits against six patches (two bass, two leads, one pad, one SFX). He names a new offset or single patches to move; the table is regenerated with `--target` or edited by hand.

### L4. Docs (in pull request 3)

- `ROADMAP.md`: the headroom rule paragraph (line 90) and the "Kits match in loudness" line say what the new ceiling and loudness are and why.
- `agents/drum-boost-removal-plan.md` and `agents/fx-input-trim-plan.md`: one line each pointing here.
- `docs/ipad-ui2-qa.md`: rows for the device checks below.

## Device checks for Edward

- [ ] Fresh start: the TRIM chip in the DRUM SIDS header reads +11.7 dB; Init and the default pattern sound balanced.
- [ ] A kit and a patch with drums saved before the update load with the same balance to each other as before, 18.5 dB lower.
- [ ] Each factory kit against three factory patches by ear.
- [ ] With drums and a chord together, the output does not sound crushed.
- [ ] The PRE-FX readout for the default kit peaks near -6 dB, and Init held on C3 E3 G3 stays under -6 dB.
- [ ] Overall volume is lower than before; the device's volume makes up for it.

## Risks, and what to check first

| Risk | First check |
| --- | --- |
| A saved trim is lowered twice, or not at all | `test/drums-trim-shift.test.js`; read a real export from Edward's iPad backup |
| An older build reads a newer bank and throws | Only on rollback of the web app; the kit, groove and draft keys are unchanged, so a rollback shows "unknown format" for them |
| One-shot patches end too loud (26 are set by the peak rule, some at +30 dB) | Edward's by-ear pass; cap the trim for the Drums and SFX groups if so |
| Everything sounds quiet next to other apps | Expected: the drums lose about 15 dB of loudness at the speakers and Init about 6. If it matters, add make-up gain after both chains later (the Master level), not on one chain |
| Synth at -6 and drums at -6 can still reach the guard's knee together | Edward's by-ear pass with drums and a chord; the Master level is the place to pull both down |
| The survey depends on timing in headless Chrome | Rerun; single notes repeat within 1 dB |

## Starting Synth trims (from the 2026-12-25 survey)

Set by: loudness (to -20 dBFS) or peak (to -6 dBFS), whichever is lower.

| Patch | Group | Trim | Set by |
| --- | --- | --- | --- |
| init | Showcase | -5.9 | loudness |
| showcase-galway-epic | Showcase | -5.8 | loudness |
| showcase-hubbard-commando | Showcase | -0.1 | peak |
| showcase-hubbard-monty | Showcase | +1.3 | loudness |
| showcase-huelsbeck-deep | Showcase | -2.5 | loudness |
| showcase-hubbard-sanxion | Showcase | +0.6 | loudness |
| showcase-follin-ghouls | Showcase | -4.1 | loudness |
| showcase-tel-myth | Showcase | -0.3 | peak |
| showcase-daglish-gauntlet | Showcase | -4.2 | loudness |
| showcase-whittaker-chain | Showcase | -1.4 | loudness |
| showcase-gray-ninja | Showcase | -1.6 | loudness |
| showcase-fredgray-cauldron | Showcase | -3.0 | loudness |
| showcase-tel-lotus | Showcase | -2.0 | peak |
| showcase-maniacs-speedball | Showcase | +1.2 | loudness |
| showcase-knight-rider | Showcase | -2.0 | loudness |
| showcase-airwolf | Showcase | -0.2 | loudness |
| showcase-miami-vice | Showcase | -3.8 | loudness |
| showcase-a-team | Showcase | -3.2 | loudness |
| showcase-vangelis-blade | Showcase | -2.0 | loudness |
| showcase-faltermeyer-axel | Showcase | -4.4 | loudness |
| deep-bass | Bass | -1.0 | loudness |
| arcade-lead | Leads | +3.4 | loudness |
| chiptune-pluck | Keys | +11.5 | peak |
| pulsing-pad | Keys | -1.4 | loudness |
| complex-layer-pad | Keys | -1.5 | loudness |
| complex-layer-bass | Bass | -0.1 | loudness |
| complex-layer-lead | Leads | -0.2 | loudness |
| complex-layer-brass | Keys | +0.7 | loudness |
| complex-layer-wash | FX | +3.8 | loudness |
| complex-layer-nexus | FX | -1.0 | loudness |
| complex-layer-commando | Bass | +0.8 | loudness |
| complex-layer-turrican | Leads | -0.2 | loudness |
| complex-layer-synthpop | Keys | -1.6 | loudness |
| complex-layer-firestart | FX | +0.5 | loudness |
| soft-flute | Leads | +4.9 | loudness |
| filter-motion | FX | +1.9 | loudness |
| sfx-laser-zap | SFX | +9.0 | loudness |
| sfx-phaser-blast | SFX | +13.4 | peak |
| sfx-coin-pickup | SFX | +11.4 | peak |
| sfx-power-up | SFX | +3.8 | loudness |
| sfx-game-over | SFX | +9.2 | loudness |
| sfx-explosion-boom | SFX | +4.4 | peak |
| sfx-alarm-siren | SFX | +3.0 | loudness |
| sfx-ui-confirm | SFX | +11.3 | peak |
| sfx-ui-error | SFX | +11.0 | peak |
| sfx-whoosh | SFX | +22.8 | peak |
| sfx-jump | SFX | +10.8 | peak |
| sfx-hit-damage | SFX | +11.9 | peak |
| sfx-door-slide | SFX | +11.1 | peak |
| sfx-teleport | SFX | +4.9 | peak |
| sfx-engine-rev | SFX | +7.4 | loudness |
| sfx-countdown-tick | SFX | +11.3 | peak |
| sfx-laser-fall | SFX | +8.9 | loudness |
| tight-pulse-bass | Bass | +10.5 | loudness |
| shimmer-pwm-keys | Keys | +3.3 | loudness |
| bright-pulse-lead | Leads | +2.9 | loudness |
| noise-snare | Drums | +11.5 | peak |
| pwm-drive-bass | Bass | +4.3 | loudness |
| filtered-saw-bass | Bass | +9.7 | loudness |
| hollow-square-bass | Bass | +11.2 | loudness |
| octave-runner-bass | Bass | +5.5 | loudness |
| warm-triangle-bass | Bass | +6.6 | loudness |
| dive-bass | Bass | +6.2 | loudness |
| chip-pluck-keys | Keys | +10.8 | peak |
| bell-keys | Keys | +5.6 | loudness |
| chord-stab-keys | Keys | +8.5 | loudness |
| organ-keys | Keys | +0.1 | loudness |
| slow-glass-pad | Keys | +4.0 | loudness |
| nasal-pwm-lead | Leads | +7.0 | loudness |
| smooth-legato-lead | Leads | +4.9 | loudness |
| tremolo-pulse-lead | Leads | +1.9 | loudness |
| octave-chase-lead | Leads | +4.5 | loudness |
| filtered-saw-lead | Leads | +7.8 | loudness |
| scoop-lead | Leads | +2.8 | loudness |
| low-thud-kick | Drums | +24.9 | peak |
| closed-noise-hat | Drums | +26.8 | peak |
| open-noise-hat | Drums | +27.9 | peak |
| noise-clap | Drums | +14.3 | loudness |
| low-tom | Drums | +10.5 | loudness |
| pulse-kick | Drums | +5.1 | loudness |
| clean-kick | Drums | +9.6 | loudness |
| clean-snare | Drums | +27.6 | peak |
| rimshot | Drums | +16.6 | peak |
| metal-hat-closed | Drums | +23.8 | peak |
| metal-hat-open | Drums | +24.0 | peak |
| mid-tom | Drums | +10.4 | peak |
| high-tom | Drums | +10.7 | loudness |
| sweep-kick | Drums | +9.4 | loudness |
| tracker-steps-lead | Leads | -0.8 | loudness |
| step-arp-keys | Keys | -2.5 | peak |
| noise-pluck-bass | Bass | +0.4 | loudness |
| glitch-stutter | FX | -1.5 | loudness |
| arcade-tom | Drums | +2.5 | loudness |
