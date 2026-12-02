# UI v2 (redesign) architecture

Rules for building the redesigned interface ("v2"). The designs are frozen landscape artboards (1366 × 1024) plus a design system with tokens and `ss-*` components. These are owned by the project owner, and links are in the PR descriptions. This file is the in-repo summary that agents need. The full plan with PR slices U0–U11 (interface) and E1–E7 (engine and format) is kept with the designs.

**Status:** U0 (this groundwork) only. Nothing below exists in `src/` yet. U1 and later need the owner's go-ahead.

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
- The native control stays the focus target. The skin is `aria-hidden`.
- Unused v1 containers get `hidden`. They are not removed until the final cleanup PR.
- [ui2-control-inventory.md](./ui2-control-inventory.md) lists every control a page must adopt. Regenerate it with `node scripts/ui-inventory.mjs` (needs Playwright, as `scripts/browser-smoke.mjs` does).
- Before moving a control, check the inventory's "DOM-walking handlers" table. Handlers that use `closest()` or `parentElement` may need to find their element by id instead.

## A3. CSS
- New files in `src/ui2/`:
  - `tokens.css`, generated from the design system's `tokens.json` by `scripts/sync-ui2-tokens.mjs`
  - `components.css`, `ss-` classes
  - `pages.css`
- Every rule is scoped under `:root[data-ui="2"]`.
- `studio-core.css` and `seq-ui.css` stay untouched until v1 is removed.

## A4. Sizing
- Lengths are written as `calc(N * var(--u))`, where `--u = min(100vw/1366, 100dvh/1024)`, clamped to 0.5–1.4.
- Do not use `transform: scale` (Safari touch precision).
- Fader pitch is 44 px. The track is 120 px by default and lengthens to fill its section; a section never grows to fit a fader.

## A5. Pages
- SYNTH = `tabVoice`, SEQ = `tabPlay`, DRUMS = `tabDrum`, FX = `tabFx`. These are moved into the top-bar page selector.
- `tabLfos` is hidden in v2, because LFOs live on SYNTH. `activateEditorTab('lfos')` maps to `voice`.

## A6. Portrait (owner, 2026-12-02)
- The whole landscape layout scales to fit the width, pinned to the top.
- The note "Best in landscape — turn your iPad" can be dismissed at scale ≥ 0.75. Below that it stays until the iPad is turned.

## A7. Overlays
- The drum sound editor is a modal `<dialog>`. Panic stays reachable.
- The pitch envelope is a non-modal sheet over SYNTH.

## A8. Meters
- One `ui2/meter.js`: segmented, red (quiet) → blue (loud), unlit cells at 20 % opacity.
- Data comes from the existing meter modules.

## Owner decisions (2026-12-02)
- Fader double-tap resets to the default. Controls with no default ignore it.
- Before the engine supports them, the FX Limiter, post-effect meters and Reduction readouts are shown **disabled** with a "Coming soon" hint. This is a deliberate exception to the no-dead-controls rule.
- The split FX bus is dropped in an engine PR. Old split patches load as one shared chain.
- UI PRs behind the flag use a **minor** (feat) version bump. U0 is docs and tooling, so it is a patch.

## Verification
Each UI PR runs `npm test` and `npm run lint`, and updates [docs/ipad-ui2-qa.md](../docs/ipad-ui2-qa.md). Keep automated results separate from iPad listening results in the PR description.
