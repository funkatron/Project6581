# UI cleanup: retired v1 containers out, `:root[data-ui="2"]` scope dropped

Status: C1–C6 done (2026-12-15). ROADMAP item "Optional: move the controls still held in retired classic containers into the v2 modules, then drop the `:root[data-ui="2"]` scope."

Goal: no visible or audible change. The app looks and plays exactly as before; the markup and CSS get smaller and simpler, so later UI work doesn't have to step around v1 leftovers.

## What is left today (measured in the running app)

The v2 pages show their own controls (faders, readouts, LEDs) and write to the original native inputs, which keep their ids because `sid-studio.js` and the presets read them. Some of those native inputs still sit inside v1 containers that v2 hides with `.ss-retired`:

| Page | Retired container | Native controls still inside |
| --- | --- | --- |
| SYNTH / drawer | `.voice-allocation` | `voiceCount`, `unisonCount`, `detuneValue`, `velocityAmount` |
| SYNTH / drawer | `.play-target` | `keyboardRoute` |
| Top bar KEY | `.scale-controls` | `scaleKey`, `scaleId`, `scaleLock` |
| SEQ | `.note-routing`, `.arp-global`, `#arpGeneratorsGrid` | `arpRoute`, `gameRoute`, `arpLatch`, `arpPattern`, `arpGameTrigger`, `arpRate`, `arpBpm`, `bpmValue`, `seqLength`, `gameRate`, `gameArpStyle` |
| DRUMS | `.drum-pattern-card`, `.drum-edit-row`, `.drum-lane-mixer` | `drumRate`, `drumKit`, `drumBusTab0–2`, `drumLfoOn0–2` |
| FX | `.fx-input`, `.fx-enable`, `#fx…Controls` (5 effects) | `fxInputKeys`, `fxInputDrums`, `fxLimiterEnabled`, the effects' mode/sync selects and ~20 value `<output>`s |

Plus about 20 retired wrappers with no controls left (help triggers, headings, the v1 meter, pitch-sheet rows, SEQ step value spans).

CSS: `src/studio-core.css` (320 lines) and `src/seq-ui.css` (177) are v1 stylesheets still loaded. Every v2 rule (about 790) is prefixed `:root[data-ui="2"]` so it beats them. While both v1 files load, the prefix can't go: v1 rules would win (as `#presetOpen{max-width:175px}` did in #395).

## Slices (one PR each, patch versions)

Each slice is checked the same way:
- `scripts/ui2-css/shots.mjs` before and after, then `diff.mjs` must report identical (every page, drum editor tabs, Prefs, help, presets, pads, hidden keyboard, a picker, portrait, the Studio menu).
- `npm test`, `npm run lint`, and the smokes (drafts, drum kits, preset drums, startup guard, Launchkey mock).
- Presets and drafts load and save the same values (the native ids don't change).

1. **C1 SYNTH, drawer and KEY.** Done: the v1 Voice allocation, Play target and Key & scale blocks are gone; their native controls (same ids) sit in one hidden `#synthNatives` holder, and the v2 readouts, fader, switch and KEY popover drive them as before. The hidden v1 detune row's modulation display (never visible in v2) went with it. Pattern for C2–C4: one hidden `.ss-natives` holder per page, controls only, no labels or headings.
2. **C2 SEQ.** Done: the v1 Arp targets, Latch, Root Arp and Game Arp panels are gone; their controls (same ids) sit in one hidden `#seqNatives` holder and the SEQ page adopts them as before. Help for Root Arp and Game Arp now points at their On switches. The step value spans are still made by the step renderer and hidden per cell; they go with C5.
3. **C3 DRUMS.** Done: the v1 heading, transport, pattern card and edit row are gone; the transport controls and the mount points the renderers fill (grid, bus meters, bus tabs, bus voices, drum LFO) sit in one hidden `#drumNatives` holder. The v1 "set the local BPM aside while Sync is on" calls went too (the DRUMS page hides that slider itself), with the empty Arp BPM equivalent. Pieces the renderers build and the page hides one by one (lane mixers, pan rows, pitch-sheet labels) go with C5.
4. **C4 FX.** Done: the v1 heading, enable labels and parameter rows are gone; the inputs, selects and the value outputs the studio writes sit in one hidden `#fxNatives` holder. The v1 calls that made the hidden effect rows inert went too (the FX page hatches sections and handles Sync itself).
5. **C5 v1 CSS.** Done: `studio-core.css` and `seq-ui.css` are deleted. The rules v2 still relies on live in one file, `src/v1-base.css` (about 32 KB, down from 43 KB), in their original text and order, loaded first. `scripts/ui2-css/needed.mjs` found them by comparing computed styles with the v1 sheets on and off. Kept on purpose, because the analysis runs in Chromium and only sees the states it walks: every rule for things that show briefly (recording, export links, custom pitch editor, startup warnings); `min-width`/`min-height`; vendor-prefixed and Safari- or Firefox-only declarations; and any declaration v2 doesn't set itself on the same element (it might only match Chromium's default). Checked identical against the old sheets at nine window sizes, with dialogs, help, hidden keyboard, diagnostics and the brief states forced on. It was not moved into `src/ui2/` because those files must stay scoped and free of media queries until C6.
6. **C6 Drop the scope.** Remove the `:root[data-ui="2"]` prefix from every v2 rule and `data-ui="2"` from `index.html`; tests that match selectors are updated to the new form. Screenshots must still be identical. Done: the classic base rules moved into `@layer v1` (so any v2 rule beats them without the prefix); three values the classic id rules used to win are now set in `shell.css` (`#presetOpen`, `#recordToggle`, `#recordDownload`); `ui-help-dialog.js` no longer reads `data-ui`. `@layer` needs Safari 15.4 or later.

Out of scope: rewriting `sid-engines` (it still renders the v1 engine cards into a hidden `#sidEngines` and v2 adopts their controls). That is engine-facing code and can be its own item.

## Risks

- A selector-matching test, or code that finds a control by its v1 parent (`closest('.voice-allocation')`), breaks silently. Each slice greps for every class it deletes.
- C6 lowers every v2 rule's specificity by two. `src/v1-base.css` still holds about 390 unscoped rules, some with ids, so C6 must check each v2 rule against them (the screenshot and window-size comparisons from C5 apply). It can't be checked in Safari here: needs an iPad pass.
- States the screenshot walk doesn't reach (held keys, focus rings, recording, map mode) are checked by hand on iPad at the end.
