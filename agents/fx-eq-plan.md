# Chain EQ: a three-band EQ in the Synth and Drums chains

Status: **planned.** Edward, 2026-12-20. Nothing here is built.

Related plans: [fx-chains-plan.md](fx-chains-plan.md) (the chains this EQ lives in) and [fx-sid-inserts-plan.md](fx-sid-inserts-plan.md) (the per-SID inserts, whose fixed EQ is not changed here).

## 1. Goal

Edward, 2026-12-20: an EQ effect with three bands, all adjustable, the mid band sweepable. It must not add a slot to the effects chain, it must use little CPU, and it must be good at finding the settings that fit the drums into the synth and the synth around the drums.

## 2. Decisions (Edward, 2026-12-20)

- **Where: one EQ per group chain (Synth and Drums), placed before the compressor and limiter.** It is a fixed stage, not one of the five reorderable effects, so the chain still has five slots.
- **Bands: Freq on all three, Q on the mid.** Low shelf (Gain, Freq), mid bell (Gain, Freq, Q), high shelf (Gain, Freq). That makes 7 faders.
- **Fit aids: all of them.** A curve display, a spectrum overlay of this chain over the other chain, band listen, and **Fit**, which analyses what comes through the other chain and suggests settings.
- **Deliverables: feature slices and an art board** (slice Q0).

### Why before the compressor and limiter, not at the front

Edward asked for this placement unless there was a reason the front is better. For fitting two groups together, the later placement is the better one:

- **It also shapes what the other effects add.** Distortion adds harmonics, and the phaser and delay add tails. After them, the EQ shapes the sound as you actually hear it. At the front, a cut at 300 Hz still gets refilled by distortion harmonics.
- **The compressor reacts to the fitted sound.** If a kick's low end is cut before the compressor, the compressor stops pumping on energy you have already removed.
- **What the front would be good for** is shaping what goes into the distortion, which is tone design rather than mix fitting. Drive tone is already covered by the distortion's Tone and Presence, and by the per-SID inserts later.

**The rule when the order is changed:** the EQ sits right before whichever of the compressor and limiter comes first in the chain's order. In the default order (distortion, phaser, delay, compressor, limiter) it sits after the delay and the DC blocker. If the order puts the compressor first, the EQ is first. This keeps "the EQ feeds the dynamics" true for every order.

## 3. Out of scope

- An EQ on the master stage, or more than three bands.
- Changing the per-SID insert plan's fixed-frequency EQ. Reusing this module there is a possible follow-up (section 9).
- Automatic, continuous ducking or dynamic EQ. Fit suggests settings once, and you accept them or not.
- A schema version bump. `eq` is optional in a chain; a chain without it gets the default (off).

## 4. Assumptions

1. **CPU:** three `BiquadFilterNode`s per chain. That costs less than the delay (about 1% in the Effects cost table), with **0 ms of latency**. The analysers for the overlay run only while the FX page is visible.
2. **Changing a parameter is smooth.** Gain, frequency and Q changes use `setTargetAtTime` with a time constant of 0.015 s, so sweeping makes no zipper noise. This is the same treatment the other effects get. Check `apply` in `master-fx-bus.js` for the constant they use, and reuse it.
3. **Fit only needs short-term averages,** not real-time tracking. About 4 seconds of both groups playing is enough.

## 5. Design

### 5.1 Data (`src/fx-eq.js`, new)

```js
export const EQ_GAIN_MIN_DB=-15, EQ_GAIN_MAX_DB=12;   // deeper cut than boost: fitting is mostly cutting
export const EQ_LOW_HZ  ={min:30,  max:600,   default:120};
export const EQ_MID_HZ  ={min:120, max:10000, default:1000};
export const EQ_HIGH_HZ ={min:1500,max:16000, default:6000};
export const EQ_MID_Q   ={min:0.3, max:8,     default:1};
export const EQ_SMOOTH_SECONDS=0.015;
/** {enabled:false, low:{gain:0,freq:120}, mid:{gain:0,freq:1000,q:1}, high:{gain:0,freq:6000}} */
export function defaultFxEq();
/** Checked EQ; missing object or field → default; out of range → RangeError (like validateFxChain). Gains rounded to 0.1 dB, Hz to 1, Q to 0.01. */
export function validateFxEq(value);
/** True when enabled and any gain is not 0. */
export function fxEqActive(eq);
```

| Field | Range | Default | Biquad |
|---|---|---|---|
| `low.gain`, `low.freq` | −15…+12 dB, 30–600 Hz | 0, 120 | `lowshelf` |
| `mid.gain`, `mid.freq`, `mid.q` | −15…+12 dB, 120–10 000 Hz, 0.3–8 | 0, 1000, 1 | `peaking` |
| `high.gain`, `high.freq` | −15…+12 dB, 1.5–16 kHz | 0, 6000 | `highshelf` |

The low and high ranges overlap the mid range on purpose, so the mid band can notch anywhere a clash lands.

`src/fx-chains.js` (changed):
- `validateFxChain` adds `eq:validateFxEq(chain.eq)`; `defaultFxChain` adds `eq:defaultFxEq()`.
- `fxChainActive` is true if `fxEqActive(chain.eq)`.
- `fxChainLatencyMs` is unchanged (the EQ adds 0 ms).
- `fxSignalPath(order)`: after inserting `'dc'`, insert `'eq'` right before `min(indexOf('compressor'), indexOf('limiter'))`.
- `validateFxOrder` and `FX_EFFECTS` are **unchanged**: still five names. That is the "no new slot" guarantee.

Storage follows the chains with nothing more to do: the Synth chain in the preset (`sound.fx.synth.eq`) and the Drums chain in the kit (`kit.fx.eq`). Kit drafts and "kit changed" already compare the whole chain.

### 5.2 Audio (`src/master-fx-bus.js`, changed)

- New `createEqStage(context)` returning `{in, out, low, mid, high, apply(eq), listen(band|null)}`:
  - `in` and `out` are `stereoGain(context)` nodes. When the EQ is active: `in → low → mid → high → out`. When it is not active: `in → out` directly, with the filters disconnected, the same pattern `createInsert` uses for an effect that is off (#418). So an EQ that is off costs nothing.
  - `apply(eq)` sets `type`, `frequency`, `gain` and `Q` with `setTargetAtTime(value, now, EQ_SMOOTH_SECONDS)`. It rewires only when `fxEqActive` changes.
- `stages.eq = {in:eq.in, out:eq.out}` in `createMasterFxBus`; `wire()` already follows `fxSignalPath`, so placement needs no other change.
- `apply(settings)` calls `eq.apply(settings.eq)`.
- **Band listen:** `listen(band)` swaps the stage's output for a `BiquadFilterNode` covering that band's range only: `lowpass` at `low.freq` for the low band, `bandpass` at `mid.freq` with the mid band's Q, `highpass` at `high.freq` for the high band. It uses the same short gain dip that `setOrder` uses (`REWIRE_FADE_SECONDS`). `listen(null)` restores the normal path. This is never saved and never marks the preset or kit as changed.
- **Taps for the overlay and Fit:** `eqTaps = {pre:AnalyserNode, post:AnalyserNode}` with `fftSize 2048` and `smoothingTimeConstant 0.8`, fed from `eq.in` and `eq.out` through a mono `ChannelMergerNode`/gain sum. **They are connected only while `setEqAnalysis(true)` is on** (FX page visible, or a Fit capture running), the same way the meter taps in `create-residfp-audio.js` are added and removed.

### 5.3 Fit (`src/fx-eq-fit.js`, new, pure)

```js
/** 1/3-octave band centres, 31 bands from 20 Hz to 20 kHz. */
export const FIT_BANDS_HZ;
/** Average power per band (dB) from a series of getFloatFrequencyData frames. */
export function bandEnergy(frames, sampleRate, fftSize);
/** Suggested EQ for `target` so it makes room for `other`. Returns {eq, reasons[]} or {eq:null, reason}. */
export function suggestEqFit(targetBands, otherBands, currentEq, {role:'synth'|'drums'});
```

**Capture (UI):** **Fit to Drums** (on the Synth EQ) or **Fit to Synth** (on the Drums EQ) turns analysis on and reads the **pre-EQ** tap of both chains every 50 ms for 4 s. Then it calls `bandEnergy` for each.

- It needs both groups above −50 dBFS for at least 1.5 s of the 4 s. Otherwise it shows: "Play the synth and drums together, then try again." It does not suggest anything from silence.

**Rules for `suggestEqFit`.** Each rule is small and can be explained, so the suggestion can be shown with its reasons.

1. **Masking score** per band: `min(target, other)` relative to each signal's own loudest band. A high score means both groups are strong in the same band.
2. **Mid:** take the band with the highest score between 150 Hz and 5 kHz. If its score is above the threshold, set `mid.freq` to that band and `mid.gain` to a cut of −3 to −6 dB (scaled by the score). Set `mid.q` from the width of the run of high-scoring bands, between 1 and 4. The role decides who yields: the synth cuts where the drums are louder, and the drums cut where the synth is louder.
3. **Low:** if the other group holds most of the energy below 150 Hz (typically the kick), the target gets a low-shelf cut of −3 to −6 dB, with `low.freq` at the other group's strongest band below 150 Hz.
4. **High:** the same as the low rule, above 6 kHz (typically the hats), with a gentle cut of at most −3 dB.
5. **No change** if no score passes its threshold. The message says the two groups don't clash much.

The thresholds are named constants in the module and are tuned in Q5 with factory grooves.

**Applying a suggestion:** it is drawn as a ghost curve over the current curve, with its reasons as short lines ("Cuts 2.5 kHz by 4 dB, where the snare and the lead overlap"). **Apply** writes it into the chain, turns the EQ on, and marks the preset dirty or the kit changed. **Undo** restores the previous EQ until the next edit. **Cancel** discards the suggestion.

### 5.4 UI (FX page, `src/ui2/page-fx.js`)

- **Lane:** an **EQ** chip shown in the lane at its real position, from `fxSignalPath`. It is **pinned**: it switches the EQ on and off, but it cannot be dragged, and the reorder drag skips over it. It has a pin mark so it reads as different from the five reorderable chips.
- **Band:** a compact EQ section in each chain's band, in signal order, about as wide as DIST, so the whole chain stays on one screen (Edward, 2026-12-22: "reminiscent of the Ableton Live Simple EQ"; art board G). Top to bottom:
  - a **mini curve** (150 × 44 px): `getFrequencyResponse` of the three filters on a log axis, 20 Hz–20 kHz, ±15 dB, over this chain's post-EQ spectrum, with the other chain's spectrum dimmed behind it; one dot per band. Display only.
  - three **band labels** LOW, MID, HIGH: real `<button>`s. **Press and hold to Listen** to that band; release restores. Keyboard: focus, hold Space. `aria-pressed` while held.
  - three **vertical Gain faders**, the same height as the other effects' faders (the FX page fader, centre detent at 0).
  - an **ADVANCED …** button in the section header.
- **Advanced pop-up** (art boards I and J; Edward, 2026-12-22): black, like every pop-up. Title "Synth EQ · Advanced" (or Drums). Two tabs:
  - **BANDS:** a large curve (330 × 180 px) with the spectra; vertical faders for LOW Hz, MID Hz, MID Q and HIGH Hz (`curve:'log'`), each group under its band label (hold to Listen works here too). Gain stays on the panel.
  - **FIT:** the curve with the suggestion as a dashed red line, LISTEN AGAIN (4 s), the reasons, APPLY and CANCEL; after APPLY, UNDO until the next edit.
  - **Placement:** anchored to the EQ section, opening downward from it. **It must never extend past the bottom (or any edge) of the app's viewport** (Edward, 2026-12-22): after layout, measure the pop-up against the app's scaled viewport rectangle (the area the v2 shell scales to fit, not `window`) and shift it up, then left or right, until it fits. If it can't fit at all, it is placed at the viewport's top and its body scrolls, while the tabs and close button stay visible. Re-place it on resize, orientation change, and Slim/Full keyboard changes. The Drums EQ, the lowest one, is the case to test.
  - Closes on the shared close button (below), Escape, or a tap outside; focus returns to ADVANCED.
- Rejected on the art board: horizontal Hz and Q sliders on the panel (too short; moved to the pop-up), knobs (E; the design system has no knob) and frequency set only by dragging curve dots (F; hard to set exactly, not discoverable).
- Drawing runs at 30 fps with `requestAnimationFrame`, only while the FX page is visible and the EQ is on screen. The overlay stops when the page is hidden.
- Help entries: `fx-eq` (bands, placement rule, why it is before the dynamics), `fx-eq-fit` (what Fit listens to, and that it only suggests).

## 6. Slices

Each slice leaves `npm test` and `npm run lint` passing. The `feat:` slices get a minor version bump (`node scripts/sync-package-version.mjs`).

### Q0. Art board (design)
- **What:** EQ art boards on the SID Studio v2 canvas: the pinned EQ chip in a lane; two or three options for the EQ section inside a chain band (curve on top with faders below, or curve beside the faders); Listen held down; Fit with a ghost curve and reasons; the "play both, then try again" state. Light theme. 1366 × 1024.
- **Done (2026-12-22):** Edward chose a compact section (board D), then moved Hz and Q into an ADVANCED pop-up shared with Fit (boards G–J), with Listen by holding the band label. Canvas: https://claude.ai/artifact/7FysQijcEmBpeNjGHBi8Sa (board D).

### Q1. EQ data (`feat:`)
- **Files:** `src/fx-eq.js` (new), `src/fx-chains.js`, `test/fx-eq.test.js` (new), `test/fx-chains.test.js`.
- **Tests:** defaults; each range edge accepted and just past it rejected; a missing `eq` gives the default; `fxSignalPath()` is `[distortion, phaser, delay, dc, eq, compressor, limiter]`; with order `[compressor, delay, distortion, limiter, phaser]` the `eq` comes first; `validateFxOrder` still rejects a sixth name; a kit and a preset round trip keep `eq`.
- **Done when:** `node --test test/fx-eq.test.js test/fx-chains.test.js` passes.

### Q2. EQ stage in the graph (`feat:`)
- **Files:** `src/master-fx-bus.js`, `src/fx-probe.js` (adds an `eq` row, plus `setup-all` with the EQ on), `test/master-fx-bus*.test.js`.
- **Tests:** an EQ that is off wires `in → out` with no filters connected; turning it on connects three biquads of the right types; `apply` schedules `setTargetAtTime` (not `.value =`); `listen('mid')` routes through a bandpass and `listen(null)` restores the path; an offline render with the EQ on and all gains at 0 matches the EQ off within −90 dB.
- **Done when:** in the browser console, applying a −12 dB mid at 1 kHz to the Synth chain audibly scoops only the synth; Diagnostics → Effects cost shows the EQ row with 0 ms latency.

### Q3. EQ section UI (`feat:`)
- **Files:** `src/ui2/page-fx.js`, `src/ui2/fx-logic.js`, `src/ui2/pages.css`, the `#fxNatives` controls in `index.html`, help entries, `test/ui2-page-fx*.test.js`, smoke, a11y audit.
- **Tests:** the section's width is within DIST's width ±10 %; the EQ chip is present in each lane at the `fxSignalPath` position; it can't be dragged, and dragging another chip past it keeps it in place; the 3 Gain faders exist on the panel and the 4 Hz/Q faders in the Advanced pop-up, with their ranges; the pop-up's bounding box stays inside the app viewport for both chains at 1366 × 1024 and with the keyboard drawer Full and Slim; Escape closes it and focus returns to ADVANCED; holding a band label sets `aria-pressed` and calls `listen`, release restores; a fader edit marks the preset dirty (Synth) or the kit changed (Drums); touch targets are at least 44 px; the a11y audit is clean.
- **Done when:** the smoke passes, and an EQ set on the Drums chain survives saving the kit, loading another kit, and loading it back.

### Q3b. Shared Pop-up and Close button components (`fix:`)
Design system (SID Studio v2, 2026-12-22): components **Close button** (`ss-close`, `ss-close--compact`), **Pop-up** (`ss-pop`, header, tabs, body, viewport placement) and **Chain EQ** (`ss-eq__*`). Copy their rules from the design system's `components/bundle.css` into `design/ui2/bundle.css` and `src/ui2/components.css`.
- **Pop-up component:** new `src/ui2/popup.js`: `openPopup({anchor, title, tabs?, body, onClose}) → {close, setTab, place}`. It owns the header, tabs (`role=tablist`), the Close button, Escape and outside tap, focus return, and `place()`: measure against the v2 shell's scaled viewport and shift up, then sideways; if it can't fit, put it at the top and scroll the body. `place()` runs on open, resize, orientation change and drawer Slim/Full. Move the LFO picker, pitch designer, drum sheet and drums trim sheet onto it in this slice; the EQ Advanced pop-up uses it from the start.
Edward, 2026-12-22: close buttons must be consistent across the app, and look like the other buttons in the system: a border, no different fill.
- **Today (main):** `.ss-picker__close` and `.ss-pitchsheet__close` and `.ss-dsheet--pop .ss-dsheet__close` are 44 × 44 px bare icons; `#studioHelpClose` is 36 × 36 px round; `.ss-drawer__close` is 44 × 36 px; `#preferencesClose` is a text button. The drums trim sheet uses the drum sheet's.
- **Change:** one class `.ss-close` in `src/ui2/components.css`: `width` and `height` `calc(44 * var(--u))`, `border: max(1px, calc(1 * var(--u))) solid var(--control-edge)`, `border-radius: var(--radius-3)`, `background: transparent` (same fill as its surroundings, like the M/S and LISTEN buttons), `color: currentColor` of its header, icon an inline SVG ✕ 18 × 18 with `stroke-width: 2.4` and round caps, and a visible `:focus-visible` outline. On dark pop-ups the border uses `#6a625a` (the dark theme's `control-edge`).
- **Compact variant** (Edward, 2026-12-22: "in some cases it may need to be smaller"): `.ss-close--compact`, the same look at `calc(44 * var(--u))` wide and `calc(36 * var(--u))` tall, only where a row can't take 44 px. Its tap area is extended invisibly to 44 px tall with a `::before` inset, as the design system's Touch targets rule says. **The keyboard drawer uses it** (its close stays 36 px tall).
- **Apply to:** `lfo-picker.js`, `pitch-sheet.js`, `drum-sheet.js`, `drums-trim-sheet.js`, the help dialog (`ui-help-dialog.js`, `#studioHelpClose`: full size, 44 × 44, like the other pop-ups), the keyboard drawer close (compact), and the EQ Advanced pop-up. Remove the old per-component close rules. Preferences keeps its labelled **CLOSE** button only if Edward says so; otherwise it moves to `.ss-close` too.
- **Tests:** a test lists every close button in the v2 page (`[aria-label^="Close"]`) and asserts each has `.ss-close`; in the browser smoke, each one's bounding box is at least 44 × 44 CSS px at scale 1, except `.ss-close--compact`, which is 44 wide and 36 tall with a hit area of at least 44 × 44 (checked with `elementFromPoint` 4 px above and below the box). No assertions on wording.
- **Done when:** every pop-up's close button looks the same on the iPad, light and dark themes.

### Q4. Curve, overlay and Listen (`feat:`)
- **Files:** `src/ui2/fx-eq-view.js` (new: canvas drawing and handles), `src/master-fx-bus.js` (`setEqAnalysis`), `src/create-residfp-audio.js` (exposes the taps).
- **Tests:** analysers are connected only while analysis is on (a node-count check); the curve's points come from `getFrequencyResponse` (fake context); Listen never marks anything dirty; losing focus or pointer cancel while a label is held ends Listen.
- **Done when:** on Raiden, the overlay shows the kick's low end in the Drums colour behind the synth; hiding the FX page stops the drawing (Performance panel shows no `requestAnimationFrame` work).

### Q5. Fit (`feat:`)
- **Files:** `src/fx-eq-fit.js` (new), `src/ui2/fx-eq-view.js`, `test/fx-eq-fit.test.js` (new) with synthetic band data.
- **Tests:** silence on either side returns `{eq:null}`; a synthetic kick (peak at 60 Hz) against a bass synth gives a synth low-shelf cut near 60 Hz; snare and lead overlapping at 2.5 kHz gives a mid cut near 2.5 kHz with Q ≥ 1; non-overlapping spectra give no change; the role decides which side yields; suggested values always pass `validateFxEq`.
- **Done when:** with three factory grooves and three factory patches, Fit suggests a change that Edward judges as an improvement in at least two of the three, and Undo restores the previous EQ exactly.

### Q6. Docs and QA (`docs:`)
- **Files:** `docs/ipad-ui2-qa.md`, `agents/ui2-architecture.md`, `ROADMAP.md`, this plan's status line.
- **Done when:** the PR lists the iPad checks: CPU with both EQs on and the overlay drawing during a groove; no zipper noise while sweeping the mid band; no click when Listen starts and ends; Fit is usable with touch.

## 7. Order

```
Q0 (design) ──────────────┐
Q1 ─ Q2 ─────────────────┼─ Q3 ─ Q3b ─ Q4 ─ Q5 ─ Q6
```
Q1 and Q2 don't depend on the art board and can be built while Edward reviews it.

## 8. Risks, and what to check first

- **R1. Overlay cost on the iPad.** Two analysers per chain plus canvas drawing. Check first: Effects cost with analysis on. Fall back to `fftSize 1024` and 15 fps.
- **R2. Fit suggests something wrong or unmusical.** Check first: the reasons shown with the ghost curve. Its cuts are capped (−6 dB mid and low, −3 dB high) and it never boosts. Undo is always available.
- **R3. Placement surprise when the order changes.** If the compressor is moved first, the EQ moves with it. Check first: the lane shows the EQ chip's real position, so the move is visible.
- **R4. Migration.** Older presets and kits have no `eq`. Check first: the Q1 round-trip tests; a missing field gives an EQ that is off, which sounds exactly as before.

## 9. Follow-ups (not planned)

- **Bring the design system's components in line with the app** (Edward, 2026-12-22). Several SID Studio v2 component previews no longer match the shipped app; the **TopBar** is one he noticed. For each component in the design system (`components/*/preview.html` and `bundle.css`), compare it with the live `?ui=2` app at 1366 × 1024 and update the preview and its README to match the app, not the other way round. List each difference found in the PR. Start with TopBar, then the FX page pieces (lanes, effect sections), Drawer and Fader.

- The per-SID inserts (fx-sid-inserts-plan.md) could use `createEqStage` with sweepable bands in place of their fixed 200 Hz / 1 kHz / 4 kHz bands. That needs Edward's decision.
- A Fit that suggests changes for both chains at once (each yields half).
