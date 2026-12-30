# UI v2 (redesign) architecture

Rules for building the redesigned interface ("v2"). The designs are frozen landscape artboards (1366 × 1024) plus a design system with tokens and `ss-*` components. These are owned by the project owner, and links are in the PR descriptions. This file is the in-repo summary that agents need. The full plan with PR slices U0–U11 (interface) and E1–E7 (engine and format) is kept with the designs.

<<<<<<< HEAD
**Status:** U11a: v2 is the only interface. `index.html` links the v2 stylesheets (the `data-ui="2"` attribute and selector scope went in cleanup C6); `?ui=` and the Prefs switch are gone; `src/ui-version.js` keeps only `UI2_STYLESHEETS` and the gallery flag. U11b removed v1-only CSS (rules matching only retired containers). U11c removed the LFOs tab (`#tabLfos`; `#lfoPanel` is a region the shell moves onto SYNTH) and the static FX lead paragraph. Retired containers that still hold ids stay: sid-studio reads those controls. Before U11a, U10: v2 is the default (`uiVersion()` returns 2 unless `?ui=1` or a stored `'1'`); the classic interface stays one release, then U11 removes it. `scripts/browser-smoke.mjs` pins `?ui=1` until U11. Earlier: U0–U3d and E8 merged (SYNTH complete); U4 (SEQ) built. U1 added the flag, tokens and components (`src/ui-version.js`, `src/ui2/`) and a gallery at `?ui=2&gallery=1`. U2 adds the app shell: with `?ui=2` the app has the v2 top bar, master meter, page area and keyboard drawer bar; the pages inside are still the v1 panels until U3–U8.
>>>>>>> origin/main

## U3a SYNTH top row (`src/ui2/page-synth.js`, `synth-logic.js`, `pages.css`)

- **Row:** Voices · Oscillators · Envelope generators, as on the `Main` board, inserted at the top of `#voicePanel` (inside it, so edits still mark the patch `*`). Mounted from `studio-bootstrap.js` after the shell, v2 only.
- **Voices:** `#voiceAssign` (switch), `#detune` (fader; dimmed while sid-studio sets it `disabled` at Unison 1), `#voiceCount` and `#unisonCount` (vertical pickers; disabled options cannot be picked), `#voiceCapacity` kept as a hidden live region. Active voices shows **allocation** (oscillators 1…Voices, SID by SID) as dim lights, and **live gates** as glowing ones: the worklet tracks the gate bit of each SID 1–3 voice from register writes and sends the masks with `meter-levels` (`onVoiceGates` in `sid-engine-panels-ui.js`). The **Aftertouch** button sits under Assign and opens the routes dialog.
- **Oscillators / Envelopes, per SID 1–3:** from each `.sid-engine-card`: `[data-prop=enabled]` (header light; fires `input` then `change`, because the card listens on `input`), `wave` (icon switch), `pulse`, `pwmDepth`, `pwmRate`, `attack`, `decay`, `sustain`, `release` (faders, double-tap = factory init voice), `model` (picker). PW/PWM/Rate are dimmed in place unless Pulse (v1 hides the rows).
- **Cards are rebuilt on every preset or groove load.** `sid-engine-panels-ui.js` fires `sid-engines-rendered` on `#sidEngines` after `render()`; the page re-adopts from the new cards. Any later page that adopts card controls must do the same.
- **Still in the v1 cards** until U3b/U3d: pan, volume, cutoff, resonance, filter mode, the meter and the pitch envelope editor. `.play-target` and `.scale-controls` are hidden (Play is on the drawer bar, KEY on the top bar).
- **Modulation display:** sid-studio finds a modulated control inside its card (`querySidEngineCard`, `closest('.param-row')`). Adopted controls are no longer there, so their LFO "effective value" text and track are not shown in v2 until U3c adds the fader LFO band. No sound change.
- **Wave + Step (2026-12-18, board "Wave steps on SYNTH", A):** the Wave switch's four radios and a **Step** button form one joined vertical segment group (`.ss-seg.ss-seg--v.ss-synth-waveseg`), running from under the label down to the slider values, as the drum SIDs' wave row does horizontally. The radios keep their own radiogroup; Step is the last segment (flex 1.2, 12u text), lit (`data-on`) while that SID's steps are on (from the editor's `drum-steps-change`). It opens the DRUMS steps pop-up (`createDrumSheet` with `sids`, `findSteps`, `column:'.ss-synth-group'`, `rerender:false`; the page calls `refresh()` after re-adopting): black, beside the SID's group, on the SID's tint. The editor (`mountWaveStepsEditor`) lives in each SID 1–3 card; the steps stop when the key is let go.
- `.ss-retired` hides a v1 container whose controls moved (kept in the DOM; `!important` because v1 display rules beat `[hidden]`).

## U3b SYNTH second row: Filter · Mix (same files)

- **Filter, per SID:** `select[data-filter=mode]` (switch LP/BP/HP), `input[data-filter=cutoff]` (fader, `curve:'log'`), `input[data-filter=resonance]`. A RESPONSE picture (two-pole curve of the settings over 50 Hz – 10 kHz; not a measurement) follows them.
- **Mix, per SID:** `[data-prop=pan]`, `input[data-filter=volume]` (faders). SCOPE: the selected wave's shape at the SID's live level, with a 16-cell L/R meter split by pan (`chipPanStereoPeaks`). The engine sends per-chip peaks, not samples.
- **Levels:** `sid-engine-panels-ui.js` exports `onChipLevels(listener)`; `publishChipLevels()` calls listeners with the chip peaks. While SYNTH is open (`#workspace[data-tab]`), the page repaints scopes and meters on one `createMeterLoop()` frame, only when the lit count, the level step (0.05) or the shape changes.
- **M/S** for SID 1–3 toggle `synthSidMute` (`src/synth-sid-mute.js`, E8 #245): live state, not saved; sid-studio sends the silenced set to the engine (`setChipMute`). A silenced column dims its scope.
- The v1 cards now show only their title and the pitch envelope editor (U3d); the header meter is hidden.

## U3c SYNTH LFOs (`page-synth.js`, `lfo-picker.js`, `synth-logic.js`)

- **Adopted from `#lfoControls`** (v1 `lfo-panel-ui.js`), by aria-label per fieldset: `LFO n On|Sync` (LEDs), `Wave` (icon switch; option text set to wave names in v2), `Rate Hz` (fader) or `Rate division` (select: driven by a range **proxy** fader that steps through its options), `Depth` (fader), `Target` and `Engines` (hidden; written by the picker).
- `lfo-panel-ui.js` fires `lfo-panel-rendered` on `#lfoControls` after every `renderLfos()` (preset load **and** Sync toggle, which swaps Rate Hz ↔ division); the page re-adopts. `#lfoPanel` is retired.
- **Picker** (`lfo-picker.js`, board `Picker`): dialog beside the readout (flips left when there is no room). Engines buttons keep it open; a target closes it and returns focus. PWM rows show only when a chosen SID is on Pulse or a PWM target is already set (`showPulseTargets`).
- **LFO band** on every modulated SYNTH fader: `modulationBand()` = base ± summed depth × half the target range (`LFO_TARGETS`), clamped, coloured by the first LFO's engines. Recomputed on LFO and base-value changes; static range, not the live position. sid-studio's v1 modulated-value text stays off for adopted controls (it finds them only inside v1 cards; `setModulationTrack` would re-parent an input, so keep it that way).

## U3d pitch envelope sheet and monitor (`pitch-sheet.js`, `monitor.js`)

- **Sheet** (board `PitchEnv`): inside the SYNTH page (so inside `#voicePanel`), over a scrim; non-modal (Esc, Close, scrim). SID 1–3 tabs. It adopts each card's `fieldset.pitch-envelope-editor` (v1 `pitch-envelope-editor.js`: graph, handles, inspector unchanged) and skins its Shape/Interpolation/End selects as switches. The v1 editor writes its selects without events while dragging, so the sheet refreshes on input/change/pointerup/click. Keep select references on the pane: the switches move them out of the editor.
- **P.Env readout** per SID in the Oscillators column opens the sheet on that SID.
- With every control adopted, `#sidEngines` (the v1 cards) is retired; it still receives `render()` and fires `sid-engines-rendered`.
- **Monitor** (board `Monitor`): when `#keyboard` is hidden (Hide keyboard, observed via `hidden`), the drawer keeps its height (`!important` over v1's 49 px) and shows a wide scope + 24-cell vertical meter per SID; octave and Slim are hidden in place. Fed by the same `onChipLevels` data as the Mix scopes.
## U8 FX (`src/ui2/page-fx.js`, `fx-logic.js`, `pages.css`)

- Input: `#fxInputKeys`, `#fxInputDrums` as tall LEDs; Bypass is a proxy (lit = both off; tap = both off, tap again restores) sharing `fxToggleState` with the drawer FX toggle. Decorative SVG join and arrows (`aria-hidden`).
- Sections from `FX_SECTIONS`: readouts (Mode, Mode, Rate), toggles (Stereo, Sync), faders over the `#fxPanel` ranges with text from `master-fx-format.js` (`MASTER_FX_RANGE_FORMATS`, also used by the v1 outputs). Delay Rate/Time follow Sync: the one not in use is dimmed in place (`is-disabled` + `inert`), both stay in view. Order (X5): `#fxSynthOrder`/`#fxDrumsOrder` hold a chain's order; lane buttons are dragged with `dragToReorder` (Alt+←/→ from the keyboard) and `showOrder` places the lane buttons and the band's boxes. Layout C (2026-12-17): no On button in the effect boxes (the lane buttons are the switches), lanes 40 px, Drums in `--fx-drums` (slate blue), a switched-off effect's body at 40 % opacity and still usable.
- Hatched body while a section's On is off or while bypassed. The Limiter is live since E6 (`#fxLimiterEnabled`, `#fxLimiterInput`, `#fxLimiterCeiling`, `#fxLimiterRelease`). Post meters and the compressor/limiter Reduction readouts are live since E7: `fx-meter-worklet.js` (one stereo input per `bus.meterTaps` point, peaks posted ~29×/s by transfer) → `create-residfp-audio.js` adds `bus.reduction()` (DynamicsCompressor `.reduction`) → `onStatus({type:'fx-levels'})` → `fx-levels.js` `publishFxLevels` → page `onFxLevels`.
- Preset loads write the native controls without events: the page refreshes every skin on `onPresetState` and on panel change/click (+ next frame).
- EQ ADV pop-up (EQ plan E6, Gain since 2026-12-25): one body per chain, `.ss-eq-adv`, moved between a hidden holder in the section and the pop-up, because the app reads the Hz and Q ranges by id. Gain is different: its ranges live on the panel, so the pop-up's Gain faders are twins without an id (`mountTwinFader`). Twin `input`/`change` → `setControlValue` on the real range plus the same event; the real range's events and `refresh()` → the twin. The large curve's dots are drag handles (`mountEqDots`): they write the real Hz and Gain ranges with the same `input` and `change` events.
- EQ Listen (EQ plan E9): `fx-eq-view.js` `createEqListen` is the page's one Listen state (`held`: button, chain, band). The band names are `button.ss-eq__band` with `aria-pressed`: in the section they replace the gain faders' names (`mountFader()`'s `label`), in the ADV pop-up the group names. Hold → `eqEngine().setListen(chain, band)` → the engine's `setEqListen` → `bus.setEqListen(band)` → `eq.listen(band)`. No native control is written. It ends on pointer lift or cancel, Space up, blur, hidden document, window blur, leaving FX, and (the pop-up's buttons) the pop-up closing. `sid-recorder.js` `start()` ends it in the engine.
- EQ spectrum (EQ plan E8): `fx-eq-spectrum.js` `createEqSpectrum` is the page's one animation loop for the EQ curves. Engine start → `sid-studio.js` `setEqEngine` (`fx-eq-engine.js`) → the loop opens `createEqProbe()` (two analysers on the buses' `toOutput`) → `bandLevels` (`fx-eq-fit.js`) → every curve's `paint()` (`fx-eq-view.js`). It runs only while `#workspace[data-tab=fx]`, the document is visible, the engine runs and Pause visuals is off; when it stops it closes the probe. The curves read `spectrum.levels(chainKey)`. A second reader of the same analysers would smooth them twice (each `getFloatFrequencyData` call is one smoothing step), so Fit (E10) opens a probe of its own.

## U7 drum pads (`src/ui2/drum-pads.js`, `pages.css`)

- Keys / Pads switch centred in the drawer bar (`project6581.ui2-pads` in localStorage). Pads mode adds `.is-pads` to `#keyboardPanel`: `#keyboard` is hidden by CSS (never its `hidden` attribute, which drives the monitor view), play target and octave keep their space with `visibility:hidden`. The monitor view (`.is-collapsed`) wins over Pads.
- A pad dispatches `drum-audition` on `#drumPanel` on `pointerdown` (keyboard activation via `click` with `detail===0`); `sid-studio.js` calls `auditionDrumLane`, so a muted lane still plays. Sub-labels read the lane M/S buttons (`padText`).

## U4 SEQ (`src/ui2/page-seq.js`, `pages.css`)

- Root Arp (`#arpOn`, `#arpPattern`, `#arpRate`, `#arpGameTrigger`, `#arpRoute`) and Game Arp (`#seqRun`, `#seqStop`, `#gameArpOn`, `#arpSync`, `#gameArpStyle`, `#seqLength`, `#gameRate`, `#gameRoute`) as LEDs and readouts; Steps = the existing `#seqGrid` plus `#seqReset`, `#arpClear`, `#seqStatus`. Latch is on the drawer bar. Everything else in `#playPanel` is retired.
- **Cells stay in `#seqGrid`**: `performance-play.js` highlights the playing step by `children[index]`. Each cell's pitch and length ranges get fader skins in place; the gate button gets the LED look. `renderSequenceSteps()` fires `seq-steps-rendered`; the page re-skins.
- v1 writes Pattern/Steps without events (editing a step → Custom), so readouts refresh on any change/click in `#playPanel` and again on the next frame.
- All 16 steps always show (owner): those beyond the Steps length (v1 `hidden`) are dimmed (`.is-inactive`) and `inert`; v1's `display:none!important` is overridden.

## U5 DRUMS (`src/ui2/page-drums.js`, `drums-logic.js`, `pages.css`)

- **Pattern:** transport (`#drumSeqRun`, `#drumSeqStop`, `#drumSync` LED, `#drumRate` readout, `#drumKit` readout (Kit, 160 px; factory kits, an edited kit reads "<name> *"), tempo slot = "Follows master tempo" note or `#drumBpm`/`#drumBpmValue` when Sync is off, `#drumStatus`) and the library buttons (kit ▲ ▼ `#drumKitPrev`/`#drumKitNext` and `#drumKitsOpen` Kits…, then groove ▲ ▼ `#drumGroovePrev`/`#drumGrooveNext` and `#drumGroovesOpen` Grooves…; Grooves… opens the Groove library dialog `#drumGrooveDialog` with Import and Export, drafts plan D5; the ▲ ▼ pairs step through the kits and My grooves). The grid is v1's `#drumGrid` restyled in place: cells keep tap, help gesture and playhead; lane heads keep the M/S buttons; the rail becomes the SID tab (4, 5, one tall SID 6).
- **Lane levels:** the four `.drum-lane-level` ranges are moved out of the lane heads into faders on their bus tint. `drum-panel-ui.js` rebuilds the grid on preset/groove load and fires `drum-grid-rendered` on `#drumGrid`; the page re-adopts. LEDs are display only (`drumLaneAudible`).
- **Silent open hat:** cells carry `data-hit` (grid value; `data-on` hides hits of level-0 lanes). `silentOpenHatSteps()` applies the playback rule (drop inaudible lanes, then `chooseHatLane`); a MutationObserver on `data-hit`/`aria-pressed` refreshes hatch, LEDs and SID M/S.
- **Drum SIDs:** M/S are views of the lane flags (they click the lane M/S buttons; SID 6 = both hats, lit only when both). Pan adopts the SID card's `input[data-prop=pan]`; `renderDrumBusPanels()` fires `drum-sids-rendered` on `#drumPanel` (every bus tab change rebuilds the cards) and the page re-adopts. Meter: `onChipLevels(levels, busLevels)`, chip peak else bus peak, split by pan. LFO mirrors that SID's `#drumLfoOn0–2` (E1: one drum LFO per drum SID, `drum-lfo-rendered`).
- **Edit sound…** (and the SID name) opens the U6 drum sound editor on that SID.

## U12 DRUMS columns (2026-12-12; replaces U5's Drum SIDs strips and U6)

Plan and design: [drums-page-plan.md](drums-page-plan.md), [drums-page-design.md](drums-page-design.md).

- **Lane heads (S2):** each `.drum-lane-level` is a horizontal fader (`mountFader(…,{orientation:'horizontal'})`, `.ss-fader--h`) under the lane name in `.ss-drums-lanename`, then the lane LED, then M and S. Lane rows stay 44 px (touch targets). Adoption skips a lane row that already holds `.ss-drums-lanename`.
- **Columns (S3, `drum-sid-column.js`):** one per `DRUM_SIDS` entry, `data-drum-bus` = bus. Adopted from `#drumBusPanel{bus}` (voice: Sound, Pitch offset, `.drum-bus-waves`, A D S R rows, SID 6 `.drum-hat-edit`) and the `.sid-engine-card` inside it (Model, Boost, filter mode, cutoff, resonance, volume). v1 renders all three bus cards every time (two hidden), so all three columns adopt on each `drum-sids-rendered`. The header is `ss-group__h` (as SYNTH); SID 6's hat buttons become lane tabs (`.ss-tabs`) there. Layout (board D, 2026-12-17): Sound · Pitch (offset + shape, opens the pitch sheet with its offset slider) · Model · LFO (LED + wave chip); Voice and Pulse sliders over one segmented wave row (`.ss-seg`); Filter over its type and Output over Boost (centred pickers, `.ss-readout--c`). Pulse sliders are idle (inert, dimmed) while the lane has no pulse wave. Focus returns to the twin of a tapped wave or hat button after v1 rebuilds the card. Drum SIDs are always on (no On switch; patches that saved one off load with it on). Not on the page: SID M/S (lane M/S cover it), level meters.
- **Chips and panels (S4):** P.Env opens the SYNTH pitch sheet (`pitch-sheet.js`, its own instance on DRUMS: `sids` = SID 4–6 with the drum tints, `vibrato:false`, tab ids `ui2DrumPitchTab0–2`); the page adopts each bus card's `.drum-bus-pitch .pitch-envelope-editor` into it on every `drum-sids-rendered`. Pulse and LFO open `drum-sheet.js` (both a compact pop-up, `.ss-dsheet--pop`, clear scrim: Pulse above its chip, LFO beside its SID's column so that SID's sliders stay in view, right of the column when it fits, else left; `placeDrumSheet` works out the spot and runs again after every adopt): Pulse (the three pulse rows; chip `aria-disabled` unless the wave includes pulse), LFO (clicks `#drumBusTab{bus}` so `drum-lfo-panel-ui.js` shows that bus, then adopts `#drumLfoControls`). One sheet over the page; Esc (document listener while open), × and the scrim close it; focus returns to the chip. The column keeps references to the shape select and pulse range so the chips still read them after they move into the panel.
- **MIDI knobs:** `findKnobSlider` matches `[data-drum-bus=n] input[data-drum-prop=…]` (card or column).
- The drum sound editor (U6, below) was removed in S5; its section is kept for history.

## U6 drum sound editor (removed 2026-12-12, U12; was `src/ui2/drum-editor-modal.js`)

- Modal appended to `<body>`: tabs SID 4/5/6 (each clicks the v1 `#drumBusTab{n}`), Play (SID 6: Play CH, Play OH; dispatch `drum-audition` on `#drumPanel`, `sid-studio.js` calls `auditionDrumLane`), Done. While open every element outside the Panic path is `inert` (`inertSiblings`); the top bar sits above the scrim so Panic works. Esc (document listener) and Done close and return focus.
- Adopts from the active v1 bus card: Edit CH/OH buttons, Sound and Pitch offset selects (readouts), waveform buttons (icons), the ADSR/pulse ranges (faders), and the pitch envelope fieldset (its three selects as readouts; graph and inspector stay v1). From the SID card: model, filter mode (switch), cutoff/resonance/volume (faders), enabled (LED), boost. `drum-slot-voice-ui.js` rebuilds the cards on tab, CH/OH, wave and preset changes → `drum-sids-rendered` → re-adopt (only nodes still in the card are taken; adopted ones were moved out). Focus returns to the twin of a tapped wave or CH/OH button.
- Pan: the DRUMS page fader for that SID, lent while open (`panHost`) and returned on close or tab change. The page is created first, so on `drum-sids-rendered` it re-adopts pans before the editor borrows.
- Drum LFO: `#drumLfoControls` moves into the editor (keeps its id); it shows the active bus's LFO (`getActiveIndex`), On is `#drumLfoOn`+bus; re-skinned on `drum-lfo-rendered`.
- `effectiveLaneTimbre` now returns the lane's stored sound (level 100): it used to include level scaling, so every edit wrote a smaller sustain/decay back.
- `#drumPanel` is not in the preset dirty check (unchanged from v1).

## U2 shell (`src/ui2/shell.js`, `shell-logic.js`, `shell.css`)

- **Frame:** `main.ss-shell` is a 1366 × 1024 (× `--u`) grid: top bar, master meter, page area (`#workspace`, scrolls until its page is rebuilt), drawer (`#keyboardPanel`).
- **Top bar** is a `div role="banner"`, not `<header>` (v1 styles every `main>header`). Adopted: `#preferencesOpen`, `#presetOpen` (PATCH chip, name, orange `*` from `onPresetState()`), `#presetPrev`/`#presetNext` (new in `index.html`, `hidden` in v1, wired in `preset-library-ui.js`), the `.tabbar` tablist and tabs, `#sidStart`, `#sidUnlock`, `#recordToggle`, `#panic`. New: Help (`openHelp('studio')`), Save (`#presetSave`, else `#presetSaveAs`), KEY and BPM readouts with popovers that write `#scaleKey`, `#scaleId`, `#scaleLock` in place and adopt `#masterBpm` as a fader.
- **LFOs:** `#tabLfos` is hidden (clicking it selects SYNTH) and `#lfoPanel` is moved under `#voicePanel`. Consequence: LFO edits now count toward the preset's unsaved `*` (they are inside `#voicePanel`).
- **Master meter:** 64 cells, mono, from `onMasterLevel()` in `master-loudness-meter-ui.js` (the engine reports one mixed peak; stereo needs engine data).
- **Prefs** gains Engine (the `.statusbar` with `#sidLed`, `#sidEngineStatus`), Recording (`#recordFormat`) and About (the footer: build info, Audio timing). `#diagnosticsOpen` moves out of the footer into the ☰ Studio menu (the last menu row, after Full screen and above the version, with a drawn oscilloscope icon; 2026-12-18). `#recordStatus` and `#recordDownload` show as a small toast under the bar while they have content. An engine problem lights Prefs.
- **Drawer bar:** `#generatorLeds` (restyled), FX toggle (since E5 it mirrors Bypass: lit while `#fxInputKeys` or `#fxInputDrums` is on; off remembers which were on, on restores them or both), Play (picker over `#keyboardRoute`, which stays visible on the v1 SYNTH panel), octave (`#octaveDown`, `#octaveLabel`, `#octaveUp`), Slim (`project6581.ui2-slim`), `#keyboardToggle`, keyboard help.
- **Not yet:** Keys/Pads switch (U7) and the monitor view when the keyboard is hidden (U3). They are omitted, not shown disabled.
- **Portrait:** the frame scales to fit; a "Best in landscape" note, dismissible at scale ≥ 0.75 (rounded). Playwright checks stay landscape-only.
- Before adopting a control into a page in U3+, remember `preset-library-ui.js` marks the patch dirty only for events inside `#voicePanel`, `#playPanel` or `#masterBpm`.

## U1 files

| File | What it is |
| --- | --- |
| `src/ui-version.js` | Flag (A1): `uiVersion()`, `applyUiVersion()`, Prefs checkbox `#uiVersion2` |
| `design/ui2/tokens.json`, `design/ui2/bundle.css` | Copies of the frozen design system export. Replace these, never the generated CSS |
| `scripts/sync-ui2-tokens.mjs` | Writes `src/ui2/tokens.css` and `src/ui2/components.css` (scoped, px → `--u`); `--check` for CI-style use. A test fails if they are stale |
| `scripts/design-system-previews.mjs <folder>` | Draws the previews of Top bar, Module, Drum lanes, Drum SIDs, Drum pads, Drawer and Chain EQ for the design system [SID Studio v2](https://claude.ai/artifact/DbRAoFSWtqdedg6W8QVsnL) from the running app. Run it after a change to one of them, and replace the preview there |
| `src/ui2/components-local.css` | Hand-written v2 rules the bundle lacks (native overlay, cap position, band, hatch, meters, popover, gallery) |
| `src/ui2/fader-math.js`, `fader.js` | Fader math (linear, log, db; relative drag; fine ¼) and the skin |
| `src/ui2/switch.js`, `led-toggle.js`, `readout.js` | Switch, LED toggle and indicator, picker field with popover |
| `src/ui2/module.js`, `meter.js` | Module/group/tint/hatch helpers; segmented meters on one shared rAF loop |
| `src/ui2/gallery.js` | `?ui=2&gallery=1`, iPad feel checks only |

**Token names:** v2 tokens sit on `:root`, so a design token whose name v1 already uses would change v1. The generator renames those (`RENAMED_TOKENS`: `--bar-h` → `--ss-bar-h`), and a test fails on any new clash.

## Ground rules

1. **UI PRs change no sound or timing.** Anything that changes sound, presets or the audio graph is a separate engine PR.
2. **Behind a flag until sign-off:** `?ui=2`, a Prefs checkbox, and `localStorage['project6581.ui-version']`. Switching applies on reload. v1 stays the default until owner sign-off.
3. **Keep every element id and existing handler.** Tests, `studio-test-hooks.js` and presets depend on them.
4. Programmatic writes go through `ui-control.js` or a state slice ([ui-reactive-state.md](./ui-reactive-state.md)).
5. Showing or hiding never reflows neighbours ([ui-stable-layout.md](./ui-stable-layout.md), `setLayoutInert()`).
6. Meters and animations run on one shared `requestAnimationFrame` loop and only change opacity or colour. Fader drag handlers read layout once, on `pointerdown`.
7. No WASM rebuild.

## A1. Flag
`src/ui-version.js` → `uiVersion({search, storage})` returns `1 | 2`, checking the `?ui=` query first, then localStorage, then default 1. `studio-bootstrap.js` sets `document.documentElement.dataset.ui='2'` before `startSidStudio()`.

## A2. Adopt, don't duplicate
- `index.html` keeps its markup and ids; about 22 tests read its text.
- Each v2 page module builds the new layout and **moves the existing native controls into it** (`appendChild` of the same node), so ids, listeners and ARIA are kept.
- Components are **skins around native controls**:
  - Fader → `<input type=range>`
  - Switch → `<select>` or radios
  - LED → checkbox
  - Readout/picker → `<select>`
- **Fader:** the native range stays the focus and VoiceOver target, laid invisibly over the slot; the drawn parts are `aria-hidden`.
- **Switch, LED, picker:** the skin is the accessible control (radiogroup, `aria-pressed` button, pop-up button), as the design system specifies. The native select or checkbox stays in the DOM with its id, visually hidden and `aria-hidden`, and every choice is written to it through `ui-control.js` so its `change` listeners run unchanged.
- Unused v1 containers get `hidden`. They are not removed until the final cleanup PR.
- [ui2-control-inventory.md](./ui2-control-inventory.md) lists every control a page must adopt. Regenerate it with `node scripts/ui-inventory.mjs` (needs Playwright, as `scripts/browser-smoke.mjs` does).
- Before moving a control, check the inventory's "DOM-walking handlers" table. Handlers that use `closest()` or `parentElement` may need to find their element by id instead.

## A3. CSS
- New files in `src/ui2/`:
  - `tokens.css`, generated from the design system's `tokens.json` by `scripts/sync-ui2-tokens.mjs`
  - `components.css`, `ss-` classes
  - `pages.css`
- Rules carry no scope prefix. The classic base rules (`src/v1-base.css`) sit in the cascade layer `v1`, so every v2 rule beats them whatever its specificity; keep v2 rules unlayered.
- The classic rules v2 still relies on are in `src/v1-base.css` (cleanup C5 trimmed `studio-core.css` and `seq-ui.css` into it). Don't add to it; new styles go in `src/ui2/`.

## A4. Sizing
- Lengths are written as `calc(N * var(--u))`, where `--u = min(100vw/1366, 100dvh/1024)`, clamped to 0.5–1.4.
- Do not use `transform: scale` (Safari touch precision).
- Fader pitch is 44 px. The track is 120 px by default and lengthens to fill its section; a section never grows to fit a fader. Where the section sets the height (FX), give a fader at least 96 px of track; spend spare height on the track, not on rows above it.
- A list (readout) field is 30 px tall on every page, with its label beside it when it shares a row with other controls. A switch in the same row is the same height.
- Value text follows SYNTH: mono, muted ink, under the control; a space before Hz ("0.40 Hz"), none before ms, s, k or % ("120ms", "14k"), and no dB unit under a fader. A value that is not a control (FX Reduction) is written the same way, without a field around it.
- A control or section that is not in use stays in place at 40 % opacity (`is-disabled`). Don't hide it and don't reflow. Add `inert` only when using it would do nothing.

## A5. Pages
- SYNTH = `tabVoice`, SEQ = `tabPlay`, DRUMS = `tabDrum`, FX = `tabFx`. These are moved into the top-bar page selector.
- `tabLfos` is hidden in v2, because LFOs live on SYNTH. `activateEditorTab('lfos')` maps to `voice`.

## A6. Portrait (owner, 2026-12-02)
- The whole landscape layout scales to fit the width, pinned to the top.
- The note "Best in landscape — turn your iPad" can be dismissed at scale ≥ 0.75. Below that it stays until the iPad is turned.

## A7. Overlays
- The drum sound editor is a modal `<dialog>`. Panic stays reachable.
- The pitch envelope is a non-modal sheet over SYNTH.
- **Pop-ups look like the SYNTH LFO picker (`.ss-picker`), on every page** (owner, 2026-12-17, asked several times): a small box that opens from a control and floats over the page has a black `--bar` body, `--bar-ink` uppercase title, a plain × (no orange module header), radius 10, and the picker's arrow pointing at the control that opened it. Not the beige panel, not an orange head. Buttons inside are dark (`--control`, white text) and the chosen one is orange (`--accent`). The look is in the design system: `design/ui2/bundle.css` "v7: pop-ups" (generated into `components.css`) for `.ss-popover` and `.ss-picker`. Covered: every list menu (readouts), the Studio menu, KEY and BPM, the SYNTH LFO target picker and chord settings, DRUMS Pulse and LFO (`.ss-dsheet--pop`). A new pop-up uses one of these classes; don't give it its own colours.
- **Controls inside a pop-up sit on their track's colour**: when the controls belong to a SID, column or lane, the area holding them uses the same tint as that column on the page (`tintBackground` in `module.js`: the colour at 18 %, mixed over `--panel` because the pop-up is black). DRUMS: `--dsheet-tint`.
- Full sheets that cover most of the page (the pitch envelope designer) are not pop-ups; they keep the panel look.
- **Notices** (a short message the studio raises by itself, with a button or two) are one black box at the bottom centre: `--bar` body, `--bar-ink` text, buttons `--control` with white text. Classes `.ss-shell-portrait` (the portrait note) and `.ss-shell-note` (anything else, such as the threaded render suggestion) in `shell.css`. A notice never changes a setting by itself: a button does.

## A8. Meters
- One `ui2/meter.js`: segmented, red (quiet) → blue (loud), unlit cells at 20 % opacity.
- Data comes from the existing meter modules.

## Owner decisions (2026-12-02)
- Fader double-tap resets to the default. Controls with no default ignore it.
- Before the engine supports them, the FX Limiter, post-effect meters and Reduction readouts are shown **disabled** with a "Coming soon" hint. This is a deliberate exception to the no-dead-controls rule.
- The split FX bus was dropped in E5: one chain with `fx.input {keys,drums}` (`#fxInputKeys`, `#fxInputDrums`). Old split patches load as the shared chain.
- UI PRs behind the flag use a **minor** (feat) version bump. U0 is docs and tooling, so it is a patch.

## Verification
Each UI PR runs `npm test` and `npm run lint`, and updates [docs/ipad-ui2-qa.md](../docs/ipad-ui2-qa.md). Keep automated results separate from iPad listening results in the PR description.

## Help and accessibility (U9)
- Every module `?` maps to its own `ui-help-content.js` key; `test/ui2-help.test.js` checks coverage. The help popup is restyled in `shell.css` under `:root[data-ui="2"]`; Go to controls is hidden in v2.
- `scripts/ui2-a11y-audit.mjs` (Playwright, serve on :8765) fails on unnamed focusable controls, duplicate ids or page errors, and lists landmarks and upward tab jumps. Known, intended jumps: SYNTH goes one SID column at a time, SEQ Steps one step at a time.
- `test/ui2-contrast.test.js` checks WCAG contrast of the v2 tokens (light and dark). `--block-ink` is overridden to white in `components-local.css` (design #fff6ec was 4.47:1 on the header bar).

## Status footer

A 28 px bar under the keyboard drawer (`src/ui2/status-footer.js`, grid row 5 of `main.ss-shell`; the drawer is 272 px, Slim 192 px, so the page area keeps its size). To tell the user something, call `announceStatus(text, {ms})` from `src/status-messages.js`: it posts an event, the footer shows the latest message for 6 s (`ms: 0` keeps it). Patch messages (`presetMessage`) already do. Status the app keeps current itself (recording, download link, full screen) lives on the right of the footer; there is no floating toast any more.
