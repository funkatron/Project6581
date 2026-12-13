# Drum kits: design and implementation plan

Written 2026-12-12 · starts from `main` v0.109.1 · ROADMAP "Planned: better drum sounds and more drum kits"

## 1. Decisions (Edward, 2026-12-12)

| Question | Answer |
|---|---|
| First round | **Kits and the picker first**, with kits built from new factory sounds; Edward tunes by ear afterwards |
| Factory kits | **Factory 6581** (today's kit, still the default), **Clean 8580**, **Electro** (pulse and sync), **Percussion** (toms, rimshot, clap in place of the hats) |
| What a kit holds | The four lanes **and** each drum SID's model, bus filter, boost and drum LFO. Pan stays with the patch (a mix choice) |
| Picker | **Kit** readout in the Pattern transport row, after Rate |

![Kit picker, closed](mockups/png/mock-drum-kit-picker.png)
![Kit picker, open](mockups/png/mock-drum-kit-picker-open.png)

The mockup is the real readout component placed in the live page. In the build the readout is 160 px wide, so the "16 steps · 4 lanes" status keeps its text.

**Out of scope for K1–K5:** drums made optional in synth presets (K6–K7, section 6) and user kits (K8–K11, section 7), the listening pass on Factory 6581 (Edward, after K2), more than four factory kits.

## 2. What the code does today

| Piece | File | Fact |
|---|---|---|
| Kit | `src/drum-step-sequencer.js` `defaultDrumKit()`, `validateDrumKit()` | `{name, lanes:{kick,sn,ch,oh}}`; lane = `{presetId, midiNote, level, pitchOffsetSemitones, voice?}` |
| Drum SID settings | `src/preset-library.js` `sound.engines[3..5]` (`validateEngine`) | `{model, pan, outputBoostDb, voice, filter:{cutoff,resonance,volume,mode}}` |
| Drum LFOs | `sound.drumLfos` (`validateDrumLfos`, 3 rows) | `{enabled,sync,wave,rate,syncDivision,depth,target,phase,seed,engines}` |
| Factory drum sounds | `FACTORY_PRESETS`, category Drums | 6: Low Thud Kick, Noise Snare, Closed Noise Hat, Open Noise Hat, Noise Clap, Low Tom |
| Grooves | `src/drum-groove.js` | Already carry `drumKit`, one `drumEngine` slice and `drumLfos` |
| Applying | `src/sid-studio.js` | `drumKit=validateDrumKit(…)` (≈ line 974), groove load applies `drumEngine` and `drumLfos` (≈ 2369–2379) |

## 3. Kit format (new, `src/drum-kits.js`)

```js
{
  id: 'electro',                       // stable, kebab-case
  name: 'Electro',
  lanes: { kick, sn, ch, oh },         // validateDrumKit lane rows, unchanged format
  sids: [                              // SID 4, 5, 6
    { model: 6581|8580, outputBoostDb: 0|6|12|18|24,
      filter: { cutoff, resonance, volume, mode }, lfo: <validateDrumLfo row> }
  ]
}
```

Saved in grooves, and in patches saved with **Include drum kit and pattern** (section 6), as today's fields (`performance.drumKit` with `name` set to the kit's name; `sound.engines[3..5]`, `sound.drumBuses`, `sound.drumLfos`). K1–K5 add no saved keys; K6 adds one preset field, `includesDrums`. The picker shows the kit whose name matches `drumKit.name`; once any lane or drum SID setting differs from that factory kit, it shows the name with " *" (edited).

## 4. Slices (one PR each)

### K1. Kit model and apply (`feat:`)

- New `src/drum-kits.js`:
  - `FACTORY_DRUM_KITS` (frozen array; K1 holds only **Factory 6581**, built from `defaultDrumKit()` and today's engine defaults for SID 4–6).
  - `validateKitDefinition(kit)` → normalized kit; uses `validateDrumKit` for lanes, `validateDrumLfo(row, sid)` for LFOs, the engine validators for model, filter and boost. Throws `TypeError`/`RangeError` like the other validators.
  - `kitPatch(kit)` → `{drumKit, engines:[{model,outputBoostDb,filter}×3], drumLfos}`: what applying a kit writes.
  - `matchKit(drumKit, engines, drumLfos)` → `{id, edited:boolean}|null`: factory kit by name, and whether anything differs (deep compare of the fields in `kitPatch`).
- `src/sid-studio.js`: `applyDrumKit(id)`: `kitPatch` → set `drumKit` (`validateDrumKit`), write engines 3–5's model, boost and filter through the same path a preset load uses for those fields, `Object.assign(drumLfoStates[i], row)`, then `refreshDrumTuningUi()`, `syncWorkletMirror()`, mark the patch edited. **No transport restart**: the pattern keeps playing.
- Tests (`test/drum-kits.test.js`): every factory kit validates; `kitPatch(Factory 6581)` equals today's defaults (so loading the default patch shows "Factory 6581", not edited); `matchKit` returns edited after a lane level change and after a cutoff change, not after a pan change; invalid kits throw (bad model, 4 LFO rows, missing lane).
- **Done when:** tests pass; `applyDrumKit('factory-6581')` on a fresh page changes nothing audible (Node render of the factory groove before and after: identical PCM).

### K2. New factory drum sounds and three kits (`feat:`)

- `FACTORY_PRESETS` (Drums category) gains the sounds the kits need, each a normal factory preset: **Clean Kick** and **Clean Snare** (8580), **Pulse Kick** (pulse + pitch drop), **Metal Hat Closed / Open** (built as Metal Hat: drum lane waves are mixes of the four base waves, so sync and ring aren't available; narrow high pulse with an octave flip instead), **Rimshot**, **Mid Tom**, **High Tom**. Each with a `voice` and default `pitchEnvelope` as the existing drum presets.
- `FACTORY_DRUM_KITS` adds **Clean 8580**, **Electro**, **Percussion** (lanes: Low Tom, Rimshot, Mid Tom in place of CH, Noise Clap in place of OH; lane names stay Kick/Snare/CH/OH in this round).
- **Reference study first (Edward, 2026-12-12: "listen to some SID songs for inspiration").** Before drafting the sounds, capture how classic tunes build their drums. Claude can't listen, so it reads the register writes:
  - Run each tune with `libsidplayfp-wasm` (`npm install --no-save --package-lock=false libsidplayfp-wasm`; `scripts/sid-lab-playback-probe.mjs`), sampling the registers every frame.
  - For each drum hit, record the per-frame waveform sequence (e.g. noise on frame 1, then pulse or triangle), the pitch drop in semitones per frame, ADSR, pulse width, and filter mode and cutoff.
  - **Done 2026-12-12:** findings in [drum-reference-notes.md](drum-reference-notes.md) (script `scripts/sid-drum-study.mjs`). Main finding: the classic drums switch waveform frame by frame, which drum lanes can't do yet; Edward chose option A: K2 approximates with pitch envelopes and noise mixes, and per-hit "wave steps" go on the ROADMAP for later. Base Pulse Kick, Clean Kick/Snare, Rimshot, the toms and the sync hats on those patterns.
  - The HVSC mirrors are blocked from the cloud sandbox, so Edward attaches the `.sid` files. Suggested set: Rob Hubbard (Commando, Monty on the Run), Martin Galway (Wizball), Jeroen Tel (Cybernoid II), Ben Daglish (The Last Ninja), Chris Hülsbeck (Turrican II).
- Drafts only: Edward tunes by ear afterwards (K5 is that pass).
- Tests: the factory audition matrix (`src/factory-audition-matrix.js`) covers the new presets; each kit renders its groove in the Node render without errors and with hits on time (`npm run drum-audio:timing` pattern per kit); the kits sound distinct by a crude check (RMS spectrum centroid differs between kits by more than a set margin per lane).
- **Done when:** four kits listed; each plays the factory groove in the Node render; drum fixtures still pass for Factory 6581.

### K3. Kit picker (`feat:`)

- `index.html`: `<select id="drumKit" aria-label="Drum kit">` in `.drum-transport` (after `#drumRate`), options from `FACTORY_DRUM_KITS` filled by `sid-studio.js` at mount.
- `sid-studio.js`: `change` → `applyDrumKit(value)`; on preset/groove load and after every drum edit, `matchKit(…)` sets the select's value and an "edited" flag (`data-edited`).
- `src/ui2/page-drums.js`: adopt `#drumKit` with `mountReadout(…,{label:'Kit',display: option => option.textContent + (edited?' *':'')})`, 160 px, after Rate; refresh on `drum-sids-rendered`, preset state and kit change.
- Tests: source checks (ids, order in the transport, readout label); browser smoke: choose Electro → SID 4 Sound readout shows Pulse Kick and the SID 4 Model shows its model; pattern still running (drum status unchanged); move a fader → the Kit readout shows " *"; choose Factory 6581 → " *" gone.
- **Done when:** smoke passes; switching kits while Preview plays keeps steps in time (`npm run drum-audio:timing` style check in the browser render, or the Node render with a kit switch at step 9).

### K4. Docs (`docs:`)

- Help: `drum-seq` mentions the Kit picker; `docs/ipad-ui2-qa.md` DRUMS gets kit checks; ROADMAP ticks "kit list", "factory kits", "kit picker", "kits travel with grooves and presets".

### K4b. Grooves carry SID 4–6 (`feat:`, added 2026-12-12)

- Found in K4: groove files saved only SID 4's engine (`drumEngine`), so a groove made with a kit loaded as "<kit> *". Edward chose to save all three drum SIDs.
- `src/drum-groove.js`: optional `drumSids` (three rows of `{model, outputBoostDb, filter}`, validated through `validateDrumEngineSlice`); `DRUM_GROOVE_VERSION` stays 1, and old files load with `drumSids:null`.
- `src/sid-studio.js`: export writes `drumSids` from SID 4–6. Import applies them with `applyDrumSidRows` (the same path as a kit: engines, drum buses and chip filters together), after the legacy `drumEngine`.
- Tests: round trip for every kit, and the result reads back as that kit (`matchKit`); old grooves; invalid rows throw. Browser: importing an Electro groove over Factory 6581 shows **Electro** (not edited), and Export writes all three SIDs.

### K5. Listening pass (Edward)

- Edward plays each kit on Raiden and iPad; tuning changes go in small `fix:` PRs to the presets in K2.

## 5. Risks

| Risk | First check |
|---|---|
| Applying engines 3–5 through a different path than preset load leaves the worklet out of sync | Reuse the preset-load code path for those fields; compare the worklet mirror digest after a kit switch with a fresh load of the same settings |
| A kit switch mid-pattern clicks (DC steps from filter/model changes) | The drum-click fixes (#346): volume as output level, filters primed; render a switch at step 9 and check for steps as in `test/drum-clicks.test.js` |
| "Edited" flag wrong after preset load (v1 writes without events) | Recompute on preset state and next frame, as the DRUMS page does for its readouts |
| New factory presets change the factory bank order or audition fixtures | Append to the Drums group; update the audition matrix test deliberately |

## 6. Drums optional in synth presets (K6–K7)

Added 2026-12-12. Edward: drop drum kits from synth presets by default, with a checkbox in the save dialog to include the drum kit.

### 6.1 Decisions (Edward, 2026-12-12)

| Question | Answer |
|---|---|
| What the checkbox covers | **Include drum kit and pattern**: the kit (lanes; SID 4–6 model, boost, bus filter, On switch; drum LFOs) **and** the drum pattern (grid, rate, sync, local BPM). Off saves neither |
| Presets saved before this change | Still load their drums (they carry them) |
| Factory presets | No longer carry drums: loading any factory sound leaves the drums alone (today it resets them to Factory 6581 and the default pattern) |
| Checkbox default | **Remembers the last choice** in this browser (first time: off) |
| Place in the series | After K4, before user kits |

Still with the patch either way: SID 4–6 **pan** (a mix choice, as in section 1) and everything that isn't drums.

### 6.2 Format

- New field **`settings.includesDrums`** (boolean). `validatePresetSettings` reads it as `value.includesDrums ?? true`, so every preset saved before K6 (all of which hold drum fields) counts as "with drums". **`PRESET_VERSION` stays 6**: old app versions still read new presets (missing drum fields fall back to defaults there, as today).
- A preset with `includesDrums:false` is **stored and exported without** `performance.drumSequence`, `performance.drumKit`, `sound.drumBuses` and `sound.drumLfos`. `sound.engines` keeps all six (SID 4–6 pan is used; their model, boost, filter and voice are ignored on load).
- In memory, validated settings keep today's full shape (drum fields filled with defaults), so code that reads them doesn't change. Only save, export, load and the dirty check look at `includesDrums`.

### 6.3 Slices (one PR each)

#### K6. Presets without drums: format and load (`feat:`)

- **`src/preset-library.js`:**
  - `validatePresetSettings`: add `includesDrums:boolean(value.includesDrums??true,'includes drums')` at the root of the result.
  - New `stripPresetDrums(settings)` → copy without `performance.drumSequence`, `performance.drumKit`, `sound.drumBuses`, `sound.drumLfos`, with `includesDrums:false`; for `includesDrums:true` returns the settings unchanged.
  - `writeUserPresets`, `exportPreset`, `exportPresetBank`: serialize each preset's settings through `stripPresetDrums`.
  - `factory(…)`: set `settings.includesDrums=false` before `validatePresetSettings`.
  - `presetLoadRequiresSilence(previous,next)`: compare chips 3–5 (model, `voice.enabled`) only when `next.includesDrums`.
- **`src/sid-studio.js`:**
  - `snapshotPresetSettings({includeDrums=true}={})` → `stripPresetDrums` when `includeDrums` is false.
  - `applyPresetControls(next)`: when `next.includesDrums` is false, skip `applyDrumFromPreset`, the `drumBuses` assignment, the `drumLfoStates` assignment, and for chips 3–5 everything except `pan`. The drum transport keeps running if it was.
- **`src/preset-library-ui.js`:**
  - `refreshDirty()` compares `snapshotPresetSettings({includeDrums:preset.settings.includesDrums})` with the preset, so drum edits don't mark a no-drums preset as changed.
  - **Save** (over a user preset) keeps that preset's `includesDrums`.
- **Tests (`test/preset-drums-optional.test.js`):**
  - An old stored bank (no `includesDrums`) reads back with `includesDrums:true` and drum fields intact.
  - A no-drums preset written then read has no drum keys in the stored JSON and `includesDrums:false` after reading.
  - Every factory preset has `includesDrums:false`.
  - `presetLoadRequiresSilence`: a SID 5 model change counts only when `next.includesDrums`.
  - Browser smoke (`?testHooks=1&ui=2`):
    - Set a drum cell, then load the factory sound **Init** → the cell is still set, and the drum pattern keeps running if Preview was on.
    - Load a stored with-drums preset (seeded in `localStorage` before the page loads) → its pattern and kit load.
    - Edit a drum lane level after loading a no-drums user preset → the preset is not marked unsaved.
- **Done when:** tests pass; `node --test` and lint clean.

#### K7. Save dialog with "Include drum kit and pattern" (`feat:`)

- **`index.html`:** `<dialog id="presetSaveDialog" aria-labelledby="presetSaveTitle">` containing:
  - `<h2 id="presetSaveTitle">Save preset</h2>`
  - `<label>Name <input id="presetSaveName" type="text" maxlength="64" required></label>`
  - `<label><input id="presetSaveDrums" type="checkbox"> Include drum kit and pattern</label>`
  - an error `<output id="presetSaveError" role="alert">`
  - buttons `#presetSaveConfirm` (Save, the default action on Enter) and `#presetSaveCancel`.
  It opens from the Preset library over `#presetDialog` (stacked `showModal`).
- **`src/preset-library-ui.js`:**
  - **Save as…** opens the dialog instead of `window.prompt`: the name is suggested as today, and `#presetSaveDrums` is checked from `localStorage['project6581.preset-save-include-drums']` (`'yes'`/`'no'`, missing → unchecked; `try` around storage, private mode → unchecked and not remembered).
  - On confirm: `cleanPresetName`; if the name is a duplicate, the message goes in `#presetSaveError` and the dialog stays open. Otherwise it saves `snapshotPresetSettings({includeDrums:checked})`, writes the key and closes.
  - Cancel or Escape closes without saving; focus returns to **Save as…**.
  - **Export** of an unsaved current sound uses the remembered choice; export of a saved preset uses its own flag.
- **UI v2:** the dialog uses the existing dialog styles (`.preset-dialog-header`); the checkbox row has a 44 px target. Check it at 1024 × 768 and on iPad.
- **Tests:**
  - A pure helper `includeDrumsDefault(storage)` covers yes, no, missing, and a storage that throws.
  - Source checks: ids exist, and **Save as…** no longer calls `window.prompt`.
  - Browser smoke:
    - Save as "No drums" with the box off → stored JSON has no `drumKit`. Open Save as again → the box is still off.
    - Save as "With drums" with the box on → stored JSON has `drumKit` and `includesDrums:true`. Open Save as again → the box is on.
    - A duplicate name shows the error, and the dialog stays open.
    - Escape closes and returns focus to **Save as…**.
    - Axe on the open dialog shows no serious or critical issues.
- **Done when:** smoke passes; keyboard-only save works (Tab: name, checkbox, Save, Cancel).

Docs for K6–K7 (help for Save as and the checkbox, iPad checklist, ROADMAP) go in K11 with the user kit docs.

### 6.4 Risks (drums in presets)

| Risk | First check |
|---|---|
| Tests or code that deep-compare validated settings break on the new `includesDrums` field | Run `node --test` right after the `validatePresetSettings` change, before anything else; fix fixtures deliberately |
| A no-drums preset load still touches SID 4–6 through another path (`syncEngineChipModels`, `syncEngineChipGains`) | Those re-send the unchanged engines, which is harmless; the smoke checks that the drum pattern and kit survive a factory load while Preview plays |
| The startup preset (**Init**, now no-drums) leaves the drums at whatever the page booted with | The boot state is `defaultDrumKit()`, the default bus filters and default drum LFOs (`sid-studio.js`), which is Factory 6581; K6 asserts `drumKitMatch()` is Factory 6581 at load |
| Stacked dialogs (Save over Preset library) misbehave on iPad Safari | Check the stacked `showModal` on iPad first; if it fails, close the library while the Save dialog is open and reopen it after |

## 7. User kits (K8–K11)

Added 2026-12-12 at Edward's request ("write up a plan as part of the K series"). ROADMAP "More kits": *User kits: save the current lanes as a named kit; import/export.* Builds on K1 (kit model), K3 (Kit picker) and K6–K7 (drums optional in presets), so it starts after K7. K5 (listening) can run alongside.

### 7.1 Decisions (proposed by Claude; Edward confirms or changes on the plan PR)

| Question | Proposal | Why |
|---|---|---|
| What a user kit holds | The same as a factory kit (section 3): four lanes, and per drum SID the model, boost, bus filter and drum LFO. Not pan, not the pattern | One format and one `kitPatch`/`matchKit` path for both kinds |
| Where user kits live | `localStorage`, key `project6581.user-drum-kits.v1`, at most **50** kits | Same model as user presets (`project6581.user-presets.v6`, `writeUserPresets`) |
| Where you manage them | A **Kit library** dialog like the Preset library: Factory kits (read-only) and My kits lists; **Save**, **Save as…**, **Rename**, **Delete**, **Export**, **Export all**, **Import…** | Users already know the Preset library. The Kit readout stays a plain chooser: no actions inside a listbox |
| How you open it | A **Kits…** button in the Pattern transport row, right after the Kit readout | Next to the thing it manages; the groove Import/Export buttons stay where they are |
| Kit readout list | Factory kits first, then a **My kits** group (group header in the pop-up) | Two kinds at a glance |
| Names | 1–64 characters (`cleanPresetName`), unique without regard to case across factory and user kits; a factory name is refused | `matchKit` finds a kit by `drumKit.name`, so names must be unique |
| Kit not in the list | When `drumKit.name` matches no kit (a groove or preset from someone else, or a deleted kit), the readout shows that name with " *"; choosing a listed kit replaces it | Nothing is lost on load; the name still tells you where it came from |
| Kit files | One kit: `{format:'6581kit',version:1,kit}` saved as `<name>.6581kit.json`. All: `{format:'6581kit-bank',version:1,kits:[…]}` saved as `project6581-drum-kits.6581kit.json` | Matches the groove file style (`.6581drum.json`) |
| Import name clash | Ask once to replace kits with the same names (like preset import); a clash with a factory name imports as "<name> (imported)" | Same behavior as presets; never shadows a factory kit |
| Prompts | `window.prompt` / `window.confirm` for names and deletes, as the Preset library does | Consistent; no new dialog component this round |

### 7.2 Slices (one PR each)

#### K8. User kit library: storage and files (`feat:`)

- **New `src/drum-kit-library.js`** (no DOM):
  - `USER_DRUM_KIT_STORAGE_KEY='project6581.user-drum-kits.v1'`, `USER_DRUM_KIT_VERSION=1`, `MAX_USER_DRUM_KITS=50`, `DRUM_KIT_FILE_FORMAT='6581kit'`, `DRUM_KIT_BANK_FORMAT='6581kit-bank'`.
  - `newUserKitId()` → `'user-'+crypto.randomUUID()` (fallback `'user-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)`); passes the kebab-case id check in `validateKitDefinition`.
  - `kitFromCurrent({id,name,drumKit,engines,drumLfos})` → kit definition: `lanes` from `validateDrumKit(drumKit).lanes`; `sids[i]` from `engines[3+i]` (`model`, `outputBoostDb`, `filter`) and `drumLfos[i]` as `lfo`; `name` through `cleanPresetName`. Returns `validateKitDefinition(…)`.
  - `checkKitNames(kits,factory=FACTORY_DRUM_KITS)`: throws `RangeError` on a duplicate id, a duplicate name (case-insensitive), or a factory name.
  - `readUserKits(storage)` → kit array: `null` key → `[]`; wrong `version`, not an array, or more than 50 → `RangeError`; each kit through `validateKitDefinition`. A user kit whose name now matches a factory kit (a factory kit added later) is renamed "<name> (mine)" and the bank is written back once; then `checkKitNames`.
  - `writeUserKits(storage,kits)`: validates and checks names first, then one `storage.setItem(key,JSON.stringify({version:1,kits}))`; returns the validated list.
  - `serializeKitFile(kit)` and `serializeKitBank(kits)` (two-space JSON, as grooves); `parseKitFileText(text)` → `{kits:[…]}` for either format (`SyntaxError` for bad JSON, `RangeError` for an unknown format or version). Parsed kits get **new ids** (`newUserKitId()`), so an import never collides with a stored id.
  - `mergeImportedKits(existing,imported)` → `{kits,replaced:[names],renamed:[names]}`: same name as a user kit replaces it (keeps the existing id); same name as a factory kit becomes "<name> (imported)" (then "(imported 2)" …); refuses with `RangeError` when the result would pass 50.
- **`src/drum-kits.js`:** add `findKit(id,kits=FACTORY_DRUM_KITS)` → kit or `null`. `matchKit` already takes a `kits` list.
- **Tests (`test/drum-kit-library.test.js`)**, with a fake `storage` (a `Map` with `getItem`/`setItem`):
  - `kitFromCurrent` of the default patch, renamed, equals Factory 6581 apart from id and name, and `matchKit` finds it with `edited:false` when passed `[...FACTORY_DRUM_KITS,kit]`.
  - A stored kit named like a factory kit reads back as "<name> (mine)" and the bank is rewritten.
  - Write then read round-trips. A stored bank with version 2, 51 kits or a duplicate name throws, and nothing is written when `writeUserKits` throws (storage unchanged).
  - A single kit file and a bank file round-trip through serialize/parse, imported ids differ from the originals, and bad JSON, an unknown format and a bad kit each throw.
  - `mergeImportedKits`: replace by name, factory clash renamed, over-50 refused.
- **Done when:** `node --test test/drum-kit-library.test.js` passes; `npm run lint` clean.

#### K9. User kits in the studio and the Kit readout (`feat:`)

- **`src/sid-studio.js`:**
  - State: `let userDrumKits=[]`, loaded at start with `readUserKits(localStorage)` inside `try`; a read error sets `userKitStorageError` (message shown in the Kit library in K10) and keeps `[]`, as the preset library does.
  - `allDrumKits()` → `[...FACTORY_DRUM_KITS,...userDrumKits]`.
  - `applyFactoryDrumKit(id)` becomes `applyKitById(id)`: `findKit(id,allDrumKits())`, then the same writes as K1. The test hook `applyDrumKit` points at it.
  - `currentDrumKitMatch()` passes `allDrumKits()` to `matchKit`.
  - `saveCurrentKitAs(name)` → new kit from `kitFromCurrent({id:newUserKitId(),name,drumKit,engines,drumLfos:drumLfoStates})`; `writeUserKits`; sets `drumKit.name=name` (so the readout shows it, not edited); `refreshPresetDirty()`; refreshes the select.
  - `saveCurrentKitOver(id)` (Save on a user kit): same, keeping the id and name.
  - `renameUserKit(id,name)`: rename and write; if `drumKit.name` was the old name, set it to the new one.
  - `deleteUserKit(id)`: remove and write; `drumKit` is left as is (the readout then shows "<name> *", section 6.1).
  - `importUserKits(text)` → `{added,replaced,renamed}` via `parseKitFileText` + `mergeImportedKits` + `writeUserKits`. It does not apply a kit.
  - `fillDrumKitOptions()`: rebuilds `#drumKit` as `<optgroup label="Factory kits">` plus, when any, `<optgroup label="My kits">`; when `currentDrumKitMatch()` is `null`, adds a first option `value="__current"` with the current name, `disabled`, and selects it. Called at mount, after every library change, and on preset/groove load.
  - Every storage write goes through one `saveUserKits(next)` that throws a clear `Error` when storage is unavailable (no silent loss).
- **`src/ui2/readout.js`:** the pop-up shows each `<optgroup>`'s label as a non-selectable header (`role="presentation"`, class `ss-popover__group`) before its options; arrow keys skip headers (`listTarget` works on the option items only, as now). Selects without optgroups render exactly as today.
- **`src/ui2/page-drums.js`:** the Kit readout's `display` adds " *" when `edited` **or** the value is `__current`.
- **Tests:**
  - `test/readout.test.js` (or the file that covers `mountReadout`): a select with two optgroups opens a pop-up whose option count equals `select.options.length` and that has two group headers; choosing the first "My kits" option sets the select value. A select without optgroups has no group headers.
  - Source checks in the existing sid-studio test style: `applyKitById` uses `allDrumKits()`; `currentDrumKitMatch` passes it to `matchKit`.
  - Browser smoke (headless Chrome, `?testHooks=1&ui=2`, new hooks `saveKitAs(name)`, `userKits()`, `deleteUserKit(id)`): save "Test kit" → readout shows "Test kit", `drumKitMatch()` is `{id:'user-…',edited:false}`; change a lane level → " *"; choose Factory 6581 then Test kit → lane level back to the saved value; reload the page → Test kit still in the list; delete it → readout shows "Test kit *"; the pattern keeps running throughout.
- **Done when:** tests and smoke pass; a kit saved in the browser survives a reload and plays the saved lanes.

#### K10. Kit library dialog (`feat:`)

- **`index.html`:** `<dialog id="drumKitDialog" aria-labelledby="drumKitDialogTitle">` built like `#presetDialog`: header with `#drumKitDialogTitle` "Kit library" and `#drumKitClose`; two lists `#factoryKitList` and `#userKitList`; actions `#drumKitSave`, `#drumKitSaveAs`, `#drumKitRename`, `#drumKitDelete`, `#drumKitExport`, `#drumKitExportAll`, `#drumKitImport`; `<input id="drumKitFile" type="file" accept=".json,application/json" hidden>`; `<output id="drumKitStatus" role="status" aria-live="polite">`; `<a id="drumKitExportLink" hidden>`. Opening button `#drumKitsOpen` ("Kits…") in `.drum-transport` after `#drumKit`.
- **New `src/drum-kit-library-ui.js`:** `mountDrumKitLibrary({$,getKits,getMatch,applyKit,saveAs,saveOver,rename,remove,importText,exportKit,exportAll})`:
  - Lists use buttons with `aria-pressed` for the selected kit, as `#factoryPresetList` does; choosing one applies it (same as the readout).
  - **Save** is enabled only when the current kit is a user kit and edited. **Rename**, **Delete** and **Export** are enabled only when a user kit is selected. **Save as…** is always enabled.
  - Names come from `window.prompt` (suggest the current name, or "<name> copy" for a factory kit); errors from `cleanPresetName`/`checkKitNames` go to `#drumKitStatus`.
  - Delete asks `window.confirm('Delete <name>? This cannot be undone.')`.
  - Export uses a Blob link like `exportPresetFile` (falls back to the visible "Download JSON" link on iPad). Import reads the file, reports "Imported N kits (M replaced)".
  - `showModal()` on open; focus returns to `#drumKitsOpen` on close (the `close` event).
- **`src/ui2/page-drums.js`:** adopt `#drumKitsOpen` with `adoptButton('drumKitsOpen','Open the kit library')`, placed right after the Kit readout. The status text keeps its fixed width (check the row at 1024 px and 1366 px wide).
- **Tests:** source checks for the ids and that `#drumKitsOpen` follows `#drumKit` in the transport; unit tests of the enable rules as a pure function `kitActionState({match,selectedId,userKits})` in `drum-kit-library-ui.js`; browser smoke that accepts the prompts (`page.on('dialog')`): Save as "Smoke kit", Rename to "Smoke kit 2", Export (a download event with a `.6581kit.json` name), Delete, Import that file back; the dialog closes with Escape and focus is back on **Kits…**; axe audit of the open dialog has no serious or critical issues.
- **Done when:** the smoke passes on desktop Chrome, and the dialog is usable with the keyboard alone (Tab order: lists, then actions, then Close).

#### K11. Docs (`docs:`)

- Help: a new `drum-kits` entry (`src/ui-help-content.js`) covering factory kits, My kits, what a kit holds (not pan, not the pattern) and kit files; the Kit library header gets its `?` button.
- `docs/ipad-ui2-qa.md` DRUMS: save, rename, delete, export (Files app), import, reload persistence.
- ROADMAP: tick "User kits: save the current lanes as a named kit; import/export"; reword "Kits travel with grooves … and presets" to say presets carry drums only when saved with **Include drum kit and pattern**.
- Help for K6–K7: a new `presets` help entry (`src/ui-help-content.js`; none exists today) with a `?` on the Preset library header, explaining **Include drum kit and pattern**, that it is remembered, and that factory sounds no longer change the drums; `docs/ipad-ui2-qa.md` gets the Save as checks.

### 7.3 Risks (user kits)

| Risk | First check |
|---|---|
| `localStorage` full or blocked (private mode) loses a save without notice | `saveUserKits` throws a clear error; the smoke runs once with `setItem` made to throw and expects a status message and an unchanged list |
| A user kit shares a name with a later factory kit (a K2-style addition) | `readUserKits` renames it "<name> (mine)" (K8) instead of refusing the whole bank; K8 tests this with a stored bank |
| Kit lanes point at a factory sound that is later removed or renamed | `validateDrumKit` accepts any `presetId`; playback already falls back when the sound is missing (`drumTimbreForLane` returns null). Add a test that such a kit loads and the lane is silent rather than throwing |
| Readout group headers break keyboard order in the pop-up | The readout test with optgroups covers arrow keys and Enter |

## 8. Game and industrial kits (added 2026-12-13)

Edward: "make 12 … creative and things you might hear in games or industrial music." Read as 12 factory kits in all: the four K2 kits plus eight new ones in `src/drum-kits.js`. Each lane starts from a factory Drums sound and reshapes it with lane `voice` overrides (wave, ADSR, pulse width, PWM, pitch envelope); all drum SIDs stay 8580 (Edward, 2026-11). These are drafts for the listening pass (K5).

| Kit | Kick | Snare lane | CH | OH | Character |
|---|---|---|---|---|---|
| Arcade Blaster | Pulse kick diving from +36 | Short noise snare | Thin pulse tick | Falling laser zap | Shoot-'em-up |
| Boss Fight | Long curved boom | Explosion: noise falling two octaves | Short noise | War drum (high tom, falling) | Boss battle |
| Space March | Square thump | Triangle blip | Pulse tick | Wobbling saucer (triangle + pulse) | Alien invaders |
| Lo-Fi Noise | Low noise through a resonant 300 Hz low-pass | Band-passed noise | High-passed noise | Longer noise | Noise only |
| Factory Floor | Hammer: triangle + pulse, sharp pitch drop (2026-12-13: the first boom was mostly sub-bass and hard to hear) | Anvil clang (saw + pulse, pitch blip) | Steam hiss | Long hiss, band-pass swept by a slow LFO | Industrial |
| Power Station | Squelchy PWM kick into a resonant 900 Hz low-pass | Ringing band-pass clap | Saw + pulse | Saw + pulse, long | EBM |
| Scrapyard | Oil drum (triangle + saw) | Pipe hit (triangle + pulse) | Rattling chain (8 % pulse) | Wobbling sheet metal | Junk percussion |
| Glitch Bot | Stepped arpeggio kick (+24, +12, 0, −12) | Noise stepping down two octaves | Short noise, sample-and-hold filter | Stepped triangle bleep | Table drums, glitch |

Checks (`test/drum-kits.test.js`, rendered with `dist/residfp.wasm`): every lane audible, within 6 dB of Factory 6581, and every pair of kits differs in brightness by more than 25 %. The Node render does not run drum LFOs, so Factory Floor's hiss sweep and Glitch Bot's hat filter are heard only in the browser.
