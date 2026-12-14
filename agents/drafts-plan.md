# Drafts while auditioning: design and implementation plan

Written 2026-12-13 · starts from `main` v0.119.0 · ROADMAP "Planned: drafts while auditioning sounds"

## 1. Goal and scope

Edward (2026-12-13): audition patches, kits and grooves quickly while the drums or a synth sequence keep playing, without losing changes.

1. A changed preset, kit or groove is kept as a **draft** when loading another one would replace it. Nothing asks "Discard?".
2. Each load/save dialog (Preset library, Kit library, grooves) gets a **Drafts** section: most recent first, up to **20**, oldest dropped.
3. **Save draft** takes one click. It asks for a name (prefilled with the draft's name, editable) and saves the draft as a normal preset, kit or groove.
4. Loading keeps the drum pattern and the synth sequence playing, so you can switch sounds mid-phrase.

**Out of scope:** undo/redo of single edits; syncing drafts between browsers or tabs; "Include sequence" in presets (a possible follow-up, see 2.2 Q1); per-hit wave steps; the deferred Kit readout width at 1024 px (but D5 helps, see 2.1 row 9).

## 2. Decisions

### 2.1 Proposed by Claude, confirmed by Edward (2026-12-13)

| # | Question | Proposal | Why |
|---|---|---|---|
| 1 | What counts as "changed" | **Preset:** the library's existing dirty flag (`presetDirty`, the "•" marker), which includes an unsaved "current sound" from the Lab. **Kit:** `currentDrumKitMatch()` is `null` or `edited` (the readout shows " *"). **Groove:** the current groove differs from the last groove that was loaded or saved (new baseline, section 4) | Reuses the markers the user already sees |
| 2 | Which loads keep drafts | Every load that replaces a changed item: a preset from the list, ▲ ▼, the Lab's "use in studio", a kit from the readout or the Kit library, a groove from a file or the Groove library, a preset **with drums** (it replaces the kit and the pattern), and loading a draft. **Not** importing into a library (it loads nothing), Panic, or a page reload | The rule is "a load never loses changes" |
| 3 | More than one item changed by one load | Each changed item that the load replaces gets one draft, **unless** a wider draft from the same load already holds it: a preset draft with drums holds the kit and the pattern, and a groove draft holds the kit | One load makes at most one draft per kind, with no duplicates |
| 4 | What a draft keeps | **Preset:** `snapshotPresetSettings({includeDrums})`, where `includeDrums` is the source preset's own flag (factory presets have none). An unsaved current sound with no preset is kept **with** drums. **Kit:** `kitFromCurrent(…)` (K8). **Groove:** `collectGroove()` (today's export payload) | The same data a Save would write, so Save draft is an ordinary save |
| 5 | Where drafts live | `localStorage` `project6581.drafts.v1` = `{version:1, drafts:[{id, kind, name, savedAt, data}]}`, 20 per kind, newest first; kept across reloads | The point is not losing work. Worst case is about 20 × 7 KB of presets plus kits and grooves, under 250 KB |
| 6 | The same changes kept twice | If the newest draft of that kind holds identical `data`, its `savedAt` is updated instead of adding a row | Switching back and forth makes no clutter |
| 7 | Loading a draft | Loading a draft **removes it from Drafts** and makes it the current unsaved item: the preset bar shows its name with "•", and the Kit readout shows "<name> *". Loading something else afterwards keeps it as a draft again, at the top | A draft is never in two places, and it is never lost |
| 8 | Save draft | Each draft row has a **Save…** button next to the name. Preset drafts open the existing **Save preset** dialog (`#presetSaveDialog`), with the name prefilled and **Include drum kit and pattern** checked when the draft has drums (disabled when it has none). Kit and groove drafts use `window.prompt`, as the Kit library does (K10). The prefill is the draft's name, or "<name> copy" when the name is taken (`suggestKitName`). After saving, the draft leaves Drafts and the item appears under My presets, kits or grooves. **The current sound doesn't change** | One click, then the normal save rules (unique names, factory names refused for kits) |
| 9 | Grooves have no dialog today | A new **Groove library** dialog (`#drumGrooveDialog`), built like the Kit library: **My grooves** (`localStorage` `project6581.user-grooves.v1`, at most 50), Drafts, and Save, Save as…, Rename, Delete, Export, Export all, Import…. One **Grooves…** button replaces the Import and Export buttons in the Pattern transport row (both move into the dialog) | "Save as a normal groove" needs a place for grooves to live. The transport row gets one button narrower, which gives room back to the Kit readout and the status text at 1024 px |
| 10 | Removing drafts | A **Clear drafts** button under each Drafts list, with `window.confirm`. No per-row delete | Drafts age out on their own; one control is enough |
| 11 | Storage full or blocked | If a draft can't be written, the load asks `window.confirm` "Your changes can't be kept as a draft (browser storage is full or blocked). Load anyway and lose them?" Cancel leaves everything as it is | Never lose changes silently |
| 12 | Playback on load | The drum pattern keeps running **at its current step** through every load: presets with or without drums, kits (already the case), grooves and drafts. A running synth sequence (Seq preview, or Game Arp / Arpeggiator with latched notes) keeps running from its current step. When a load needs silence (`presetLoadRequiresSilence`: routing, voice count or SID model changes), Panic still runs first and playback then resumes at the same steps | This is the audition goal. Panic stays because it prevents stuck notes when voices move |
| 13 | ROADMAP rule "loading never automatically plays a note" (Priority 1) | Reword it to "loading never **starts** playback that wasn't already running" | Item 12 changes that rule on purpose |

### 2.2 Settled (Edward, 2026-12-13)

- **Q1 = A:** keep the playing phrase (below).
- **Decision 9:** add the Groove library (D5) and groove drafts (D6).
- All proposals in 2.1 confirmed.
- **Kept phrase is not a change (found in D1):** a preset loaded while the phrase plays keeps your phrase, and that phrase isn't part of the preset, as drums aren't part of a no-drums preset. No unsaved marker for it and no draft in D3; **Save** keeps the preset's own phrase; **Save as…** and Export save what's playing.

**Q1. Which synth sequence plays after a preset load while it is running?** Presets carry the Game Arp sequence, style and rate (`performance.game`), and the handoff lists "the Game Arp is replaced on every preset load" as a known issue.

- **A. Keep the playing sequence (chosen).** While the sequence plays, a preset load takes the sound but keeps the current Game Arp sequence, style and rate, so your phrase continues with the new sound. When nothing is playing, presets load exactly as today.
- **B. The preset's own sequence (today's rule).** Playback continues at the same step, but with the new preset's sequence.

A fits "switch sounds mid-phrase", but a load then depends on whether the sequence is playing. The rule is shown in help, and the sequence page shows the kept steps. Choosing B keeps loads predictable; a later "Include sequence" checkbox (like K6–K7 for drums) would then fix the Game Arp issue.

## 3. What the code does today

| Piece | File | Fact |
|---|---|---|
| Preset load | `src/preset-library-ui.js` `loadSelectedPreset` | `if(presetDirty&&!window.confirm('Discard unsaved changes…'))return`. The same confirm is in `loadLabDraft` |
| Unsaved current sound | `preset-library-ui.js` `draftName` | Set by the Lab's "use in studio": `selectedPreset=null`, `presetDirty=true`. D3 reuses this for a loaded draft |
| Preset apply | `src/sid-studio.js` `applyPresetControls` (≈ 2576) | `resetPerformanceGenerators()` stops the arps (`gameStop`, `seqPreview=false`, `game.step=0`, `transport.clearNotes()`). With drums: `applyDrumFromPreset` → `drumStop()`. Without drums the pattern restarts at `drumsRunningAt` (K6) |
| Generators | `src/performance-play.js` `restartGenerators` (≈ 218) | Always sets `arp.step=0; game.step=0`; locks the sequence to the drum phase when the drums run |
| Groove import | `src/drum-groove-ui.js`, `sid-studio.js` `applyDrumGroove` (≈ 2531) | Files only, no library. Apply calls `drumStop()` and `performanceDrum.setRunning(false)` |
| Kit apply | `sid-studio.js` `applyKitById` (≈ 1074) | Doesn't touch the transport |
| Drums resume | `src/drum-performance.js` `drumStart({step})`, `drumRestartIfRunning()` | Already used by MIDI Continue and K6 |
| Kit library | `src/drum-kit-library-ui.js`, `src/drum-kit-library.js` | Pattern for the Groove library and for row lists (`preset-item` buttons with `aria-current`) |

## 4. Format (new, `src/drafts.js`)

```js
// localStorage['project6581.drafts.v1']
{
  version: 1,
  drafts: [                                   // newest first; ≤ 20 per kind
    {
      id: 'draft-<uuid>',                     // newDraftId(), same fallback as newUserKitId()
      kind: 'preset' | 'kit' | 'groove',
      name: 'Bright Lead',                    // cleanPresetName(source name)
      savedAt: 1765630000000,                 // UTC ms; shown with Intl.DateTimeFormat
      data: {settings} | {kit} | {groove}     // validated with the kind's own validator
    }
  ]
}
```

**Groove baseline (new state in `sid-studio.js`):** `let grooveBaseline` = `JSON.stringify(collectGroove())`, taken at boot after the startup preset, after a groove load or save, and after loading a preset with drums. `grooveChanged()` compares the current `collectGroove()` with it. No saved keys.

**User grooves (D5):** `localStorage['project6581.user-grooves.v1']` = `{version:1, grooves:[{id:'groove-<uuid>', groove}]}`, at most 50, names unique without regard to case. Files keep today's `.6581drum.json` format; Export all writes `{format:'6581drum-bank', version:1, grooves:[…]}` as `project6581-grooves.6581drum.json`.

## 5. Slices (one PR each)

Order: D1 (playback) works without drafts and is the most audible gain, so it ships first. D2 is the pure store, and D3–D6 build on it.

### D1. Loading keeps playback running (`feat:`)

- **`src/performance-play.js`:** `restartGenerators({delayMs=null, keepStep=false}={})`: with `keepStep`, `arp.step` and `game.step` are kept, modulo the new lengths (`game.step % transport.sequence.length`). Drum phase lock unchanged.
- **`src/sid-studio.js`:**
  - `applyPresetControls(next,{silenceAudio})`:
    - Before anything else: `const resume={drumStep: drum.running?drum.step:null, seqPreview, playing: seqPreview||transport.latched.length>0}`.
    - `resetPerformanceGenerators({keepDrums:true, keepPlaying:resume.playing})` in all cases. With `keepPlaying` it calls `transport.clearHeld()` instead of `transport.clearNotes()` (latched notes stay; there is no public setter to restore them) and leaves `seqPreview`, `arp.step` and `game.step` alone. `applyDrumFromPreset` no longer calls `drumStop()`/`setRunning(false)`: it sets the grid, kit, rate and sync, then, if `resume.drumStep!==null`, calls `drumRestartIfRunning()` (rate or sync may have changed).
    - When `resume.playing`, skip `transport.setSequence`, `gameArpStyle`, `gameRate` and `loadBuiltInPhrase`, so the playing phrase stays (Q1 = A). When nothing plays, apply them as today.
    - At the end: `restartGenerators({keepStep:true})` if `resume.playing`; `if(resume.drumStep!==null&&!drum.running)drumStart({step:resume.drumStep})` (after a Panic).
  - `applyPresetSettings`: the model switch is `await`ed. Resume after `ensureSidModel` succeeds; on the error path, resume with the previous settings as today.
  - `applyDrumGroove`: remove `drumStop()`/`setRunning(false)`; after the writes, `drumRestartIfRunning()`.
- **`ROADMAP.md`:** reword the Priority 1 line (decision 13).
- **Tests:**
  - `test/midi-clock-sequencers.test.js` (it drives `restartGenerators` through the mounted API): `keepStep` keeps `game.step` and wraps it when the new sequence is shorter.
  - Browser smoke, new `scripts/drafts-smoke.mjs` (`?testHooks=1&ui=2`), hooks `drumStep()`, `seqPlaying()`, `gameStep()`:
    - Preview drums, wait for step ≥ 5, load a preset **with** drums (seeded in storage) → drums still running, step not reset to 0.
    - Same with a factory preset and with a groove import (`setInputFiles`).
    - Start Seq preview, wait for game step ≥ 3, load another factory preset → still playing, and the sequence steps are unchanged (Q1 = A).
    - A load that needs silence (factory preset with another SID model) → drums and sequence still running afterwards.
- **Done when:** the smoke passes, and in the browser smoke the drum step after each load is the step before it plus the steps that elapsed (no reset to 0, no skipped step).

### D2. Draft store (`feat:`, no DOM)

- **New `src/drafts.js`:**
  - `DRAFTS_STORAGE_KEY='project6581.drafts.v1'`, `DRAFTS_VERSION=1`, `MAX_DRAFTS_PER_KIND=20`, `DRAFT_KINDS=['preset','kit','groove']`.
  - `validateDraft(row)`: `kind` in `DRAFT_KINDS`; `name` through `cleanPresetName`; `savedAt` a finite number; `data` through `validatePresetSettings` / `validateKitDefinition` / `validateDrumGroove`. Throws `TypeError`/`RangeError`.
  - `readDrafts(storage)` → array: missing key → `[]`; wrong version or not an array → `RangeError`. **A single bad row is dropped, not fatal** (a draft must not block the others); returns `{drafts, dropped}`.
  - `addDraft(drafts,{kind,name,data},now)` → new array: identical `data` to the newest of that kind → that row with `savedAt=now`, moved to the top; otherwise a new row at the top; then trims that kind to 20.
  - `removeDraft(drafts,id)`, `clearDrafts(drafts,kind)`, `draftsOfKind(drafts,kind)`.
  - `writeDrafts(storage,drafts)`: validates, then one `setItem`. Throws the storage error unchanged (`QuotaExceededError`), so the caller can ask (decision 11).
  - `keepDraft(storage,entry,now=Date.now())`: **reads fresh from storage**, adds, writes (a second tab's drafts aren't overwritten).
- **Tests (`test/drafts.test.js`)**, fake storage as in `test/drum-kit-library.test.js`:
  - Round trip for each kind; newest first; the 21st preset draft drops the oldest preset draft and leaves kit drafts alone.
  - Identical data updates `savedAt` and adds no row.
  - A stored list with one corrupt row reads the others and reports `dropped:1`; version 2 throws.
  - `writeDrafts` with a `setItem` that throws leaves the stored value unchanged and rethrows.
- **Done when:** `node --test test/drafts.test.js` and `npm run lint` pass.

### D3. Preset drafts (`feat:`)

- **`src/preset-library-ui.js`:**
  - `mountPresetLibrary` takes `drafts:{keep(entry), list(kind), remove(id), clear(kind)}` from the studio (storage stays at the edge).
  - `keepPresetDraftIfChanged()`: when `presetDirty`, `keep({kind:'preset', name: currentPreset()?.name ?? draftName ?? TEXT.currentSound, data:{settings: snapshotPresetSettings({includeDrums: currentPreset()?.settings.includesDrums ?? true})}})`. On a storage error: `window.confirm(TEXT.draftNotKept)`; Cancel aborts the load.
  - `loadSelectedPreset` and `loadLabDraft`: replace the `Discard unsaved changes` confirm with `keepPresetDraftIfChanged()`.
  - New list `#presetDraftList` (`aria-label="Drafts"`) under My presets: one row per draft = a `preset-item` button (name and time, loads the draft) and a **Save…** button (`aria-label` from `TEXT.saveDraft(name)`). Empty: `TEXT.noDrafts`. **Clear drafts** `#presetDraftsClear`.
  - Loading a draft: `keepPresetDraftIfChanged()` first, apply `draft.data.settings`, `remove(draft.id)`, then `selectedPreset=null; draftName=draft.name; presetDirty=true` (as `loadLabDraft`).
  - Save… on a draft: `openSaveDialog({name, settings, hasDrums})`. The existing submit path saves `settings` instead of a fresh snapshot when a draft is pending, then `remove(draft.id)`. Checkbox: checked and enabled when `settings.includesDrums`, otherwise unchecked and disabled.
  - Strings in one `TEXT` object, as in `drum-kit-library-ui.js`. Times: `Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'})`, plus the date when not today.
- **`src/sid-studio.js`:** pass `drafts` backed by `src/drafts.js` and `localStorage` (`try` around storage; unavailable → `keep` throws, which leads to the confirm).
- **`index.html`:** the Drafts heading, `#presetDraftList` and `#presetDraftsClear` in `#presetDialog`; existing list styles.
- **Tests:**
  - Unit: a pure `draftRowLabel(draft, now, locale)` gives the name and a time (test the parts, not the wording).
  - Source check: `loadSelectedPreset` no longer calls `window.confirm` for discards.
  - Browser smoke (`drafts-smoke.mjs`):
    - Load Init, change cutoff, load another factory preset → no confirm dialog; Drafts has one row.
    - Load the draft → cutoff is back; the preset bar shows the dirty marker; Drafts is empty.
    - Load another preset → the draft is back at the top.
    - Save… → the Save dialog has the name prefilled; save → the preset is in My presets, Drafts is empty, and the current sound is unchanged.
    - 21 changed loads → 20 rows.
    - `setItem` made to throw → the confirm appears; Cancel keeps the current sound.
    - Axe on the open dialog: no serious or critical issues.
- **Done when:** the smoke passes; keyboard only: Tab reaches each draft row and its Save… button.

### D4. Kit drafts (`feat:`)

- **`src/sid-studio.js`:**
  - `keepKitDraftIfChanged()` (built as `keepDraftsForLoad`): when the drums changed since they were last loaded or saved (a baseline taken at each kit, preset-with-drums and groove load; as built, instead of `currentDrumKitMatch()` being `null` or `edited`, which would also keep unedited kits whose name isn't listed, such as a preset's own kit), `keepDraft({kind:'kit', name: drumKit.name, data:{kit: kitFromCurrent({id:newUserKitId(), name: drumKit.name, …})}})`.
  - Called at the start of `applyKitById` (readout and library), and from preset loads with drums and groove loads when no wider draft from the same load holds it (decision 3: the load passes `{coveredKinds}` down).
  - `applyKitDraft(id)`: keep the current kit if changed, apply `kitPatch(draft.data.kit)` through the same writes as `applyKitById`, `removeDraft`. The readout then shows "<name> *", because the name matches no listed kit, or matches one but differs.
  - `saveKitDraft(id, name)`: `saveUserKits([...userDrumKits, {...draft.data.kit, id:newUserKitId(), name}])`, `removeDraft`. Doesn't apply the kit.
- **`src/drum-kit-library-ui.js`:** a Drafts list `#kitDraftList` and `#kitDraftsClear` after My kits; Save… uses `win.prompt(TEXT.promptSaveDraft, suggestKitName(draft.name, allKits))`. New deps `getDrafts`, `applyDraft`, `saveDraft`, `clearDrafts`.
- **`index.html`:** the lists in `#drumKitDialog`.
- **Tests:** a unit test for the cover rule as a pure function `draftsForLoad({presetChanged, presetHasDrums, kitChanged, grooveChanged, replaces})` → kinds to keep, covering all eight combinations. Browser: edit a lane level, choose Electro in the readout → one kit draft; load it → the lane level is back and the readout shows " *"; Save… "My draft kit" → in My kits; the pattern keeps running throughout.
- **Done when:** smoke passes; `drafts-smoke.mjs` total under one minute.

### D5. Groove library (`feat:`)

- **New `src/drum-groove-library.js`** (no DOM), modeled on `drum-kit-library.js`: `USER_GROOVE_STORAGE_KEY`, `MAX_USER_GROOVES=50`, `readUserGrooves`, `writeUserGrooves`, `checkGrooveNames`, `serializeGrooveBank`, `parseGrooveFileText` (a single `.6581drum.json` or a bank), `mergeImportedGrooves` (same rules as kits; factory grooves came later, see factory-grooves-plan.md).
- **New `src/drum-groove-library-ui.js`:** `mountDrumGrooveLibrary(…)`, modeled on `mountDrumKitLibrary`: My grooves (clicking one loads it), Save (enabled when the current groove came from My grooves and changed), Save as…, Rename, Delete, Export, Export all, Import…, and the status output. A pure `grooveActionState` for the enable rules.
- **`index.html`:** `<dialog id="drumGrooveDialog" aria-labelledby="drumGrooveDialogTitle">`; `#drumGroovesOpen` ("Grooves…", `aria-haspopup="dialog"`) replaces `#drumGrooveExport` and `#drumGrooveImportBtn` in `.drum-transport`; `#drumGrooveFile` moves into the dialog.
- **`src/drum-groove-ui.js`:** removed; its export and import code moves into the library UI. `src/ui2/page-drums.js` adopts `#drumGroovesOpen` instead of the two buttons.
- **`src/sid-studio.js`:** `grooveBaseline` and `grooveChanged()` (section 4), `currentGrooveId` (set by a library load or save, cleared when a file import or preset load replaces the groove).
- **Tests:** unit tests as in K8 (round trip, 51 refused, duplicate names, bad files); source checks (`#drumGroovesOpen` follows `#drumKitsOpen`; the old button ids are gone); browser: Save as "Smoke groove" → reload → load it → grid back; Export gives a `.6581drum.json` download that imports back; a groove exported by v0.119.0 imports; Escape returns focus to Grooves…; axe clean. Check the transport row at 1024 and 1366 px: Kit readout and status text not cut shorter than today.
- **Done when:** smoke passes; the ui2 control inventory lists the new ids.

### D6. Groove drafts (`feat:`)

- `keepDraftsForLoad` in `sid-studio.js` passes `grooveChanged()` to `draftsForLoad`; when a groove draft is due it keeps `{kind:'groove', name, data:{groove: currentGroove()}}` (it holds the kit, so no kit draft). It already runs before a groove load (file, library, ▲ ▼, draft) and before a preset load with drums (decision 3). A loaded groove draft sets `grooveBaseline=null`, so it counts as changed until saved or replaced, like a kit draft.
- Drafts list `#grooveDraftList` and `#grooveDraftsClear` in `#drumGrooveDialog`; loading a draft applies it with `applyDrumGroove` (the drums keep running, D1) and removes it; Save… prompts for a name and adds the groove to My grooves.
- **Tests:** browser: tap two cells, load a saved groove → one groove draft and no kit draft (the groove draft holds the kit); load the draft → the cells are back; Save… → in My grooves.
- **Done when:** the smoke passes.

### D7. Docs (`docs:`)

- Help (`src/ui-help-content.js`): `presets` and `drum-kits` get a Drafts bullet; a new `drum-grooves` entry with a `?` on the Groove library header; `drum-seq` names Grooves… instead of Import and Export, and says that loads keep the pattern playing.
- `docs/ipad-ui2-qa.md`: drafts in each dialog, Save draft, reload persistence, playback through loads (audio check: no gap, no stuck notes).
- ROADMAP: tick the four drafts items.
- `agents/ui2-control-inventory.md`: rerun for the new ids (also clears the deferred K-series rerun).

## 6. Risks

| Risk | First check |
|---|---|
| Resuming the synth sequence after a Panic plays a stuck or doubled note | D1 smoke loads a silence-needing preset while Seq preview runs, then checks that no SID voice is still gated after Stop (`sidVoicesGated()` test hook, new); listen on iPad (D7) |
| Synth and drums drift apart after a load | `restartGenerators` already locks to the drum phase; the smoke reads both steps after the load and expects them to agree as they did before |
| The sequence keeps playing while `ensureSidModel` swaps the SID model | Resume only after the `await` (D1); during the swap the generators are stopped, as today |
| Draft writes on every load slow switching on iPad | One `JSON.stringify` of ≤ 60 rows (< 250 KB) per load; measure `keepDraft` time in the smoke and keep it under 10 ms on desktop |
| Storage full: user presets and kits fail to save because drafts use the space | Drafts are capped (decision 5); the quota confirm (decision 11) names the cause; test with a `setItem` that throws |
| Two tabs both writing drafts | `keepDraft` reads storage fresh before writing; the last write wins only for the same moment |
| Removing the groove Import/Export buttons breaks muscle memory or tests | D5 updates the source checks deliberately; help and the iPad checklist describe Grooves… |
| Keeping the phrase (Q1 = A) surprises someone who loads a preset to get its sequence | Help says it; stopping the sequence and loading again gives the preset's sequence |
