# DRUMS page: drum SID sections laid out like the synth: implementation plan

Written 2026-12-12 · design: [drums-page-design.md](drums-page-design.md) (answers recorded there) · starts from `main` v0.105.1

## 1. Goal and scope

**Goal:** build the signed design. Every main drum control is on the DRUMS page; pulse, pitch envelope and LFO open in panels from chips; the drum sound editor is gone.

**Out of scope:** sound changes, the drum kit data model, presets and groove format, the v1 drum modules' logic (`drum-slot-voice-ui.js`, `sid-engine-panels-ui.js`, `drum-lfo-panel-ui.js` keep building their controls; the page adopts them).

**No saved keys change.** The SID 6 hat choice stays in memory (`hatEditLane` in `drum-slot-voice-ui.js`), as today.

## 2. What the code does today (read 2026-12-12)

| Piece | File | Fact the plan relies on |
|---|---|---|
| Bus cards (voice) | `src/drum-slot-voice-ui.js` `mountDrumSlotVoicePanels` | `render()` builds **all three** cards every time (`#drumBusPanel0–2`, two `hidden`); rebuilds on tab, CH/OH, wave, sound and preset changes. Returns `{render, selectBus, getActiveBusIndex, getHatEditLane, setHatEditLane}`. Pulse ranges exist only while the lane's wave includes pulse (`drumBusShowsPulse`). |
| Chip cards (filter, output) | `src/sid-engine-panels-ui.js` `renderDrumBusPanels` | Renders a `.sid-engine-card` into each bus card's `.drum-bus-sid-engine` host, **all three**, then fires `drum-sids-rendered` on `#drumPanel`. |
| Drum LFO | `src/drum-lfo-panel-ui.js` `mountDrumLfoPanel` | One fieldset in `#drumLfoControls` for the **active** bus (`getActiveIndex`); fires `drum-lfo-rendered`. |
| Page | `src/ui2/page-drums.js` `mountDrumsPage` | Pattern, Lane levels module, Drum SIDs module (M/S, Pan, LFO LED, meter, Edit sound…). |
| Editor | `src/ui2/drum-editor-modal.js` `createDrumEditor` | Adopts voice + chip controls of the active bus; lends the page's pan. |
| Pitch sheet | `src/ui2/pitch-sheet.js` `createPitchSheet` | Non-modal sheet over a scrim (Esc, Close, scrim) for the SYNTH pitch envelopes; adopts `fieldset.pitch-envelope-editor`. |
| Fader | `src/ui2/fader.js` `mountFader` | **Vertical only.** |
| MIDI knobs | `src/midi-knob-control.js:80` | Finds a drum fader by `.drum-bus-card[data-drum-bus="n"] input[data-drum-prop=…]`. **Breaks once the input leaves the card.** |

## 3. Slices (one PR each, in order; the app works after each)

### S1. Horizontal fader (`feat:`, small)

- `src/ui2/fader.js`: option `orientation='vertical'|'horizontal'`. Horizontal: root class `ss-fader--h`; drag uses `clientX` delta and the slot's **width** (today `clientY` and height); arrow keys unchanged (native range); double-tap default unchanged. Cap position from the same value→fraction math (`fader-math.js`), written to `left` instead of `bottom`.
- `src/ui2/components.css`: `.ss-fader--h` (track 118 × 16 at `--u`, cap 12 × 14, value text right of the track).
- Tests (`test/ui2-components.test.js`): horizontal drag of +50 % of the width moves a 0–100 range from 0 to 50 (fake pointer events, fake `getBoundingClientRect`); vertical behaviour unchanged (existing tests pass); class `ss-fader--h` present.
- **Done when:** `node --test test/ui2-components.test.js` passes; gallery (`?gallery=1`) shows one horizontal fader.

### S2. Pattern: lane levels in the lane heads (`feat:`)

- `src/ui2/page-drums.js`: delete the Lane levels module (`levels`, `levelSlots`, the `ss-drums-levelgroup` loop). In `adoptLevels()` (the code that today mounts `.drum-lane-level` into `levelSlots`), mount each lane's `.drum-lane-level` with `mountFader(input,{orientation:'horizontal',color:LANE_TINT[lane],…})` into the lane head, under the lane name; move the lane LED (`createLedIndicator`, same label) beside it, before M.
- Keep re-adopting on `drum-grid-rendered` (grid rebuilt on preset/groove load).
- `src/ui2/pages.css`: lane head grid `name+fader | LED | M | S`, width 262 px at `--u`; lane rows 40 px (were 48). No reflow when a level changes (fixed widths).
- Tests (`test/ui2-drums.test.js`): after mount, `#drumPanel .ss-drums-levels` count 0; each of 4 lane heads holds one `.ss-fader--h` whose native input is that lane's `.drum-lane-level`; LED count 4; after dispatching `drum-grid-rendered` with a rebuilt grid, still one fader per lane head (no duplicates).
- **Done when:** tests pass; screenshot at 1366 × 1024 matches the mockup's Pattern.

### S3. Drum SID columns (`feat:`, the main slice)

**New module `src/ui2/drum-sid-column.js`** (pure DOM, one column per `DRUM_SIDS` entry):

`createDrumSidColumn({doc,win,spec,onHelp,onChip})` → `{element, adopt({voiceCard, chipCard}), setHat(lane), refresh()}`

- **Header:** name, `ON` LED (adopts chip card `input[data-prop=enabled]` with `mountLedToggle`, events `input`+`change`), SID 6 only: pill `role=radiogroup` "Closed hat | Open hat" (`button[role=radio]`, `aria-checked`), then the existing M/S buttons (moved here from the old body).
- **Readouts row:** Sound `select[aria-label$="sequence sound"]`, Pitch `…pitch offset semitones` (from the voice card), Model `select[data-prop=model]`, Boost `select[data-prop=outputBoostDb]` (chip card), each with `mountReadout`. Labels: SID 6 "Sound · CH|OH" follows the pill; "Pitch · CH + OH".
- **Voice group:** wave buttons `.drum-wave-btn` (icon skins as in the editor today: reuse its `WAVE_ICONS` by moving them to `drums-logic.js`), A D S R ranges (`input[data-drum-prop]` by `DRUM_VOICE_ADSR_FIELDS` keys) as faders (`DRUM_VOICE_FADERS` specs, move from the editor to `drums-logic.js`).
- **Filter group:** `select[data-filter=mode]` (`mountSwitch` LP/BP/HP), `input[data-filter=cutoff]` (`curve:'log'`), `input[data-filter=resonance]`.
- **Output group:** `input[data-filter=volume]` (VOL), the page's existing pan fader and meter (moved in).
- **Chips row:** P.Env (text: `pitchReadoutText` of the lane's envelope), Pulse (dimmed and `aria-disabled` unless `drumBusShowsPulse(wave)`; text: pulse %), LFO (LED mirrors `#drumLfoOn{bus}`; text: target · rate). Each calls `onChip(kind, spec.bus, button)`.
- **`data-drum-bus=n` on the column** (MIDI knobs, below).

**Adoption (`page-drums.js`):** on mount and on every `drum-sids-rendered`: for bus 0–2, `voiceCard=$('drumBusPanel'+bus)`, `chipCard=voiceCard.querySelector('.drum-bus-sid-engine .sid-engine-card')`, `columns[bus].adopt({voiceCard, chipCard})`. `adopt` takes only nodes still inside the cards (adopted ones were moved out), as the editor does today.

**SID 6 pill:** click → `slotVoices.setHatEditLane(lane)` (exposed to the page through `studio-bootstrap.js`, which already passes the v1 mounts to `mountDrumsPage`; if not, add `drumSlotVoices` to the options object). That rebuilds the cards → `drum-sids-rendered` → re-adopt with the other hat's lane. Focus returns to the pressed pill half.

**MIDI knobs (`src/midi-knob-control.js:80`):** change the query to `'[data-drum-bus="'+(chip-3)+'"] input[data-drum-prop="'+param+'"]'` so it matches the v1 card or the page column. Test (`test/midi-knob-control.test.js` or the existing knob test): a range inside `.ss-drums-sid[data-drum-bus="1"]` is found for chip 4.

**Remove** the old column body (Pan box moves into Output; the LFO LED button becomes the LFO chip's LED; Edit sound… goes).

**CSS (`pages.css`):** `.ss-drums-sid` grid: header 33, readouts 50, faders 118 track, chips 32; three columns 442 at `--u`; dashed rules between groups; `.ss-pill` segmented (radius 11). No element changes size when the hat, wave or pulse state changes (pulse chip dims in place).

**Tests (`test/ui2-drums.test.js`, fake DOM as today):**
1. Three columns, each with `data-drum-bus` 0–2; each holds exactly: 4 readouts, 4 wave buttons, 4 ADSR faders, 1 mode switch, 3 filter/volume faders, 1 pan fader, 1 meter, 3 chips, 1 ON LED, M and S.
2. The adopted inputs are the v1 nodes (same element as `$('drumBusPanel1').…` before mount).
3. `drum-sids-rendered` with rebuilt cards → still one of each per column (no duplicates).
4. SID 6 pill: clicking Open hat calls `setHatEditLane('oh')`; `aria-checked` follows; Sound label reads "· OH".
5. Pulse chip `aria-disabled="true"` for a triangle lane, not for a pulse lane.
6. Wave and pulse changes do not change any column's width (stable layout: compare `getBoundingClientRect` widths in the browser smoke, below).

**Browser smoke (`scripts/browser-smoke.mjs`, DRUMS section):** open DRUMS; 3 `.ss-drums-sid`; turn SID 5 cutoff by keyboard (`ArrowUp` ×5) and check the v1 engine filter value changed (`window.__project6581Test` getter for drum bus filter, or read the native input); press the SID 6 pill and check the Sound readout shows the open hat's sound; no `pageerror`.

**Done when:** `npm test`, `npm run lint`, browser smoke pass; screenshot matches the mockup.

### S4. Chip panels (`feat:`)

**New `src/ui2/drum-sheet.js`:** `createDrumSheet({doc,host,onHelp})` → `{open(kind,bus,from), close(), element}`; built on the `pitch-sheet.js` pattern (non-modal, scrim, Esc, Close, focus returns to `from`). One sheet, three bodies:

- **P.Env:** adopts the bus card's `.drum-bus-pitch fieldset.pitch-envelope-editor` (as the editor does), its three selects skinned as readouts. Title "Pitch envelope · SID n" (+ "· CH|OH").
- **Pulse:** adopts the three `DRUM_VOICE_PULSE_FIELDS` ranges as faders. Not openable while the chip is disabled.
- **LFO:** calls `slotVoices.selectBus(bus)` (re-renders the drum LFO panel for that bus), then adopts `#drumLfoControls` (keeps its id) and skins it as the editor does today (move that code from `drum-editor-modal.js` into this file).
- Re-adopt on `drum-sids-rendered` / `drum-lfo-rendered` while open; on close, the adopted nodes stay in the sheet (hidden), as the editor leaves them today; the next `render()` rebuilds them in the cards anyway.

**Tests (`test/ui2-drum-sheet.test.js`, new):** open each kind → the right nodes inside; Esc and Close close and return focus; LFO open on bus 2 calls `selectBus(2)`; Pulse open is refused when disabled; reopening after `drum-sids-rendered` holds the new nodes once.

**Done when:** tests pass; P.Env drag, pulse faders and LFO controls change the sound in the app (manual check in headless Chrome: the engine's lane voice values change).

### S5. Retire the drum sound editor (`refactor:`, patch)

- Delete `src/ui2/drum-editor-modal.js` and its import and `editor=createDrumEditor(…)` in `page-drums.js`; delete `.ss-dedit*` rules in `pages.css` (and `.ss-dedit-open .ss-shell-bar`).
- Tests: delete `test/ui2-drum-editor.test.js`; update `test/ui2-drums.test.js:119` (assert no `createDrumEditor`); `test/ui2-help.test.js:17,29` read the help keys from `drum-sid-column.js` / `drum-sheet.js` instead.
- Scripts: `scripts/ui2-a11y-audit.mjs:64` audits `.ss-drums-sid` and the open sheet instead of `.ss-dedit`; `scripts/ui2-css/states.mjs:7` presses the SID 6 pill instead of the editor's OH button.
- Help text (`src/ui-help-content.js` `drum-bus-*`, `drum-lfo`): "Edit CH / OH" → "the Closed hat | Open hat switch"; drop "Play auditions" (Pads do).
- **Done when:** `grep -rn "drum-editor-modal\|ss-dedit\|createDrumEditor" src test scripts` prints nothing; all tests and the a11y audit pass.

### S6. Docs (`docs:`)

- `agents/ui2-architecture.md`: new "U12 DRUMS columns" section replacing U5's Drum SIDs bullet and U6.
- `agents/ui2-control-inventory.md`: drum rows point at the columns and sheet.
- `docs/ipad-ui2-qa.md`: DRUMS checks (below).
- `ROADMAP.md`: tick the three items in "drum SID sections laid out like the synth".

## 4. Hands-on (iPad Safari and Raiden, about 5 minutes, after S5)

1. DRUMS at full screen: nothing scrolls; the three columns line up.
2. Each fader moves its sound while the groove plays (kick decay, snare cutoff, hat release).
3. SID 6 pill: switching hats changes Sound, waves and ADSR, not the filter; nothing moves on screen.
4. Pulse chip: dim on a noise hat; pick a pulse sound and it lights and opens.
5. P.Env and LFO panels open and close (Esc on Raiden, tap outside on iPad).
6. Launchkey on Raiden: knobs on the DRUMS page still move the focused SID's faders.

## 5. Risks

| Risk | What I check first |
|---|---|
| v1 rebuilds all cards on every wave/sound change, so adopting three columns triples the work per change | Time one `render()` + re-adopt in the browser; budget 8 ms on Raiden |
| A control adopted out of its card stops updating when v1 writes it without events (preset load) | Same refresh rule as the editor: refresh skins on `drum-sids-rendered`, preset state and next frame |
| MIDI knobs or the Launchkey display find controls by card | The S3 query change; Launchkey mock smoke (`npm run test:launchkey-mock`) |
| Dark theme and contrast | `test/ui2-contrast.test.js` and the a11y audit on the new elements |

## 6. As built (2026-12-12, #351–#355)

- **S2:** lane rows stay 44 px, not 40, to keep M and S at 44 × 44.
- **S3:** the SID 6 pill adopts the v1 Edit CH/OH buttons instead of calling `setHatEditLane` (same behaviour, no new wiring). Edward's changes during the build: headers in the SYNTH `ss-group__h` style and height; no On, M, S or level meter in the columns. Page DOM checks are source tests plus the browser smoke (the test fake DOM has no selectors).
- **S4:** Esc closes the panel from anywhere while it is open (a v1 rebuild can drop focus to the page body). P.Env opens the SYNTH pitch sheet rather than a drum panel (Edward, 2026-12-12): `createPitchSheet` takes `sids`, `vibrato` and `idPrefix`; SYNTH keeps its defaults.
- **S5:** also removed the editor-only helpers in `drums-logic.js`.
- **Not run:** `scripts/ui-inventory.mjs` (the control inventory is from 2026-12-04), `scripts/ui2-a11y-audit.mjs`, `scripts/ui2-css/states.mjs`, `npm run test:launchkey-mock`: they need the Playwright package installed in the repo.
