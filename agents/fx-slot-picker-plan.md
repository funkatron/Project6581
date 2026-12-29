# Pick the effect in a slot, with up to two of each

Status: **approved by Edward, 2026-12-29.** P1, P2 and P3 are built. Changes made while building are listed at the end of P2 and P3. Asked for by Edward, 2026-12-24. Choices and drawing approved 2026-12-28. Read against `main` at `ce2da20` (0.204.0).

Related: [fx-chains-plan.md](fx-chains-plan.md), [fx-eq-plan.md](fx-eq-plan.md).

## Goal

In the SYNTH and DRUMS lanes at the top of the FX page, any slot can hold any effect. The same effect can sit in two slots, each with its own settings.

```
SYNTH  +0 dB  M S  [● DIST  |v] > [● PHASER |v] > [● DELAY |v] > [○ EQ |v] > ...
                                   | Distortion 2 |
                                   | Phaser     * |   * = in this slot now
                                   | Delay 2      |
                                   | EQ 2         |
                                   | Compressor 2 |
                                   | Limiter 2    |
```

## Decisions

| # | Decision | Who |
| --- | --- | --- |
| 1 | Tap and hold an effect button, or tap its chevron, to open the list. A short tap still switches the effect, a drag still reorders | Edward, 2026-12-24 |
| 2 | At most **two** of each effect in a chain. A chain keeps its six slots | Edward, 2026-12-28 |
| 3 | A picked effect is always **on** | Edward, 2026-12-28 |
| 4 | An effect that is replaced keeps its settings with the chain. Picking it again brings them back | Edward, 2026-12-24 |
| 5 | The chevron sits at the right end of each button, the list opens under the button | Edward, drawing, 2026-12-28 |
| 6 | The second copy is called "Delay 2" and keeps that name when the first one is gone | Plan. A name that moved between copies would move MIDI maps and settings with it |
| 7 | No new version number for presets, kits, grooves or drafts | Plan. See "Saved data" |

## Out of scope

- The Master lane: compressor and limiter, fixed, no chevron.
- Empty slots, and more or fewer than six. An effect that is off is already a plain wire.
- Per-SID inserts ([fx-sid-inserts-plan.md](fx-sid-inserts-plan.md)).
- Any change to how an effect sounds.

## The idea

A chain's order is a list of six **names**. Today they are the six effects. The second copy of an effect gets a name of its own, made by adding `2`:

`distortion2`, `phaser2`, `delay2`, `eq2`, `compressor2`, `limiter2`

So there are twelve names, and an order is any six different ones. Everything keyed by name then works for copies: settings (`chain.delay2`), controls (`fxDelay2Time`), MIDI maps (`#fxDelay2Time`), sections. The old names mean what they always did.

Settings live under the name, not the slot. That is what keeps a replaced effect's settings.

### Saved data

```json
{"order":["distortion","delay2","delay","eq","compressor","limiter"],
 "level":0,"trim":0,
 "distortion":{}, "phaser":{}, "delay":{}, "eq":{}, "compressor":{}, "limiter":{},
 "delay2":{"enabled":true,"sync":true,"division":0.75,"timeMs":375,"feedback":0.35,"mix":0.35}}
```

- The six base effects are always there, as today. Here `phaser` is out of the order but kept.
- **A copy is present only if it is in the order, or its settings differ from the defaults.** A chain that uses no copy is therefore byte for byte what 0.204.0 saves. No sound gets bigger, and no stored or factory sound has to be converted.
- Saved in the same places as the chain: `sound.fx.synth` and `sound.fx.drums` in a preset, `fx` in a kit, `drumFx` in a groove, and drafts of each. No new storage key.
- **Why no version bump.** The roadmap expected one. Older data is valid as it is, so no loader is needed. A bump would make an older app (a desktop build, say) refuse *every* sound exported from the new one. Without it, an older app refuses only a file with a chain that uses the picker, with "FX order must list each effect once".
- An older app reading a file whose copy is kept but not in the order drops that copy silently. Accepted.

## Work order

Three pull requests. Each leaves `main` working.

| PR | Title | What a player notices |
| --- | --- | --- |
| P1 | `refactor: each chain effect is its own audio stage` | Nothing |
| P2 | `feat: a chain can hold two of an effect` | Only that a file with a copy in it loads and plays |
| P3 | `feat: pick the effect in a slot on FX` | The feature |

---

## P1. One audio stage per effect

`src/master-fx-bus.js`. Today `createInsert()` builds the distortion, phaser, delay and DC blocker in one block, and `createDynamics()` the compressor and limiter. A second delay would need all of it twice.

1. Split them, moving the node code unchanged, into:

   | New function | Taken from | `in` → `out` |
   | --- | --- | --- |
   | `createDistortionStage(context,createGate)` | `createInsert` | `distIn` → `sum` |
   | `createPhaserStage(context)` | `createInsert`, with `lfo`, `sweepChannel`, the `env…` nodes | `modIn` → `post` |
   | `createDelayStage(context)` | `createInsert` | `delayIn` → `delayOut` |
   | `createDcStage(context)` | `createInsert`, with `setDcBlock` | `chainSum` → `chainOut` |
   | `createCompressorStage(context)` | `createDynamics` | `compIn` → `limitIn` |
   | `createLimiterStage(context)` | `createDynamics` | `limitFeed` → `limitOut` |

   Each returns `{in, out, nodes, apply(settings, bpm)}`. `nodes` holds the named nodes it returns today. `apply` takes that effect's own settings (`fx.delay`, not `fx`). The two dynamics stages also return `reduction()` (dB, 0 while off). The phaser stage also returns `dispose()`, which calls `lfo.stop()`.
2. `createEqStage` already has this shape except the names: the bus wraps it as `{in:eq.input, out:eq.output, nodes:eq, apply:eq.apply}`.
3. `createMasterFxBus()` keeps `const stages={distortion,phaser,delay,dc,eq,compressor,limiter}`. `apply()` calls `stages[name].apply(fx[name],bpm)` for each. `wire()` uses `stages[name].in` and `.out`.
4. `createMasterStage()` uses `createCompressorStage` and `createLimiterStage`, wired as now.
5. The bus still returns every node name it returns today (`bus.distIn`, `bus.lfo`, `bus.limitFeed` and so on): the tests read them.

**Tests.** `test/master-fx-bus.test.js`, `test/fx-gate.test.js`, `test/fx-eq.test.js`, `test/fx-dc-block-pref.test.js` and `test/fx-probe.test.js` pass **unedited**.

New script `scripts/fx-render-compare.mjs <base-url> <new-url>`, in Chrome: open each address in a page of its own, import `src/master-fx-bus.js` there, render 2 s of `fillTestSignal()` (`src/fx-probe.js`) through a bus in an `OfflineAudioContext(2, 96000, 48000)`, and compare the two sets of samples in Node. Cases: each effect alone, all on, all on in reverse order, flanger, all off.

**Done when** the five test files pass unedited and the largest sample difference in every case is 0. (If Chrome sums inputs in another order, up to 1e-6 is accepted; write the figure in the pull request.)

---

## P2. Two of an effect: data, controls, sound

### 2.1 `src/fx-chains.js`

`FX_EFFECTS` stays the six effects. New:

```js
export const FX_COPIES=Object.freeze(FX_EFFECTS.map(name=>name+'2'));
/** Every name an order may use: the six effects, then their second copies. */
export const FX_SLOT_NAMES=Object.freeze([...FX_EFFECTS,...FX_COPIES]);
/** 'delay2' → 'delay'. */
export function fxEffectOf(name)
/** One effect's checked settings; missing gives its defaults, off. */
export function validateFxEffect(effect,row)   // 'eq' → validateFxEq(row); others → validateMasterFx({[effect]:row})[effect]
/** The names a slot's list offers, in FX_EFFECTS order: [{name, current, disabled}]. */
export function fxSlotChoices(chain,index)
/** The order with `name` in slot `index`. RangeError for a name that is in another slot. */
export function pickFxEffect(order,index,name)
```

Changed:

| Function | Change |
| --- | --- |
| `validateFxOrder` | Six different names from `FX_SLOT_NAMES`. The rule for five names without `eq` stays as it is |
| `validateFxChain` | After the base effects, adds each copy (in `FX_COPIES` order) that is in the order or differs from its default. Compare with `JSON.stringify` after validating |
| `bypassFxChains` | Loops over `FX_SLOT_NAMES` |
| `fxChainActive`, `fxChainLatencyMs` | Loop over `chain.order`, with `FX_EFFECT_LATENCY_MS[fxEffectOf(name)]`. **A replaced effect that was on must not count** |
| `fxSignalPath` | The DC blocker goes after the last name whose effect is distortion, phaser or delay. With none of them it comes first |

`placeFxEffect` and `moveFxEffect` need no change.

**`fxSlotChoices` rules**, with `here` the effect in the slot:

1. One row for each effect, in `FX_EFFECTS` order.
2. For `here`: its own name, `current:true`.
3. For another effect: its first name that is not in the order. If both are in the order: its base name, `disabled:true`.
4. For another effect with **both** names free, and a copy with settings that differ from the default: a second row for the copy. This is how a replaced "Delay 2" can come back when "Delay" is out too.

Longest possible delay of a chain: two each of distortion, compressor and limiter, 29.6 ms. That is inside `ALIGN_MAX_SECONDS` (50 ms) in `master-fx-bus.js`.

### 2.2 Controls: `src/fx-chains-dom.js`

The hidden controls in `#fxNatives` (`index.html`) are the store. Copies are made at start by cloning, so a range can never differ between the two.

```js
/** 'DelayTime','delay2' → 'Delay2Time'. A base name gives the id back unchanged. */
export function fxCopyId(id,name)
/** Adds the copies' controls to #fxNatives, once. */
export function ensureFxCopies(doc)
```

- `ensureFxCopies` goes over `FIELDS` for `synth` and `drums`, takes the base control, `cloneNode(true)`, sets `id` to `FX_DOM_PREFIX[part]+fxCopyId(id,name)`, and puts "2" after the effect's name in `aria-label` ("Synth delay 2 time"). Returns at once if `fxDelay2Enabled` exists.
- It must run before the controls are read or adopted: call it in `src/sid-studio.js` before the first `publishFxFromDom()` (the one at the top level, right after `applyPresetFxToDom`; the calls above it are inside functions), and at the top of `mountFxPage()`.
- `FIELDS` gets rows for the copies, derived from the base rows. `fieldsOf('master')` stays the two base effects.
- `readPart()`: reads all, then returns `validateFxChain(out)` for the two chains, so unused copies are left out. `drums` uses `validateDrumsFxChain`.
- `writeFxPartDom()`: a copy missing from `settings` is written with `validateFxEffect(effect)`, its defaults. **Without this, a preset load leaves the last preset's Delay 2 behind.**
- `fxVoiceIds()` returns the copies' pairs too, so choosing a mode on Distortion 2 resets its Presence.

`src/sid-studio.js` needs only the `ensureFxCopies` call: it uses `fxControlIds()` for its listeners.

### 2.3 Sound: `src/master-fx-bus.js`

- `const MAKERS={distortion:createDistortionStage,…}`. `stageOf(name)` makes a stage from `MAKERS[fxEffectOf(name)]` the first time and keeps it in `stages`. The six base stages are made at once, as now. A copy costs nothing until it is used.
- `apply()` applies settings **only to names in the new order**, through `validateFxEffect(fxEffectOf(name),settings?.[name])`.
- `wire()`, which runs in the silent part of the 12 ms dip, drops every stage that is not in the order: `dispose?.()`, then `delete stages[name]`. Two reasons:
  - A leaving effect keeps its settings until the dip is silent, so it does not click.
  - A delay that is not connected stands still with its echoes in it. A fresh one does not play them back later.
- The names the bus returns for tests become getters, since a base stage can be replaced by a new one: `get delayIn(){return stageOf('delay').in}`.
- `setEqListen(band,name='eq')` calls `stages[name]?.nodes.listen(band)`, after ending Listen on the other EQ.
- `reduction()` returns a value for each dynamics stage in the order: `{compressor, limiter, compressor2, limiter2}`, 0 for one that is not.

`src/create-residfp-audio.js`: `setEqListen(chain,band,name='eq')` passes `name` on. Nothing else: `chainSettings()` spreads the validated chain, copies included.

`src/fx-levels.js`: `reduction()` and `createReductionHold()` go over `['compressor','limiter','compressor2','limiter2']`.

### 2.4 Diagnostics

- `src/fx-probe.js`: `partCases`, `setupLatencyMs` and `keepOnly` use `chain.order` in place of `FX_EFFECTS` and `EFFECT_LABELS` keys; `effectLabel` adds " 2" for a copy.
- New cases in `FX_PROBE_CASES`, before `guard`: `delay-x2` "Delay, two", `distortion-x2` "Distortion, two", and `heaviest` "Heaviest chain" (two each of distortion, phaser and compressor). `probeSettings(effects)` accepts copies and sets `order`: the effects given, then base effects not given, up to six.
- `src/diagnostic-context.js` already goes by the order. No change.

### 2.5 Tests

| File | Add |
| --- | --- |
| `test/fx-chains.test.js` | An order with `delay2` passes; `delay` twice, seven names and an unknown name do not. A chain without copies gives the same JSON as in 0.204.0 (write the string in the test). A replaced effect keeps its settings through `validateFxChain`. An unplaced copy with default settings is left out, one with changed settings stays. A replaced effect that is on adds no delay and does not make the chain active. The signal path with copies, and with no distortion, phaser or delay. The rules of `fxSlotChoices`, one test each. `pickFxEffect` |
| `test/ui2-fx.test.js` | The copies' controls have the base's range, step and default. A chain with `delay2` written and read back is equal. Writing a chain without copies resets them |
| `test/master-fx-bus.test.js` | Two delays are wired in order with different times. A stage that leaves is dropped, and is new when it returns. A leaving effect is not touched before the rewire |
| `test/preset-library.test.js`, `test/drum-kit-library.test.js`, `test/drum-groove-library.test.js` | A sound with `delay2` through save, export and import |
| `test/fx-meters.test.js` | The hold keeps the deepest value for `compressor2` |

**Done when** `npm test` and lint pass; `scripts/fx-render-compare.mjs` still gives 0 for chains without copies; and in Chrome a preset file with two delays (250 ms and 375 ms, mix 100 %, feedback 0) renders a click at 625 ms (`scripts/fx-copies-smoke.mjs`).

### 2.6 Changed while building

- `ensureFxCopies()` runs first thing in `startSidStudio()`, not before the first `publishFxFromDom()`: noting which kit is loaded reads the chains earlier than that. `mountFxPage()` runs later and does not call it yet; P3 can.
- `ensureFxCopies()` also sets the copies to their defaults, since a browser can fill in the page's controls on a reload before the clones are made.
- `probeSettings()` sets an order only when a copy is asked for. The older cases keep their wiring, so their figures still compare.
- The bus gives the nodes of any effect with `nodesOf(name)`. `bus.delayIn` and the rest are undefined while the first copy is not in the chain.
- The distortion stage has a `dispose()` too: it tells the GATE's worklet node to end. By the Web Audio spec that node would keep running. Chrome stops it either way.
- While the audio is not running, the bus rewires a new order at once (`setOrder()`). Before, Effects cost rendered while a timer was still waiting to rewire, so its figures for a chain in another order than the default were wrong, also in 0.204.4.
- Until P3 the FX page shows an empty place in the lane for a copy.

---

## P3. The picker

### 3.1 The list: `src/ui2/readout.js`

`mountReadout()` builds its list inside `open()`. Move that part to an exported function and use it from both places:

```js
/** Opens an `ss-popover` list under `anchor`. Returns {close, element}. */
export function openOptionList({anchor,name,options,selected,onChoose,onClose,doc,win})
// options: [{label, disabled, group}]
```

Keys, focus, closing on a tap outside and placing stay as they are. The tests that use `mountReadout` (find them with `grep -l mountReadout test/*`) pass unedited.

### 3.2 The lanes: `src/ui2/page-fx.js`

1. **Sections by name.** `src/ui2/fx-logic.js` gets `fxSectionFor(name)`: the base section, or for a copy the same with ids through `fxCopyId`, `title:'Delay 2'`, `short:'Delay 2'`, `spoken:'delay 2'`. Compressor 2 is `heading` and `short` "Comp 2". `fxDelayText(chain,enabled)` sums over the order.
   - Fader texts are looked up as `MASTER_FX_RANGE_FORMATS['fx'+id]`: keep the base id on each item as `format`, and use that.
2. **Holders and sections for copies** are built the first time a copy is in the order: `partFor(chain,name)`. The page's cost on the iPad matters (roadmap, 2026-12-26), so nothing is built for a copy that is not used.
3. **Parking.** A section that is not in the order moves to `<div id="fxParked" hidden>` in `#fxPanel`. It must stay in the document: its faders hold the native controls, and `readFxChainsDom` finds them by id. `showOrder()` moves sections in and out.
4. **The chevron.** In each movable holder, after the button: `<button class="ss-fx-chev" aria-haspopup="listbox" aria-expanded="false" aria-label="Synth slot 2, Phaser: choose the effect">`, with the readout's chevron drawing.
   - Drawn 34 × 32 at `--u` 1, joined to the button: no gap, one border between them, the outer corners rounded.
   - Its touch area fills the lane's height and reaches into the arrow's gap with `::before{inset:-4px -8px -4px 0}` times `--u`: 42 × 40. The lane is 40 high, so 44 would make all three lanes higher. Accepted.
   - Dashed and `--ink-muted` while the effect is off, as the button is. `--control` while its list is open.
5. **Tap and hold.** In `dragToReorder()`: on `pointerdown` start a timer of `HOLD_MS=450`. A move of 8 px (the drag's own limit), `pointerup` or `pointercancel` stops it. When it fires: end the drag, set `dragged=true` so the click that follows does nothing, and open the list. Also `contextmenu` → `preventDefault()` on the button.
6. **Choosing.** `chooseEffect(chain,index,name)`:
   1. `next=pickFxEffect(order,index,name)`. The current name: close, change nothing.
   2. `setControlChecked($(prefix+fxCopyId('DelayEnabled',name)),true,{emitChange:false})` (that effect's enabled id).
   3. Set the order input's value and dispatch one `change`, as `moveEffect()` does. **One event, so one edit, one rewire and one draft.**
   4. `refresh()`, focus on the new button's chevron, and announce "Synth: slot 2 is now Delay 2".
7. **Reduction** values: `deepest[chain.key][name]` already goes by the section's key.

### 3.3 The EQ's tools: `src/ui2/fx-eq-view.js`

- `mountEqSection`, `mountEqCurve`, `mountEqDots` and `readEq` get a `name` ('eq' or 'eq2'). Every `$(chain.prefix+id)` becomes `$(chain.prefix+fxCopyId(id,name))`. The spoken names say "EQ 2".
- `createEqListen().hold(button,chain,band,name)` passes the name to `eqEngine().setListen(chain,band,name)`; `src/fx-eq-engine.js` and the call in `src/sid-studio.js` (line 2532) take it too.
- Parking an EQ closes its pop-up, ends its Listen and stops a Fit capture. A parked curve skips `paint()`.
- **Fit with two EQs:** it takes out only its own EQ's curve before it compares (`withoutEq`), and leaves the other one's effect in the sound. So it suggests what this EQ should add to what the other already does. No change needed.

### 3.4 MIDI

`src/midi-map-targets.js`, `applyMapping()`: when `control.closest?.('#fxParked')`, return `'missing'`, as for a control that is not in the document. A knob mapped to a replaced effect then does nothing, and works again when the effect comes back. Without this it would change a kept setting that nobody sees.

### 3.5 Styles: `src/ui2/pages.css`

`.ss-fx-chev` beside the `.ss-fx-chip` rules. The widest chain is two distortions, two phasers and two three-fader effects: 26 faders in place of 22. The sections share the width by `--fx-faders`, so the faders move from about 37 to about 31 px apart at 1366. The labels must not touch; if MAKEUP or DEPTH do, set the labels 1 px smaller in `.ss-fx-band.is-wide` (more than 22 faders).

### 3.6 Words and lists

- Help (`src/ui-help-content.js`): `master-fx` and `fx-chains`. What the chevron does, two of each, and that a replaced effect keeps its settings.
- `docs/ipad-ui2-qa.md`, FX: the checks below. `ROADMAP.md`. `agents/ui2-control-inventory.md`: the chevrons and the copies' ids.
- Design system (SID Studio v2): a **Slot picker** component and a line in its README, after the merge.

### 3.7 Tests

`test/ui2-fx.test.js`: `fxSectionFor`; delay text for an order with a copy.

New `scripts/fx-slot-picker-smoke.mjs [chromium|webkit]`, on the real app:

1. The chevron opens the list; Escape closes it and gives the focus back.
2. Pick Delay in the Phaser slot: the lane reads Dist, Delay 2, Delay, EQ, Comp, Limiter; Delay 2 is on; the patch is marked as changed.
3. Change Delay 2's Time. Delay's own does not move.
4. Pick Phaser in that slot, then Delay again: the changed Time is back.
5. Save, reload, load: the same. Load a factory preset, then look at Delay 2's control: back at its default.
6. Hold a button 500 ms: the list opens and the effect does not switch. A short tap switches. A drag reorders and opens nothing.
7. With both copies of an effect in the chain, a third slot's list shows it disabled.
8. EQ 2: ADV opens its own pop-up, and its Listen reaches the engine as `eq2`.
9. Widest chain at 1366 × 1024 and 1180 × 820: no two fader labels overlap, the page does not scroll.
10. axe on the page with the list open and closed. No page errors.

Also run `drafts-smoke`, `drum-kits-smoke`, `preset-parts-smoke` and `launchkey-mock-smoke`.

**Done when** all of that passes in Chrome and WebKit, and the FX page's main-thread load without copies is within 5 % of 0.204.0 (measured as on 2026-12-26: Chrome, 6 workers on 2 cores).

### 3.8 Edward's iPad checks

1. Tap the chevron on PHASER in the SYNTH lane, pick Delay 2. Two delays sound, with different times.
2. Tap and hold a button: the list opens and the effect stays as it was. A short tap and a drag work as before.
3. Pick Phaser again: its settings are as they were.
4. While a groove plays, swap effects several times: a short dip, no clicks.
5. Diagnostics, Effects cost, Run: read "Delay, two", "Distortion, two" and "Heaviest chain".

### 3.9 Changed while building

- `openOptionList()` also takes `field`, the element the list goes under: the picker opens it under the whole button, not under the chevron. `selected` is an index.
- The choice is applied after the list has closed: applying it redraws the lane, and that closes an open list. Loading a sound while a list is open closes it too, since its rows are those of the old order.
- Tap and hold also ends when the press moves 8 px up or down, or leaves the button: a mouse let go outside the button sends it no `pointerup`. The click after a hold is ignored until the next press, not for one timer turn, since Safari can send it late.
- `fxSectionFor()` gives each section an `effect` too ('delay' for 'delay2'), for its help, its class and its special cases.
- A parked EQ needs nothing to stop its drawing: its canvases have no size, so `paint()` returns at once.
- The band with more than 22 faders (`.is-wide`) needed more than smaller names: smaller values and lists, Reduction over its value, and a tighter EQ header, or "EQ 2" was cut to "E…".
- The smoke test runs axe on the chevrons and the list only. The FX page had findings before this (contrast of switched-off effects, short labels that differ from the spoken name), the same on `main`.

---

## Risks, and where to look first

| Risk | Look at |
| --- | --- |
| P1 changes the sound | `fx-render-compare`. First suspect: the order nodes are connected in |
| A factory preset shows as changed right after loading | A copy written but not left out again: `readPart()` and `validateFxChain` must give the same shape |
| The page reads `null` for a control | A section taken out of the document instead of parked |
| A click when an effect is replaced | `apply()` touching a name that is not in the new order before the dip is silent |
| Tap and hold fights the drag on the iPad | `HOLD_MS` and the 8 px limit; Safari's own long-press menu (`contextmenu`, `-webkit-touch-callout`) |
| Too much load on the iPad with a heavy chain | The Effects cost figures. Two distortions are the ones to watch: each is oversampled |
