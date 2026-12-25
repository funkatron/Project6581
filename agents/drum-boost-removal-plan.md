# Plan: remove the drum SID Boost; the pre-FX Drums trim carries the level

> Since 2026-12-25 every Drums trim is 18.5 dB lower and the Pre-FX meter reads dBFS at the output: see `agents/level-retune-plan.md`. Levels below are on the older scale.

Owner decisions (Edward, 2026-12-21):
- Remove the per-drum-SID **Boost** (0/+6/+12/+18/+24 dB). "Trim should be handled by the inputs to the effects, period": the pre-effects **Drums trim** must be able to raise the drums as far as needed.
- Do it with **sound design + level**: the trim takes the level the boost used to give, then a measured sound-design pass makes the kits louder at the source so they need less trim.
- Saved kits keep sounding the same (convert them; don't ignore old values).

Read first: `agents/fx-input-trim-plan.md` (how the trim and Pre-FX meter work), `src/fx-chains.js` (`trim`, `FX_TRIM_MIN_DB`, `FX_TRIM_MAX_DB`, `fxInputGains`), `native/sid_bridge.cpp` (`sid_set_chip_gain`, the mix), `src/drum-kits.js`, `src/drum-kit-library.js`, `src/preset-library.js`, `src/drum-groove.js`, `test/factory-headroom.test.js`.

## Measurements this plan rests on (2026-12-21, dist/residfp.wasm)

Peak of the Drums stem, two bars of every lane, in dB of the engine's full scale (the Pre-FX meter's scale):

| Kit | Boosts SID 4/5/6 | Peak | RMS |
|---|---|---|---|
| Power Station | 18/24/24 | −8.8 | −26.6 |
| Factory Floor | 18/24/24 | −9.9 | −28.8 |
| Boss Fight | 24/24/18 | −10.0 | −23.3 |
| Lo-Fi Noise | 24/24/24 | −10.4 | −27.7 |
| Glitch Bot | 18/24/24 | −11.2 | −26.0 |
| Clean 8580 | 18/24/24 | −11.7 | −29.8 |
| Scrapyard | 18/24/24 | −12.1 | −29.1 |
| Percussion | 18/24/24 | −12.3 | −29.5 |
| Factory 6581 | 24/24/24 | −12.7 | −33.5 |
| Tracker | 18/24/24 | −13.1 | −27.6 |
| Demo Scene | 18/24/24 | −13.1 | −28.8 |
| Arcade Blaster | 12/24/24 | −14.8 | −35.4 |
| Space March | 18/24/24 | −14.8 | −29.5 |
| Electro | 12/24/24 | −15.1 | −32.4 |

One SID with no boost, centred, full-volume voices (any waveform): 6581 one voice −30.4, three voices −22.4; 8580 one voice −37.3, three voices −27.3. The engine divides every SID by six (−15.6 dB) and centre pan costs −3 dB, so one SID can never reach full scale on its own.

Facts the plan depends on:
- The boost is applied in `native/sid_bridge.cpp` to each chip's samples before an unclipped float sum (the stems). Moving gain from the boost to the trim changes nothing in the sound; only the numbers move.
- Lanes map to drum SIDs by `DRUM_SLOT` in `src/drum-voice-policy.js`: kick → SID 4, sn → SID 5, ch and oh → SID 6.
- Lane `level` is an integer 0–100 (`src/drum-step-sequencer.js`).
- The native engine starts drum chips at +6 dB (`chip_gain[drum] = gain_from_db(6)` in `sid_bridge.cpp`). Do **not** rebuild the WASM: send `set-chip-gain` 0 from JS instead.

## Phase 1 — move the level to the trim (one PR, `feat:`)

**As built (0.169.0).** Where the build differs from the steps below, the build is right:
- The conversion lives in `src/drum-boost.js` (`oldDrumBoosts`, `convertDrumRow`, `convertedDrumsTrim`, `convertDrumBoosts`), and kits, presets and grooves each call it from their validator.
- **No storage versions were bumped.** New data never writes `outputBoostDb`, so its presence is what marks old data; every reader converts it whenever it appears. Old files import with no version change, and a converted object reads back unchanged.
- An old trim adds to the top boost: new trim = (old chain trim, 0 when none) + max boost, clamped to −24…36.
- A groove with SID rows but no Drums chain keeps the converted level in a new `drumTrim` field (null otherwise); loading it sets the Drums trim.
- **Fine drum bus volume** (Edward, 2026-12-21: "change the bus volume slider to allow 0.1 changes"). The drum SIDs already took their volume as the engine's output level (`drumVolume` in `src/residfp-worklet.js`), but every writer cut it to the $D418 nibble's 16 steps first. Now the drum bus volume and the bus × lane level keep 0.1 % steps, and register $19 (read-only on a real SID) carries where the level sits inside its nibble step (`volumeRegisters` in `src/sid-filter-ui.js`; `SidRegisters.setFilter` writes it before $18). `drumVolume` takes $19 for drum chips and never writes it; `scaleVolume` drops it for SID 1–3. With an older WASM (no `sid_set_chip_level`) volume works as before. Lanes now play at their set level instead of the nearest step: up to about ±1 dB on factory lanes, mostly quiet hats.
- Converted volumes keep 0.1 % steps, and the kick SID allows for the kick's cap: the kick plays bus volume × 1.1 capped at 100 %, so with the kit's kick lane known the new volume comes from the capped old level (Clean 8580 and the other 18/24/24 kits: SID 4 volume 45.6, not 50.1).
- Boss Fight: SID 6 volume 50.1. With fine volume every lane of Clean 8580, Electro and Boss Fight renders within 0.6 dB of the old kit (Boss Fight measured within 0.02 dB).
- UI, from the art board "SID Studio drums: column without Boost", board E (Edward, 2026-12-21): the trim covers all three drum SIDs, so it is one **TRIM +24 dB ›** chip in the DRUM SIDS header, before (?), not a control per column. It opens a pop-up (`src/ui2/drums-trim-sheet.js`) with a large Trim fader and the Pre-FX meter (`src/ui2/fx-input.js`, shared with the FX page); its fader writes `#fxDrumsTrim` and follows it. Model moved down under Vol/Pan where Boost was; Sound and Pitch took its width.
- Trim moves in 0.1 dB steps on both chains (Edward, 2026-12-21: "make the trim jumps more precise").
- Tests: `test/drum-boost.test.js` (conversion of kits, presets and grooves, the kick cap, and a rendered parity check on Clean 8580, Electro and Boss Fight, rebuilt with their old boosts), `test/ui2-drums-trim.test.js`, fine volume in `test/drum-clicks.test.js`.


### 1. Trim range and defaults (`src/fx-chains.js`)
- `FX_TRIM_MIN_DB=-24`, `FX_TRIM_MAX_DB=36`. 36 covers the loudest old boost (24) plus 12 dB for user kits.
- Drums default trim is **+24 dB** (the old default boost, `validateDrumEngineBoost(undefined)` returned 24). Synth default stays 0. Make `defaultFxChains()` set `drums.trim=24`; keep `defaultFxChain()` at 0 and add `DEFAULT_DRUMS_TRIM_DB=24`.
- A Drums chain saved without `trim` (0.168.0 had trim, but older chains don't) loads at `DEFAULT_DRUMS_TRIM_DB`; a Synth chain at 0. `validateFxChains` knows which part it validates; pass the default in.
- `index.html`: `fxSynthTrim` and `fxDrumsTrim` get `max="36"`; `fxDrumsTrim` gets `value="24"`.

### 2. Engine: drum SIDs at unity (`src/residfp-worklet.js`, `src/create-residfp-audio.js`)
- After `load` (and after every engine reload/model switch that re-inits chips), set chip gain 0 dB on chips 3–5 (`sid_set_chip_gain(chip,0)`). Search for `set-chip-gain` callers in `src/sid-studio.js` / `src/sid-engines.js` and remove every call that sends a drum boost.
- Keep the `set-chip-gain` message itself (lab tools may use it).

### 3. Data: drop `outputBoostDb`, convert on read
Every place that reads a drum engine: `src/drum-kits.js` (factory list and `validateDrumKit`), `src/drum-kit-library.js` (user kit bank and kit files), `src/preset-library.js` (drum parts of presets, all importable versions), `src/drum-groove.js` (grooves that hold a kit/engine), `src/sid-engines.js`, `src/drum-step-sequencer.js` (`DRUM_BOOST_DB`, `validateDrumEngineBoost`).

New field: a kit carries `trim` (dB, validated with the FX trim rules). Loading a kit sets the Drums chain's trim to `kit.trim`, whether or not the kit holds `fx`. When a kit holds `fx`, `kit.trim` wins over `kit.fx.trim`; on save write both equal.

Conversion (as built: `src/drum-boost.js`, used by every reader):
1. Read boosts `b = [b4,b5,b6]` (missing → 24, the old default).
2. `T = max(b)`. `kit.trim = T` (if the kit already has a `trim`, it is a new-format kit: skip conversion).
3. For each drum SID `s` with `b[s] < T`: scale its **bus filter volume** (the engine `filter.volume`, 0–100): `volume = Math.round(volume * 10 ** ((b[s] - T) / 20))`. Do **not** scale lane `level`: lane level also lowers sustain and shortens decay (`drumLaneTimbre` in `src/drum-lane-trigger.js`), so it changes the sound. The bus volume only sets the level (the nibble is applied as a linear output level, `drumVolume` in the worklet).
4. Delete `outputBoostDb` from the engines.
- (Not done; see *As built*.) Bump versions so the conversion runs once and old files still import: `USER_DRUM_KIT_VERSION` 1→2 (read v1 and convert, write v2), kit file `KIT_FILE_VERSION` 1→2 (import 1 and 2), `PRESET_VERSION` 8→9 (add 9 to `IMPORTABLE_PRESET_VERSIONS`, add a v8 legacy storage key following the v3–v7 pattern), grooves likewise if they carry a version.
- Precision (measured 2026-12-21, every factory kit converted this way, each lane alone): 0.00 or +0.53 dB on every lane except Boss Fight (SID 6 at +18): ch −1.97 dB, oh −0.85 dB. The volume nibble has 16 steps, so quiet lanes round coarsely. User kits accept this; factory kits are tuned by hand (step 4).

### 4. Factory kits
Convert the factory list with the same rule, by hand in the source (so the source shows the new values): each kit gets `trim:` its max boost; SIDs that had a lower boost get the scaled bus volume; `kitSids` loses its boosts argument. Then tune Boss Fight's SID 6 bus volume (or its hat lane levels) until every lane is within 0.6 dB of the old render. (Not reachable; see *As built*.)

### 5. UI: the Boost picker goes (art board first)
`src/ui2/drum-sid-column.js` lays the column out as "Output over Boost" (and `src/sid-engine-panels-ui.js` builds the select). Removing it changes the column, so **art board two or three options for the drum SID column without Boost on the "SID Studio" canvas and get Edward's pick before changing the UI** (picked: board E, see *As built*). Then remove the select, `DRUM_BOOST_DB`, and their tests.

### 6. Help and docs
- `src/ui-help-content.js`: remove Boost wording; the 'fx-chains' trim bullet says the Drums trim sets the drum level (kits set it when loaded).
- ROADMAP: "Drum level boost — shipped" section gets a line that Boost was removed (this PR); the headroom paragraph explains kit peaks now include the kit trim.

### 7. Tests
- `test/fx-chains.test.js`: range −24…36; Drums default 24, Synth 0; old Drums chain without trim → 24.
- New `test/drum-boost-conversion.test.js`: `[18,24,24]` → trim 24, SID 4 bus volume 100 → 50; `[12,24,24]` → SID 4 volume 100 → 25; lane levels never change; `[24,24,24]` → levels unchanged; a kit that already has `trim` is untouched; missing boosts → 24.
- Rendered (skip without `dist/residfp.wasm`): for every factory kit, the old kit with its boosts and the converted kit with its trim (apply `10**(trim/20)` to the Drums stem) peak within 0.6 dB, each lane alone and all lanes together.
- `test/factory-headroom.test.js`: stop sending `set-chip-gain` boosts; multiply the drums stem by the kit's trim gain; keep the −6 dB ceiling.
- Storage round trips: a v1 kit bank, a v1 kit file and a v8 preset load, convert and save as the new versions.
- Update every test listed by `grep -rln "outputBoostDb\|DRUM_BOOST_DB\|validateDrumEngineBoost" test`.

### 8. Checks and release
`node --test`, `npm run lint`. Commit `feat: drum level moves from the SID Boost to the pre-FX Drums trim`, minor bump, `node scripts/sync-package-version.mjs`, "chore: sync package version". PR checklist (iPad/Mac): every factory kit sounds as loud as on 0.168.0; a kit saved on 0.168.0 loads at the same level; the Drums trim shows the kit's value after loading a kit; the Pre-FX meter reads the same as before for a factory kit.

## Phase 2 — louder sounds at the source (separate plan after Phase 1)

**Done first (Edward, 2026-12-22): trims that match the kits.** Each factory kit's `trim` puts it at −27 dBFS RMS on the all-lanes groove (`KIT_LOUDNESS_DB`, src/drum-kits.js); the highest peak (Factory 6581, Default Beat) is at −6 dBFS, so there is no room to raise them all further. A fresh patch starts at the Factory 6581 trim (`FACTORY_DRUMS_TRIM_DB`, +30.2); saved data without a trim still loads at +24 (`DEFAULT_DRUMS_TRIM_DB`). Factory grooves carry their kit's trim. A sound change below must set the kit's trim again; `test/factory-headroom.test.js` fails otherwise.

Goal: kits need as little trim as possible, and kits match each other in loudness. Targets: each factory kit peaks at −9 ± 1 dB pre-FX on the all-lanes groove; kit RMS within 3 dB of each other (today the spread is 12 dB); trim as low as the sounds allow, ideally ≤ +12 dB.

Means, measured one at a time per lane with the script from this plan (render each lane alone, peak and RMS):
- Voice stacking on a hit (up to +10 dB on one SID), where the drum voice policy allows it without stealing voices from overlapping hits (check `src/drum-voice-policy.js` first; hats share SID 6).
- Filter settings that cut level (high-pass and band-pass buses on the snare/hat SIDs), and resonance.
- Lane levels below 100 that exist only to balance against the old boosts.

Phase 2 ends with a listening pass with Edward on iPad (kits against a loud PWM lead; ROADMAP kick item), so write its plan with options per kit once Phase 1 is merged.
