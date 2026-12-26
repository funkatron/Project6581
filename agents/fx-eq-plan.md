# Chain EQ: a three-band EQ in the Synth and Drums chains

Status: **built**, E1 to E11, 2026-12-24 and 2026-12-25. Open: the device checks, and tuning Fit by ear (the last Done-when line of E10). Edward asked for it on 2026-12-20; art board choices 2026-12-22; three open choices answered 2026-12-23. Each step below starts with a **Built** note where the code differs from its text.

Related plans: [fx-chains-plan.md](fx-chains-plan.md) (the chains this EQ lives in) and [fx-sid-inserts-plan.md](fx-sid-inserts-plan.md) (the per-SID inserts, whose fixed EQ is not changed here).

The EQ is planned as eleven steps, E1 to E11, plus E5b, one pull request each. The art boards are done. This file replaces its first version of 2026-12-20, which gained the art board choices on 2026-12-22. It was rewritten on 2026-12-24 against `main` at commit `e34cdae` (v0.170.4), with Edward’s answers of 2026-12-23 on where the EQ goes, on the gain range and on what Fit may suggest.

## At a glance

Each chain (Synth and Drums) gets one EQ with a low shelf, a sweepable mid bell and a high shelf. It is a sixth effect in the chain. It starts before the compressor, and its chip can be dragged to any place, like the other five.

|  |  |
| --- | --- |
| **Controls** | 9 per chain, plus on/off. On the panel: Low, Mid and High gain. In the ADV pop-up: the same three gains, and Hz and Q for each band (Low Q and High Q since 2026-12-25). |
| **Fit aids** | A curve display, a spectrum overlay of both chains, band Listen, and Fit (it analyses both chains and suggests settings). |
| **Cost** | Seven biquad filters per chain (three bands, and two for each shelf's Q). 0 ms of added delay. Switched off, it is out of the signal path. |
| **Saved** | Synth EQ with the preset. Drums EQ with the kit, and so with grooves and presets that carry drums. |
| **Status** | Built. Device checks and the by-ear tuning of Fit are open. |

**Signal chain**

```
SID 1-3 --keys stem--> [Trim] --> SYNTH CHAIN --> [Level] --+
                                                            +--> MASTER --> output guard --> out
SID 4-6 --drums stem-> [Trim] --> DRUMS CHAIN --> [Level] --+    (Comp > Limiter)

Inside one chain, in the default order:

  Dist > Phaser > Delay > DC block > EQ > Comp > Limiter

  All six effects can be reordered. The DC block is not one of them:
  it always follows the last of Dist, Phaser and Delay.

Inside the EQ:

  in --+--> dry ---------------------------------+
       |                                         +--> normal --+--> out
       +--> Low shelf > Mid bell > High shelf --> wet          |
       |                                                       |
       +--> Listen filter --> listen --------------------------+

  Analysers (only while the FX page needs them): one on each chain's output.
```

With split outputs (synth on 1-2, drums on 3-4) the master stage is skipped, as today. The EQ sits inside each chain, so it works the same there.

## Decisions (Edward)

All three choices are answered, and the art boards settled the layout. Nothing here is waiting on a decision.

### Decided

| What | Decided | When |
| --- | --- | --- |
| Where the EQ goes (D1) | “It should not follow or have special rules. By default it should be placed before the compressor.” | Edward, 2026-12-23 |
| Gain range of each band (D2) | -12 to +12 dB. 0 dB is the centre of the fader and the curve. | Edward, 2026-12-23 |
| What Fit may suggest (D3) | Cuts and small boosts: cuts of at most 6 dB, and boosts up to +3 dB where the other chain leaves room. | Edward, 2026-12-23 |
| Layout | A compact EQ section in each chain’s band, about as wide as Dist, “reminiscent of the Ableton Live Simple EQ”: a mini curve and three gain faders. | Edward, 2026-12-22, boards D and G |
| Hz, Q and Fit | In an ADVANCED pop-up with two tabs, BANDS and FIT. It must never extend past an edge of the app’s viewport. | Edward, 2026-12-22, boards I and J |
| Listen | Press and hold a band label. | Edward, 2026-12-22, board H |
| Close buttons | One look across the app: a border and no different fill, with a smaller one where a row can’t take 44. | Edward, 2026-12-22 |

**How this plan reads the first row.** The EQ is a sixth effect in the chain’s order. You drag its chip like the other five, and a new chain starts Dist, Phaser, Delay, EQ, Comp, Limiter. This replaces “no new slot” from 2026-12-20 and the pin mark on the art boards. If you meant something else, only step E4 changes.

**How this plan starts the boosts.** Fit suggests at most one boost, and only together with a cut, so the boost gives back some of what the cut took and the level into the compressor stays about the same. These two limits are starting rules, and step E10 tunes them by ear. If you want boosts without a cut, or more than one, only the Fit rules change.

### Why the default place is before the compressor and limiter, not at the front

Kept from the 2026-12-20 version. Edward asked for this placement unless there was a reason the front is better. For fitting two groups together, the later place is the better default:

- **It also shapes what the other effects add.** Distortion adds harmonics, and the phaser and delay add tails. After them, the EQ shapes the sound as you actually hear it. At the front, a cut at 300 Hz still gets refilled by distortion harmonics.
- **The compressor reacts to the fitted sound.** If a kick’s low end is cut before the compressor, the compressor stops pumping on energy you have already removed.
- **What the front is good for** is shaping what goes into the distortion, which is tone design more than mix fitting. Since 2026-12-23 that is one drag away: the EQ chip can be moved to the front like any other effect.

### Assumed unless Edward says otherwise

- **Older files:** a preset, kit or groove saved before the EQ loads with its EQ off, placed right before its compressor.
- **Bypass:** the FX button that switches every effect off also switches the EQ off. Its settings are kept.
- **No meter:** the EQ section has no level meter after it. The earlier version’s list of what the section holds named none.
- **Listen:** it plays one band of one chain, only while held. The other chain keeps playing. That chain’s S (solo) button gives the band alone.
- **Recording:** starting a recording ends Listen, so a recording never holds the Listen filter.
- **Kit changed mark:** a Drums EQ edit marks the kit as changed only for a kit that already holds effects. Factory kits do not, as with the other Drums effects today.
- **FIT tab:** opening it starts the first 4 seconds of listening. Board J shows LISTEN AGAIN, which implies a first listen has run.

## What changed from the earlier version of this plan

The earlier version of this file held the decisions of 2026-12-20 and, since 2026-12-22, the art board choices. This plan keeps all of them but three, which Edward decided on 2026-12-23: the rule for where the EQ sits (row 8), the gain range (row 18) and what Fit may suggest (row 19). Sixteen other details are corrected or added after reading `main`.

| # | The earlier version said | What the code or Edward says | This plan |
| --- | --- | --- | --- |
| 1 | EQ parameters glide with `setTargetAtTime`, “the same treatment the other effects get”. | `apply` in `src/master-fx-bus.js` sets every effect parameter with `setValueAtTime(value, now)`. Only trim and level glide (0.005 s). | The EQ glides on its own (0.015 s), with a `setValueAtTime` fallback as `setAlignDelay` has. |
| 2 | The filters are wired in only while enabled and some gain is not 0. | Sweeping a gain through 0 would rewire mid-drag. The other effects go by `enabled` alone. | Filters are in the path whenever `enabled` is true. Switching is a 10 ms crossfade. |
| 3 | Nested data: `low:{gain,freq}`, `mid:{gain,freq,q}`, `high:{gain,freq}`. | `FIELDS` in `src/fx-chains-dom.js` maps `effect.field`, one level deep. | Flat fields (`lowGain`, `lowFreq` ...), so reading and writing the controls needs no new code. |
| 4 | The curve is drawn from `getFrequencyResponse` of the three filters. | That needs a running audio context, and it cannot draw a Fit suggestion that is not applied yet. | A pure maths module draws every curve. The browser smoke checks it against `getFrequencyResponse`. |
| 5 | Analysers with `fftSize 2048`. | At 48 kHz one bin is 23.4 Hz. The 1/3-octave bands at 20, 31.5, 40 and 80 Hz get no bin, which is where a kick sits. | `fftSize 8192`, bands from 31.5 Hz to 16 kHz, and a band with no bin takes the nearest one. |
| 6 | Analysers are added and removed “the same way the meter taps are”, through a mono merger. | Meter taps are connected once at start-up. The on-demand pattern is `createOutputProbe()` in `src/create-residfp-audio.js`. An `AnalyserNode` mixes to mono itself. | `createEqProbe()` in the same shape, no merger. |
| 7 | Gain faders have a centre detent at 0. | `mountFader` has no detent. A double-tap resets to `defaultValue`. | Gain faders pass `defaultValue: 0`. |
| 8 | The EQ follows the dynamics: it sits right before whichever of the compressor and limiter comes first, as a pinned chip. `FX_EFFECTS` stays at five names. | Edward, 2026-12-23: “It should not follow or have special rules. By default it should be placed before the compressor.” | `'eq'` is a sixth name in `FX_EFFECTS` and in every saved order. Its chip drags like the others. No pin. |
| 9 | Bypass, Diagnostics and Effects cost are not mentioned. | `bypassFxChains`, `fxChainActive`, `fxChainLatencyMs`, `fxDiagnostics` and `partCases` all loop over `FX_EFFECTS` or the order. | With `'eq'` in that list they cover the EQ with no new code. Step E4 names the places that still need a line. |
| 10 | Tests in `test/ui2-page-fx*.test.js`; an offline render compares EQ on at 0 dB with EQ off. | The file is `test/ui2-fx.test.js`. Node tests run on a fake audio context with no rendering. One test requires every `#fxPanel` control to have a place on the page. | Correct file names. E2 updates the placement test. Flat response is proven by the curve maths. |
| 11 | Written before the input trim (#466) and the Drums trim (#468). | Each chain now starts with a trim and a PRE-FX meter. The band’s side tab is 128 px wide. | Diagram, widths and analyser levels follow today’s layout. |
| 12 | Fit reads the signal before the EQ on both chains. | The EQ can now sit anywhere in a chain, and a compressor after it changes the level. | Fit and the overlay read each chain’s output (`toOutput` in the bus), the sound you hear. Fit takes the target’s own EQ curve back off with the curve maths. |
| 13 | Slices Q0 to Q6. The shared pop-up (Q3b) comes after the EQ section that uses it (Q3). |  | E0 (done) and eleven steps, E1 to E11. The shared pop-up (E5) comes before the EQ pop-up (E6). |
| 14 | Older notes plan a rollout behind `?ui=2`. | The redesigned interface is the only one (`src/ui-version.js`). | No flag. |
| 15 | The four Hz and Q faders live in the pop-up. | The controls are the store: `readFxChainsDom` looks every native input up by id. | The pop-up’s body stays in the page while it is closed, so the four inputs never leave the document. |
| 16 | Q3b lists the close buttons to change. | `index.html` also has `#chordSettingsClose` (class `ss-picker__close`) and the four library dialogs’ close buttons (`#presetClose`, `#drumKitClose`, `#gameSequenceClose`, `#drumGrooveClose`), which the list leaves out. The keyboard drawer has no close button: `.ss-drawer__close` in `src/ui2/components.css` is a rule nothing uses, and the drawer hides with `#keyboardToggle`. | E5 covers every close button in the app, Preferences included, and leaves the drawer alone (Edward, 2026-12-24). |
| 17 | The EQ section is about as wide as DIST. | Six sections then share a band’s row. From the CSS, each fader in the row goes from about 38 to about 30 units wide. | Kept as chosen. E4 checks it on the iPad. |
| 18 | Each band’s gain runs from -15 to +12 dB. | Edward, 2026-12-23: -12 to +12 dB. | -12 to +12 dB, in steps of 0.5, in the Fields table, the constants and the sixteen inputs. |
| 19 | Fit never boosts. Its cuts are capped at 6 dB, and 3 dB on the high band. | Edward, 2026-12-23: cuts and small boosts. | The same cuts, plus at most one boost of +1.5 to +3 dB where the other chain leaves room, only together with a cut. |

## Design: data and saved keys

The EQ is a sixth effect in a chain. Its settings are one more object in the chain, with eight flat fields, and its name `'eq'` is in the chain’s order with the other five.

### Fields (`src/fx-eq.js`, new)

| Field | Type | Range | Step | Default | Filter |
| --- | --- | --- | --- | --- | --- |
| `enabled` | boolean |  |  | `false` |  |
| `lowGain` | number, dB | -12 to +12 | 0.5 | 0 | `lowshelf` |
| `lowFreq` | number, Hz | 30 to 600 | 1 | 120 | `lowshelf` |
| `midGain` | number, dB | -12 to +12 | 0.5 | 0 | `peaking` |
| `midFreq` | number, Hz | 120 to 10 000 | 10 | 1000 | `peaking` |
| `midQ` | number | 0.3 to 8 | 0.1 | 1 | `peaking` |
| `highGain` | number, dB | -12 to +12 | 0.5 | 0 | `highshelf` |
| `highFreq` | number, Hz | 1500 to 16 000 | 100 | 6000 | `highshelf` |

The gain range is -12 to +12 dB (Edward, 2026-12-23). The low and high frequency ranges overlap the mid range on purpose, so the mid band can reach any clash.

```js
export const EQ_GAIN_DB ={min:-12, max:12,    step:0.5, default:0};
export const EQ_LOW_HZ  ={min:30,  max:600,   step:1,   default:120};
export const EQ_MID_HZ  ={min:120, max:10000, step:10,  default:1000};
export const EQ_HIGH_HZ ={min:1500,max:16000, step:100, default:6000};
export const EQ_MID_Q   ={min:0.3, max:8,     step:0.1, default:1};
export const EQ_BANDS=Object.freeze(['low','mid','high']);
export const EQ_SMOOTH_SECONDS=0.015;
/** {enabled:false,lowGain:0,lowFreq:120,midGain:0,midFreq:1000,midQ:1,highGain:0,highFreq:6000} */
export function defaultFxEq();
/** Missing value or field: its default. Not an object: TypeError. A number that is not finite or out of range: RangeError. No rounding. */
export function validateFxEq(value);
```

### Changes in `src/fx-chains.js`

| Function or constant | Change | Step |
| --- | --- | --- |
| `defaultFxChain()` | Adds `eq: defaultFxEq()`. | E1 |
| `validateFxChain(value, defaultTrim)` | Returns `eq: validateFxEq(chain.eq)` with the other fields. | E1 |
| `migrateMasterFx(value)` | The `chain` object it builds gains `eq: defaultFxEq()`, so every chain it returns has one. | E1 |
| `FX_EFFECT_LATENCY_MS` | Gains `eq: 0`. | E1 |
| `FX_EFFECTS`, `DEFAULT_FX_ORDER` | `['distortion','phaser','delay','eq','compressor','limiter']`. | E4 |
| `validateFxOrder(order)` | Six names, each once. A five-name order from before the EQ is accepted and gets `'eq'` right before `'compressor'`. The code is below. | E4 |
| `fxSignalPath(order)` | No code change. The default path becomes `['distortion','phaser','delay','dc','eq','compressor','limiter']`. | E4 |
| `bypassFxChains`, `fxChainActive`, `fxChainLatencyMs`, `placeFxEffect`, `moveFxEffect` | No code change: each loops over `FX_EFFECTS` or the order. Update the comments that say “five” and “0–4”. | E4 |
| `validateMasterStage` | Unchanged. The master stage has no EQ. |  |

```js
/** The six effect names, each once, in the order they run. Missing: the default order. */
export function validateFxOrder(order){
 if(order===undefined||order===null)return [...DEFAULT_FX_ORDER];
 if(!Array.isArray(order))throw new RangeError('FX order must list the six effects');
 const next=[...order];
 // Saved before the EQ existed (five names): the EQ goes right before the compressor, its default place.
 if(next.length===FX_EFFECTS.length-1&&!next.includes('eq')&&next.includes('compressor'))next.splice(next.indexOf('compressor'),0,'eq');
 if(next.length!==FX_EFFECTS.length)throw new RangeError('FX order must list the six effects');
 for(const name of FX_EFFECTS)if(!next.includes(name))throw new RangeError('FX order must list each effect once');
 return next;
}
```

The five-name rule runs once, when an older file loads. After that the EQ stays where the order puts it, and nothing moves it but a drag.

### Saved keys

| Where | Key | Notes |
| --- | --- | --- |
| Preset (schema v8, no bump) | `sound.fx.synth.eq` | Written with the preset’s effects part. |
| Preset saved with drums | `sound.fx.drums.eq` | Travels with the Drums chain, as today. |
| User kit (v1, no bump) | `fx.eq` | Every kit save writes the Drums chain. |
| Groove (v1, no bump) | `drumFx.eq` | Every groove save writes the Drums chain. |
| Drafts | Inside the stored preset, kit or groove | No change to `src/drafts.js`. |
| localStorage | No new keys |  |

The chain’s `order` is saved next to `eq` in each of these places (`sound.fx.synth.order`, `sound.fx.drums.order`, `fx.order`, `drumFx.order`). From step E4 it holds six names.

- **An older file in the new build:** it has no `eq` and five names in its order. It loads with the EQ off, right before its compressor, and sounds as before.
- **A new file in an older build:** a build from before E4 refuses a six-name order. This matters only when an older preview build opens data that a newer build saved. See Risks.

### Controls in `#fxNatives` (`index.html`)

Sixteen hidden native inputs hold the two EQs, as they hold every other effect. Synth ids start `fx`, Drums ids start `fxDrums`. They are added in step E2.

In step E4 the two order inputs, `#fxSynthOrder` and `#fxDrumsOrder`, get the starting value `distortion,phaser,delay,eq,compressor,limiter`.

| Id after the prefix | Type | min | max | step | value | `aria-label` (Synth; Drums says “Drums”) |
| --- | --- | --- | --- | --- | --- | --- |
| `EqEnabled` | checkbox |  |  |  | off | Synth EQ enabled |
| `EqLowGain` | range | -12 | 12 | 0.5 | 0 | Synth EQ low gain |
| `EqLowFreq` | range | 30 | 600 | 1 | 120 | Synth EQ low frequency |
| `EqMidGain` | range | -12 | 12 | 0.5 | 0 | Synth EQ mid gain |
| `EqMidFreq` | range | 120 | 10000 | 10 | 1000 | Synth EQ mid frequency |
| `EqMidQ` | range | 0.3 | 8 | 0.1 | 1 | Synth EQ mid Q |
| `EqHighGain` | range | -12 | 12 | 0.5 | 0 | Synth EQ high gain |
| `EqHighFreq` | range | 1500 | 16000 | 100 | 6000 | Synth EQ high frequency |

`src/fx-chains-dom.js` gets eight rows in `FIELDS`: `['eq','enabled','EqEnabled','check']`, then `['eq','lowGain','EqLowGain','number']` and so on. Nothing else in that file changes:

- `readPart` builds `out.eq`, and `writeFxPartDom` writes `settings.eq[field]`.
- `fieldsOf('master')` already drops every effect but the compressor and limiter.
- `fxControlIds()` lists the ranges under `input` and the checkbox under `change`, so the `edited` handler in `src/sid-studio.js` sends the chains to the engine and marks the preset or kit.

`src/master-fx-format.js` gets a new `formatEqHertz(hz)` (`"850 Hz"`, `"1.25 kHz"`) and seven entries in `MASTER_FX_RANGE_FORMATS`: the three gains use `formatSignedDb`, the three frequencies `formatEqHertz`, and `fxEqMidQ` is `value => Number(value).toFixed(1)`.

## Design: audio

The EQ is browser audio nodes inside each chain’s bus, like the other effects. Nothing moves into a worklet, and the WASM is not rebuilt.

### How the EQ stage works (`createEqStage(context)` in `src/master-fx-bus.js`, new)

**Nodes.** Gains are made with the file’s `stereoGain(context)`, filters with `stereoProcessor(context.createBiquadFilter())`.

| Node | Kind | Starts at |
| --- | --- | --- |
| `input`, `output` | gain | 1 |
| `dry` | gain | 1 |
| `wet` | gain | 0 |
| `normal` | gain | 1 |
| `listenGain` | gain | 0 |
| `low` | biquad, `type='lowshelf'` | 120 Hz, 0 dB |
| `mid` | biquad, `type='peaking'` | 1000 Hz, 0 dB, Q 1 |
| `high` | biquad, `type='highshelf'` | 6000 Hz, 0 dB |
| `listenFilter` | biquad | set by `listen` |

**Fixed wires.** `input > dry > normal > output`. `low > mid > high > wet > normal`. `listenFilter > listenGain > output`.

**Switched wires.** Two links made with the file’s `linkOutput(output, destination)` helper: `feedEq = linkOutput(input, low)` and `feedListen = linkOutput(input, listenFilter)`. A filter chain that is not fed costs no processing, which is how the other effects idle (#418).

**`apply(eq)`**

1. `eq = validateFxEq(eq)`; `now = context.currentTime || 0`.
2. Glide the seven filter values: `low.frequency`, `low.gain`, `mid.frequency`, `mid.gain`, `mid.Q`, `high.frequency`, `high.gain`. The glide helper is `param.setTargetAtTime(value, now, EQ_SMOOTH_SECONDS)` when that method exists, else `param.setValueAtTime(value, now)`.
3. Switching on (`eq.enabled` and it was off): `clearTimeout(offTimer)`, `feedEq(true)`, glide `wet.gain` to 1 and `dry.gain` to 0 with a time constant of `EQ_SWITCH_SECONDS = 0.003` (settled in about 10 ms).
4. Switching off: glide `dry.gain` to 1 and `wet.gain` to 0, then `offTimer = setTimeout(() => feedEq(false), EQ_UNFEED_MS)` with `EQ_UNFEED_MS = 50`.
5. Where gains cannot glide (`setTargetAtTime` missing, as on the tests’ fake context), steps 3 and 4 switch at once with no timer. `setOrder` in the same file has the same rule.
6. If a band is being listened to, update `listenFilter` from the new values.

**`listen(band)`**, where `band` is `'low'`, `'mid'`, `'high'` or `null`:

| Band | `listenFilter.type` | Frequency | Q |
| --- | --- | --- | --- |
| `'low'` | `lowpass` | `lowFreq` | 0.707 |
| `'mid'` | `bandpass` | `midFreq` | `midQ` |
| `'high'` | `highpass` | `highFreq` | 0.707 |

- A band: set the filter, `feedListen(true)`, glide `normal.gain` to 0 and `listenGain.gain` to 1.
- `null`: glide `normal.gain` to 1 and `listenGain.gain` to 0, then unfeed after `EQ_UNFEED_MS`.
- Listen reads the stage’s input, so it works with the EQ switched off. It is never saved and never marks a preset or kit.

**Returns** `{input, output, low, mid, high, dry, wet, normal, listenFilter, listenGain, apply, listen, listening}`. `listening()` gives the current band or `null`.

### Into the bus (`createMasterFxBus`, same file)

- `const eq = createEqStage(context)`, and one more entry in the `stages` map: `eq: {in: eq.input, out: eq.output}`.
- `wire()` already walks `fxSignalPath(order)` and connects each stage’s `out` to the next stage’s `in`. It needs no change, and `setOrder` moves the EQ inside its 12 ms dip like any other effect.
- `apply(settings, bpm)` gains one line next to the other effects’ apply calls: `eq.apply(settings?.eq)`.
- The returned object gains `eq` (the stage) and `setEqListen: band => eq.listen(band)`.
- `toOutput` is already on the returned object. It carries everything the chain sends out, before the chain Level. The EQ probe reads it.
- `meterTaps` is unchanged, so the FX meters and `src/fx-levels.js` are untouched.
- All of this lands in step E4. Step E3 adds `createEqStage` alone.

### Into the engine (`src/create-residfp-audio.js`)

`chainSettings(chain)` spreads the validated chain, which carries `eq`. `applyChains` needs no change. Two methods are added to the object the module returns:

| Method | What it does | Step |
| --- | --- | --- |
| `setEqListen(chain, band)` | `chain` is `'synth'` (the `bus`) or `'drums'` (the `drumsBus`). Calls that bus’s `setEqListen(band)` and clears Listen on the other bus, so only one band is listened to at a time. | E9 |
| `createEqProbe()` | Makes two `AnalyserNode`s (`fftSize = 8192`, `smoothingTimeConstant = 0.8`) and connects one to each chain’s output: `bus.toOutput` and `drumsBus.toOutput`. Returns `{sampleRate, bins: 4096, read(name, floatArray), close()}`, where `name` is `'synth'` or `'drums'`. `read` calls `getFloatFrequencyData`. `close` disconnects both. It throws when the engine is closed, as `createOutputProbe()` does. | E8 |

Why the chain’s output and not the EQ’s own input and output: the EQ can sit anywhere in the chain, and what has to fit is the sound each chain sends to the mix. In the default order the two are nearly the same.

- Analyser values are in dB of the bus scale. Subtract `BUS_OUTPUT_GAIN_DB` (18, from `src/fx-chains.js`) to get dB of the engine’s full scale, as `preFxDb` in `src/fx-levels.js` does.
- `start(format)` in `src/sid-recorder.js` first calls `audio.setEqListen?.('synth', null)` and `audio.setEqListen?.('drums', null)`.

### What this does not touch

- **Step sequencing in the worklet:** the EQ is after the SID engine’s outputs, so moving sequencing into the worklet does not meet it.
- **Threaded render (Raiden):** the worker threads render the SID chips. The EQ runs on the browser’s audio thread after them, with or without threaded render.
- **Align chains:** the EQ adds 0 ms, so `fxAlignDelaysMs` is unchanged.
- **Split outputs:** the EQ is inside each bus, before the point where `src/output-layout.js` takes the Drums chain.

## Design: curve and Fit

Two pure modules, with no audio and no DOM, do the maths. Both run in `node --test`.

### Curve maths (`src/fx-eq-curve.js`, new)

```js
/** [b0,b1,b2,a0,a1,a2] for 'lowshelf' | 'peaking' | 'highshelf', as the Web Audio spec defines a BiquadFilterNode. */
export function biquadCoefficients(type, freq, gainDb, q, sampleRate);
/** Gain in dB of one biquad at `hz`. */
export function biquadGainDb(coefficients, hz, sampleRate);
/** The three bands added up, in dB, at each frequency. Ignores `enabled`: the caller decides whether to draw it. */
export function eqResponseDb(eq, frequencies, sampleRate);
/** `count` frequencies from `min` to `max`, an equal ratio apart. */
export function logFrequencies(count = 128, min = 20, max = 20000);
```

The formulas, with `A = 10^(gainDb/40)`, `w = 2*PI*freq/sampleRate`, `c = cos(w)`, `s = sin(w)`:

```
peaking    al = s / (2*q)
           b = [1 + al*A,  -2*c,  1 - al*A]
           a = [1 + al/A,  -2*c,  1 - al/A]

lowshelf   r = SQRT2 * s * sqrt(A)
           b0 =    A*((A+1) - (A-1)*c + r)
           b1 =  2*A*((A-1) - (A+1)*c)
           b2 =    A*((A+1) - (A-1)*c - r)
           a0 =       (A+1) + (A-1)*c + r
           a1 =   -2*((A-1) + (A+1)*c)
           a2 =       (A+1) + (A-1)*c - r

highshelf  r as for lowshelf
           b0 =    A*((A+1) + (A-1)*c + r)
           b1 = -2*A*((A-1) + (A+1)*c)
           b2 =    A*((A+1) + (A-1)*c - r)
           a0 =       (A+1) - (A-1)*c + r
           a1 =    2*((A-1) - (A+1)*c)
           a2 =       (A+1) - (A-1)*c - r

gain at hz, with t = 2*PI*hz/sampleRate:
  num = (b0 + b1*cos(t) + b2*cos(2t))^2 + (b1*sin(t) + b2*sin(2t))^2
  den = (a0 + a1*cos(t) + a2*cos(2t))^2 + (a1*sin(t) + a2*sin(2t))^2
  dB  = 10 * log10(num / den)
```

Test values, computed with these formulas at 48 kHz:

| Band | Setting | Frequency | Expected |
| --- | --- | --- | --- |
| peaking | 1000 Hz, -6 dB, Q 1 | 1000 Hz | -6.000 dB |
| peaking | 1000 Hz, -6 dB, Q 1 | 100 Hz | -0.065 dB |
| lowshelf | 120 Hz, +6 dB | 120 Hz | +3.000 dB |
| lowshelf | 120 Hz, +6 dB | 20 Hz | +5.995 dB |
| highshelf | 6000 Hz, -9 dB | 6000 Hz | -4.500 dB |
| any | 0 dB | any | 0.000 dB |

### Fit (`src/fx-eq-fit.js`, new)

Fit listens for 4 seconds while both groups play, then suggests settings for the chain whose FIT tab is open (the target) so it leaves room for the other chain. It only suggests. Nothing changes until APPLY.

```js
/** 28 one-third-octave centres: 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800,
 *  1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000. */
export const FIT_BANDS_HZ;
export const FIT_CAPTURE_MS = 4000, FIT_FRAME_MS = 50;   // 80 frames
export const FIT_PRESENT_DB = -50;                       // dB of engine full scale
export const FIT_MIN_FRAMES = 30;                        // 1.5 s with both chains playing
export const FIT_CLASH_WINDOW_DB = 18, FIT_YIELD_MARGIN_DB = 3;
export const FIT_MIN_CUT_DB = 3, FIT_MAX_CUT_DB = 6, FIT_MAX_HIGH_CUT_DB = 3;
export const FIT_ROOM_MARGIN_DB = 9;                     // the other chain is at least this far below the target
export const FIT_MIN_BOOST_DB = 1.5, FIT_MAX_BOOST_DB = 3;
/** One getFloatFrequencyData frame (dB per bin) as dB per band: the power sum of the bins from fc/2^(1/6) up to
 *  fc*2^(1/6). A band with no bin takes the bin nearest fc. */
export function bandLevels(frame, sampleRate, fftSize);
/** A frame's overall level in dB: 10*log10 of the summed bin powers. */
export function frameLevelDb(frame);
/** Power average of several frames' band levels, in dB per band. */
export function averageBands(frames);
/** Band levels with an EQ's curve taken back off: bands[i] - eqResponseDb(eq, [FIT_BANDS_HZ[i]], sampleRate)[0].
 *  Returns `bands` unchanged when eq.enabled is false. */
export function withoutEq(bands, eq, sampleRate);
/** {eq, reasons:[{band, hz, db}]} or {eq:null, reason:'quiet'|'no-clash'}. In a reason, db is negative for a cut
 *  and positive for a boost. */
export function suggestEqFit(target, other, currentEq);
```

**Capture (the FIT tab, step E10)**

1. Every 50 ms for 4 s, read both analysers of the EQ probe: `'synth'` and `'drums'`, each chain’s output.
2. A frame counts when both are above `FIT_PRESENT_DB` after subtracting `BUS_OUTPUT_GAIN_DB`.
3. Fewer than 30 counted frames: the result is `{eq:null, reason:'quiet'}` and the tab asks to play both and try again.
4. Otherwise `averageBands` over the counted frames gives one set of band levels per chain. Each has `BUS_OUTPUT_GAIN_DB` subtracted and its chain’s Level added, so the two are compared as you hear them.
5. The target’s own EQ is taken back off. When its EQ is on, `withoutEq(bands, currentEq, sampleRate)` subtracts `eqResponseDb(currentEq, FIT_BANDS_HZ, sampleRate)` band by band. `target` is then the chain as it would sound with a flat EQ. This is exact when nothing after the EQ reacts to level, and close when a compressor follows it.

**Rules in `suggestEqFit`** (cuts and small boosts: Edward, 2026-12-23)

| Rule | When it fires | What it sets |
| --- | --- | --- |
| Clash | `clash[b] = min(target[b], other[b])` minus the loudest band of either. A band clashes when `clash[b] >= -18` and `other[b] >= target[b] - 3`. | Marks bands for the Mid cut. |
| Mid cut | A band from 160 Hz to 5 kHz clashes. Take the one with the highest `clash`. | `midFreq` = that band’s centre. `midGain` = -3 dB at `clash` -18, down to -6 dB at `clash` 0. `midQ` by how many neighbouring bands also clash: 1 band 4.0, 2 bands 2.9, 3 bands 1.4, more 1.0. |
| Low cut | Below 160 Hz the other chain has at least 3 dB more power than the target, and the target is above -60 dB there. | `lowGain` = -3 dB at a 3 dB difference, down to -6 dB at 12 dB or more. `lowFreq` = twice the centre of the other chain’s loudest band below 160 Hz, so the full cut lands on that band. |
| High cut | The same test above 5 kHz. | `highGain` = -1.5 to -3 dB. `highFreq` = half the centre of the other chain’s loudest band above 5 kHz. |
| Room | `room[b] = target[b] - other[b]`. A band has room when `room[b] >= 9` and `target[b]` is within 18 dB of the target’s loudest band. | Marks bands for the Boost. |
| Boost | At least one cut fired. Look only at the EQ bands that got no cut, each with its region: low (below 160 Hz), mid (160 Hz to 5 kHz), high (above 5 kHz). Take the one whose region holds the band with the most `room`. | That EQ band’s gain = +1.5 dB at `room` 9, up to +3 dB at `room` 18 or more. Mid: `midFreq` = the room band’s centre, `midQ` = 1.0. Low: `lowFreq` = twice the centre of the target’s loudest band below 160 Hz. High: `highFreq` = half the centre of the target’s loudest band above 5 kHz. |
| Nothing | No cut fired. | `{eq:null, reason:'no-clash'}`. |

**Two limits on boosts, as starting rules.** There is at most one boost in a suggestion, and none without a cut. Room alone, with no clash, suggests nothing.

- The result is `{...currentEq, enabled:true}` with the changed fields. A band with no reason keeps its current values.
- Every value is clamped to its range, snapped to its step, and must pass `validateFxEq`. No gain that Fit sets is below -6 or above +3. A band with no reason keeps whatever gain it had.
- `reasons` are data, such as `{band:'mid', hz:2500, db:-4}`. The page turns them into text from one message table.
- The numbers above are starting values. Step E10 tunes them against factory grooves and patches, by ear.

**Apply, Undo, Cancel**

- On the FIT tab the suggestion is drawn as a dashed red curve over the current one (`eqResponseDb` of the suggested `eq`), with its reasons listed.
- **Apply** writes the changed fields to that chain’s EQ controls with `setControlValue(node, value, {emitChange:false})`, then dispatches one `change` event on the chain’s `EqEnabled` checkbox. The `edited` handler sends the chains to the engine and marks the preset or kit.
- **Undo** writes back the `eq` held from before Apply, the same way. It stays available until the next edit of that chain’s EQ.
- **Cancel** discards the suggestion.

## Design: FX page

The art boards settled the layout on 2026-12-22: boards D and G to J on the SID Studio v2 design canvas (https://claude.ai/artifact/7FysQijcEmBpeNjGHBi8Sa). The EQ is a compact section in each chain’s band row, with Hz, Q and Fit in a pop-up.

The boards showed the EQ chip with a pin mark until 2026-12-24, when it was taken off. The chip has no pin and drags like the other five.

### The room the FX page has

Widths from `src/ui2/pages.css`, in the design’s units (1 unit is 1 px at 1366 x 1024; the page scales as a whole). They are worked out from the CSS, not measured on a device.

| Part | Width |
| --- | --- |
| FX page inside its padding | 1350 |
| Master band, at the right | 260 |
| Synth band or Drums band | 1082 |
| Side tab in a band (name, Trim, PRE-FX meter) | 128 |
| The five effect sections together, today | about 914 |
| One fader today | about 38 |
| The six sections together, with the EQ (one more gap) | about 908 |
| The EQ section, as wide as Dist (not built: see E4) | about 180 |
| One fader with the EQ in the row (planned) | about 30 |
| One fader as built in E4, without the Dist, Phaser and Delay meters | 34 |

### Lane (`src/ui2/page-fx.js`)

- The Synth and Drums lanes show six chips. In the default order: Dist, Phaser, Delay, EQ, Comp, Limiter.
- The EQ chip is made by the same loop as the other five in `mountFxPage`: a proxy checkbox for `#fxEqEnabled` or `#fxDrumsEqEnabled`, `mountLedToggle`, the class `is-movable`, `dragToReorder`, and Alt+Left and Alt+Right from the keyboard.
- Every lane has six slots, so the Master lane’s two chips stay as wide as the others.
- There is no pin class, no pin mark and no special case in `dragToReorder`.

### EQ section in a band (board G)

It sits in signal order with the other sections and moves with its chip. Top to bottom:

| Part | What it is | Step |
| --- | --- | --- |
| Header | The title EQ, the ADVANCED button and the help button. | E4, E6 |
| Mini curve | 150 x 44, display only. The EQ’s curve with one dot per band, over this chain’s spectrum, with the other chain’s spectrum dimmed behind it. | E7, E8 |
| Band labels | LOW, MID and HIGH. Real buttons: press and hold to Listen. | E9 |
| Gain faders | Three vertical faders, as tall as the other effects’ faders. A double-tap returns a band to 0. | E4 |

The section spec, in `src/ui2/fx-logic.js`:

```js
export const FX_EQ_SECTION = Object.freeze({key:'eq', title:'EQ', short:'EQ', enabledId:'EqEnabled', meter:false, top:[],
 faders:[{id:'EqLowGain',label:'Low',defaultValue:0},{id:'EqMidGain',label:'Mid',defaultValue:0},
  {id:'EqHighGain',label:'High',defaultValue:0}],
 advanced:[{id:'EqLowFreq',label:'Low Hz',band:'low',curve:'log'},{id:'EqMidFreq',label:'Mid Hz',band:'mid',curve:'log'},
  {id:'EqMidQ',label:'Mid Q',band:'mid',curve:'log'},{id:'EqHighFreq',label:'High Hz',band:'high',curve:'log'}]});
```

- Step E2 exports it. Step E4 puts it into `FX_SECTIONS` between the delay and the compressor, so `FX_SECTIONS.map(s => s.key)` still equals `FX_EFFECTS`, which a test asserts.
- `meter:false` tells the page to make no level meter for this section.
- `advanced` lists the four faders that live in the pop-up.

### ADVANCED pop-up (boards I and J)

- **Opening:** the ADVANCED button opens it with the shared pop-up of step E5, `openPopup({anchor, title, tabs, body, onClose})`. It is black, like every pop-up. The title is “Synth EQ · Advanced” or “Drums EQ · Advanced”.
- **BANDS tab:** a large curve (330 x 180) with the spectra, and four vertical faders: LOW Hz, MID Hz, MID Q and HIGH Hz, each group under its band label. Hold a band label to Listen here too. Gain stays on the panel.
  - **Changed 2026-12-25 (Edward):** Gain is here as well, first in each band group, because setting a band meant going back and forth to the panel. The real `#fx…Gain` ranges stay on the panel; the pop-up's faders are twins that write to them (`mountTwinFader` in `src/ui2/fx-eq-view.js`). 
  - **Changed 2026-12-25 (Edward): the dots of the large curve can be dragged**, sideways for Hz and up and down for Gain (`mountEqDots`). For that, each dot in the large curve sits at its band's own Gain, not on the summed curve; in the mini curve the dots stay on the curve. Only on BANDS.
  - **Changed 2026-12-25 (Edward): Low Q and High Q**, 0.3 to 2, default 0.7. A `BiquadFilterNode` shelf ignores its Q, so each shelf is followed by two `peaking` nodes that turn it into exactly the shelf with that Q (`shelfQBells` in `src/fx-eq-curve.js` has the maths). At the default both are flat, and an EQ saved before this has no `lowQ` or `highQ` and sounds the same. An older build that loads a newer file ignores the two fields. At +12 dB a Q of 2 goes 4.6 dB past the gain and dips 4.6 dB on the other side. When Fit suggests a shelf it sets that shelf's Q to the default.
  - The curve and the pop-up's body are 475 wide for the nine faders.
- **FIT tab:** the large curve with the suggestion as a dashed red line, LISTEN AGAIN (4 s), the reasons, APPLY and CANCEL. After APPLY, UNDO until the next edit.
- **Placement (Edward, 2026-12-22):** anchored to the EQ section, opening downward. It must never extend past the bottom or any other edge of the app’s viewport. After layout it is measured against the v2 shell’s scaled viewport, not `window`, and shifted up, then left or right, until it fits. If it cannot fit, it goes to the top of the viewport and its body scrolls, while the tabs and the close button stay visible. It is placed again on resize, on orientation change and when the keyboard drawer goes Slim or Full. The Drums EQ, the lowest one, is the case to test.
- **Closing:** the shared close button, Escape, or a tap outside. Focus returns to ADVANCED.
- **The four inputs never leave the page.** The app reads every native input by id from the document. The pop-up’s body is built once when the page mounts and waits in a hidden holder inside the EQ section. Opening moves it into the pop-up, and `onClose` moves it back.

### Curves (`src/ui2/fx-eq-view.js`, new)

- Each curve is a `<canvas>` with `role="img"` and a label that names the chain. Log axis from 20 Hz to 20 kHz, and 3 dB beyond the gain range above and below.
- The curve is `eqResponseDb(eq, logFrequencies(128), sampleRate)`. `sampleRate` is the engine’s, or 48000 before audio has started.
- One dot per band, at the band’s Hz on the curve. The dots are display only. Nothing on a curve can be dragged.
- Colours come from the tokens: `--drum-kick` for Synth, `--drum-snare` for Drums, `--tick` for the grid.

### Spectrum overlay

- This chain’s output spectrum is drawn filled in the chain’s colour, with the other chain’s output spectrum as a dimmed line behind it. Each has `BUS_OUTPUT_GAIN_DB` subtracted and its chain Level added.
- One `createEqProbe()` is made when a curve becomes visible, and closed when none is.
- Drawing runs from `requestAnimationFrame` at 30 frames a second at most, only while `#workspace` has `data-tab="fx"`, the document is not hidden and `visualPaused()` is false. It is wrapped in `timeVisualWork('eqView', ...)` so Diagnostics shows its cost. With reduced motion it redraws 4 times a second.

### Listen

- Press and hold LOW, MID or HIGH. It ends on release, on pointer cancel, when the button loses focus, when the page or tab changes, when the pop-up closes and when the document is hidden. It does not latch.
- Keyboard: focus the label and hold Space. The button has `aria-pressed` set to true while held.

### Rejected on the art boards

- Horizontal Hz and Q sliders on the panel: too short. They moved to the pop-up.
- Knobs (board E): the design system has no knob.
- Frequency set only by dragging curve dots (board F): hard to set exactly, and not discoverable.

### Help and text

- Two entries in `src/ui-help-content.js`: `fx-eq` and `fx-eq-fit`. Help holds text only, never a control.
- All of the view’s strings sit in one table at the top of `src/ui2/fx-eq-view.js`, with named placeholders for numbers.
- CSS classes come from the design system: `ss-pop` for the pop-up, `ss-close` for the close button and `ss-eq__*` for the Chain EQ. Step E5 copies their rules into the app.

## Steps

E0, the art board, is done. Twelve steps are left, E1 to E11 and E5b, one pull request each. Every step leaves `npm test` and `npm run lint` passing and the app working.

### Rules for every step

- **Check `main` first.** Other chats merge into this repository. Fetch `main` and re-read the files the step names before changing them. This plan was checked against commit `e34cdae` (v0.170.4).
- **Branch and title.** One branch per step. `feat:` titles bump the minor version. After the commit run `node scripts/sync-package-version.mjs` and commit the result as `chore: sync package version`.
- **Commits.** As Ed Finkler (coj@funkatron.com), with no agent attribution in commits or pull request text.
- **Tests.** No assertions on labels, help text or status wording. No sleeps.
- **Pull request text.** A checklist that separates automated checks from listening checks on the iPad and on Raiden. Preview builds only when asked. Merge only on Edward’s OK.
- **No WASM rebuild** in any step.

### E0. Art board (design): done

- **Done 2026-12-22**, in another chat. Edward chose the compact section (board D), then moved Hz and Q into the ADVANCED pop-up shared with Fit (boards G to J), with Listen by holding a band label.
- **Canvas updated 2026-12-24,** on Edward’s word: the pin mark is off the EQ chip on every board, and the note now says the chip drags like the other five.

### E1. EQ data (`feat:`)

- **Files:** `src/fx-eq.js` (new), `src/fx-chains.js` (changed), `test/fx-eq.test.js` (new), `test/fx-chains.test.js`, `test/drum-kits.test.js`, `test/preset-library.test.js` (changed).
- **Calls:** everything in “Fields”, and the rows marked E1 in “Changes in `src/fx-chains.js`”. `FX_EFFECTS` and `validateFxOrder` are not touched in this step.
- **Data flow:** none reaches the audio or the page yet. `validateFxChain` now returns `eq`, and the bus ignores it until E4.
- **Saved keys:** presets, kits and grooves saved from here on carry `eq` at its defaults. Orders still have five names.
- **Tests:**
  - `defaultFxEq()` equals the Fields table. `validateFxEq(undefined)` and `validateFxEq({})` return it.
  - For each number field: min and max are accepted; one step below min and one step above max throw `RangeError`; `NaN` and a string throw.
  - `validateFxChain({}).eq` is the default. `validateFxChain({eq:{enabled:true, midGain:-6}}).eq` keeps both and defaults the rest.
  - `migrateMasterFx(null).synth.eq` is the default.
  - `FX_EFFECT_LATENCY_MS.eq` is 0.
  - In `test/drum-kits.test.js` and `test/preset-library.test.js`: a kit with `fx.eq` and a preset with `sound.fx.synth.eq` come back unchanged from `validateKitDefinition` and `validatePresetSettings`.
- **Done when:** `node --test test/fx-eq.test.js test/fx-chains.test.js test/drum-kits.test.js test/preset-library.test.js` passes, then `npm test` and `npm run lint`.

### E2. EQ controls in the store (`feat:`)

- **Files:** `index.html`, `src/fx-chains-dom.js`, `src/master-fx-format.js`, `src/ui2/fx-logic.js`, `test/ui2-fx.test.js` (all changed).
- **Calls:** the 16 inputs, the eight `FIELDS` rows and the formats from “Controls in `#fxNatives`”. `FX_EQ_SECTION` from “Design: FX page”, exported but not yet in `FX_SECTIONS`. In `index.html` the eight Synth inputs go after `fxLimiterRelease`, and the eight Drums inputs after `fxDrumsLimiterRelease`.
- **Data flow:** native input, then `readFxChainsDom($)`, then `readPageState('fx-chains', ...)` (validates), then `sendFxToAudio` and `audio.setFxChains(chains, bpm)`. The same read feeds `snapshotPresetSettings` and `currentDrumsFx()`, so presets, kits and grooves save what the controls hold.
- **Saved keys:** the `eq` keys in the Saved keys table now hold real values.
- **Tests (`test/ui2-fx.test.js`):**
  - In “every #fxPanel control belongs to a chain, a lane or Bypass, and is named”: for the Synth and Drums chains add `chain.prefix + FX_EQ_SECTION.enabledId`, and `chain.prefix + item.id` for every item in `faders` and in `advanced`, to `placed`.
  - In “controls and chains”: set `next.synth.eq = {enabled:true, lowGain:-3, lowFreq:90, midGain:-4.5, midFreq:2500, midQ:2.5, highGain:1.5, highFreq:8000}`, write it with `writeFxPartDom`, and read the same back.
  - `$('fxMasterEqEnabled')` is undefined.
  - `MASTER_FX_RANGE_FORMATS['fx' + item.id]` is a function for every item in `faders` and in `advanced`.
- **Done when:** `npm test` and `npm run lint` pass. In a browser console, `const on = document.getElementById('fxEqEnabled'); on.checked = true; on.dispatchEvent(new Event('change', {bubbles:true}))` marks the preset as changed. Saving that preset and loading it back leaves `fxEqEnabled` checked. The sound has not changed yet.

### E3. EQ stage (`feat:`)

- **Files:** `src/master-fx-bus.js`, `test/master-fx-bus.test.js` (both changed).
- **Calls:** `export function createEqStage(context)`, whole, with `apply`, `listen` and `listening`, from “How the EQ stage works”. `createMasterFxBus` is not changed in this step, so nothing calls the stage yet.
- **Data flow:** none in the app. The tests drive the stage directly.
- **Tests (on the file’s fake context), with `const eq = createEqStage(context)`:**
  - New: `eq.input` connects to `eq.dry` and not to `eq.low`. `dry.gain.value` is 1 and `wet.gain.value` is 0.
  - After `eq.apply({enabled:true, midGain:-6, midFreq:2500, midQ:2})`: `eq.input` connects to `eq.low`. The types are `lowshelf`, `peaking`, `highshelf`. `mid.gain.value` is -6, `mid.frequency.value` 2500, `mid.Q.value` 2. `wet` is 1 and `dry` is 0.
  - After `eq.apply({enabled:false})`: `eq.input` no longer connects to `eq.low`, and `dry` is 1.
  - `eq.apply(undefined)` leaves the stage off.
  - With a fake whose params record `setTargetAtTime`, `apply` calls it with the time constant `EQ_SMOOTH_SECONDS`.
  - `eq.listen('mid')`: `eq.input` connects to `listenFilter`, its type is `bandpass`, `normal` is 0, `listenGain` is 1 and `eq.listening()` is `'mid'`. `eq.listen(null)` puts back `normal` 1 and `listenGain` 0.
- **Done when:** `npm test` and `npm run lint` pass. Nothing audible changes.

### E4. The EQ joins the chain (`feat:`)

This is the step where the EQ becomes the sixth effect: in the order, in the audio, in the lanes and in the bands.

**Built 2026-12-24, with one change to the page (Edward).** With six sections in a row the faders came out 28 wide and their names ran into each other. Edward’s decision: Dist, Phaser and Delay lose their level meter (Comp and Limiter keep theirs), and the room goes to the faders, which are the same width in every section of the Synth and Drums bands. What was built instead of the `flex-grow:6` rule below:

- `src/ui2/fx-logic.js`: the distortion, phaser and delay entries of `FX_SECTIONS` have `meter:false`, like the EQ.
- `src/ui2/page-fx.js`: each section gets the custom property `--fx-faders` (its number of faders) and the class `has-meter` when it has a meter. The inline `flex-grow` is gone.
- `src/ui2/pages.css`: `.ss-fx-sec{flex:var(--fx-faders,1) 1 calc(18 * var(--u))}`, and 40 for `.has-meter`. So a section is as wide as its faders need and every fader is the same width: 34 at 1366 x 1024, measured in headless Chrome (it was 28 to 37 before).
- Three sections are a little wider than their faders need. Phaser is 8 wider and Delay 18, so the Mode list shows “Flanger” and the Rate list “1/16D” whole. Comp is 20 wider, with its faders 8 apart, because “Thresh” and “Makeup” are wider than a fader.
- Stereo and Sync are the small switch, lamp over name (Edward chose to shrink the switch).
- The EQ section is as wide as its three faders (about 120), not as wide as Dist. The mini curve of E7 is 150 wide on board G, so E7 has to size the curve to the section or widen the section.
- The FX meter worklet still measures the taps after Dist, Phaser and Delay. Nothing on the page shows them now. Removing those taps is a possible follow-up; it would change `FX_METER_TAPS` and the worklet’s inputs.
- Not checked in this step: `node scripts/ui2-a11y-audit.mjs`, WebKit, and the iPad.

- **Needs:** E1, E2 and E3.
- **Files:** `src/fx-chains.js`, `src/master-fx-bus.js`, `src/fx-probe.js`, `index.html`, `src/ui2/fx-logic.js`, `src/ui2/page-fx.js`, `src/ui2/pages.css`, `src/ui-help-content.js`; `test/fx-chains.test.js`, `test/master-fx-bus.test.js`, `test/fx-probe.test.js`, `test/diagnostic-context.test.js`, `test/ui2-fx.test.js`; `docs/ipad-ui2-qa.md`, `agents/ui2-control-inventory.md`.
- **Calls, data (`src/fx-chains.js`, `index.html`):** the rows marked E4 in “Changes in `src/fx-chains.js`”, with `validateFxOrder` as written there. The starting value of `#fxSynthOrder` and `#fxDrumsOrder` becomes `distortion,phaser,delay,eq,compressor,limiter`.
- **Calls, audio (`src/master-fx-bus.js`):** the list in “Into the bus”.
- **Calls, Effects cost (`src/fx-probe.js`):**
  - `export const PROBE_EQ = Object.freeze({enabled:true, lowGain:-6, lowFreq:120, midGain:-6, midFreq:1000, midQ:1, highGain:3, highFreq:6000})`.
  - In `probeSettings`, before the line that sets `fx[name].enabled`: `if(name==='eq'){fx.eq={...PROBE_EQ};continue}`.
  - `FX_PROBE_CASES` gains `{id:'eq', label:'EQ', effects:['eq']}` after the Limiter row. The `effects` lists of the `all` and `full` rows gain `'eq'`.
  - `EFFECT_LABELS` gains `eq:'EQ'`.
  - In `setupChains('all')`, after the loop: `synth.eq={...PROBE_EQ}` and `drums.eq={...PROBE_EQ}`.
  - `partCases`, `setupLatencyMs` and `keepOnly` need no change. `buildGraph` hands the whole object to `bus.apply` (`bus.apply(probeSettings(probeCase.effects),120)`), so it needs no change either.
- **Calls, page:**
  - `src/ui2/fx-logic.js`: `FX_SECTIONS` gains `FX_EQ_SECTION` between the delay and the compressor entries. The `effects` lists of the Synth and Drums entries in `FX_CHAINS` gain `'eq'` before `'compressor'`. The Master entry is unchanged.
  - `src/ui2/page-fx.js`, in `showOrder`: the loop bound 5 becomes `FX_EFFECTS.length` (import it from `../fx-chains.js`).
  - `src/ui2/page-fx.js`, in the band loop: make the meter only when `spec.meter !== false`, and pass `defaultValue: f.defaultValue ?? null` to `mountFader`.
  - `src/ui2/page-fx.js`, in `onFxLevels`: skip a section that has no meter (`if(!state.meter)continue`).
  - `src/ui2/pages.css`, next to the delay rule: `.ss-fx-band:not(.ss-fx-band--master) .ss-fx-sec--eq{flex-grow:6 !important}`, so the section is as wide as Dist.
  - `src/ui-help-content.js`: an `fx-eq` entry with `relatedTab:'fx'`.
- **Data flow:** a gain fader drag, then the native range’s `input` event, then `edited` in `src/sid-studio.js`, then `publishFxFromDom()`, then `audio.setFxChains(chains, bpm)`, `applyChains`, `bus.apply(chainSettings(synth), bpm)` and `eq.apply(settings.eq)`. A chip drag goes through `moveEffect`, the order input’s `change` event and the same path to `setOrder`.
- **Saved keys:** orders saved from here on have six names.
- **Tests (`test/fx-chains.test.js`):**
  - `FX_EFFECTS` has six names with `'eq'` fourth. `validateFxOrder(undefined)` returns them.
  - `validateFxOrder(['distortion','phaser','delay','compressor','limiter'])` returns the default six.
  - `validateFxOrder(['compressor','delay','distortion','limiter','phaser'])` returns `['eq','compressor','delay','distortion','limiter','phaser']`.
  - It throws for six names with one twice, and still throws for `['delay','delay','phaser','compressor','limiter']`.
  - `fxSignalPath()` is `['distortion','phaser','delay','dc','eq','compressor','limiter']`.
  - `fxSignalPath(['eq','distortion','phaser','delay','compressor','limiter'])` is `['eq','distortion','phaser','delay','dc','compressor','limiter']`.
  - `placeFxEffect(DEFAULT_FX_ORDER,'eq',0)` puts `'eq'` first. `moveFxEffect(DEFAULT_FX_ORDER,'eq',1)` is `['distortion','phaser','delay','compressor','eq','limiter']`.
  - `bypassFxChains` returns `eq.enabled === false` on both chains, keeps `midGain`, and does not change its input.
  - `fxChainActive` is true for a chain with only the EQ on. `fxChainLatencyMs` of that chain is 0.
  - Update the five-name arrays the existing tests of `moveFxEffect`, `fxSignalPath` and “the input is not changed” expect.
- **Tests (other files):**
  - `test/diagnostic-context.test.js`: `fxDiagnostics(...).synth.on` includes `'eq'` when the Synth EQ is on, and `.effects` has six names.
  - `test/master-fx-bus.test.js`: in the default order the delay’s output reaches `bus.eq.input` through the DC blocker, and `bus.eq.output` connects to `compIn` (extend the existing order test). With `'eq'` first in the order, `chainIn` connects to `bus.eq.input`. After `bus.apply({eq:{enabled:true, midGain:-6}})`, `bus.eq.mid.gain.value` is -6. After `bus.setEqListen('mid')`, `bus.eq.listening()` is `'mid'`.
  - `test/fx-probe.test.js`: the case list has an `eq` row; `probeSettings(['eq']).eq.enabled` is true; `setupChains('all').synth.eq` equals `PROBE_EQ`; `partCases` lists the EQ when it is on.
  - `test/ui2-fx.test.js`: `fxChainSections(synth).map(s => s.key)` equals the six-name default order, and `FX_SECTIONS.map(s => s.key)` equals `FX_EFFECTS`. `fxDelayText(synth, {eq:true})` is `'0 ms'`.
- **Done when:**
  - The Synth and Drums lanes show an EQ chip between Delay and Comp. Dragging it to the first place makes the EQ first, and it stays first when Comp is dragged. Alt+Left and Alt+Right move it.
  - Each band has an EQ section with three gain faders, about as wide as Dist, and it moves with its chip.
  - In Chrome, hold a synth note with a drum groove running, switch the Synth EQ on and pull Mid down: the synth loses its middle and the drums do not change. Switching the EQ on and off while the note holds makes no click.
  - A Synth EQ edit marks the preset as changed. A Drums EQ survives this: save the kit under a new name, load a factory kit, load the saved kit.
  - A preset saved before this step loads with the EQ off, between Delay and Comp, and sounds as before.
  - Diagnostics, Effects cost, Measure effects shows an EQ row with 0.00 ms.
  - `node scripts/ui2-a11y-audit.mjs` reports nothing new.
  - On the iPad, with six sections in a band, the faders are still easy to grab.

### E5. Shared pop-up and close button (`fix:`)

**Built 2026-12-24.** Differences from the text below, each found while building:

- `src/ui2/components.css` is generated from `design/ui2/bundle.css` by `node scripts/sync-ui2-tokens.mjs`, so the new rules were added to the bundle only and the app file was regenerated.
- The close button is made by `createCloseButton(doc, name)` in `src/ui2/popup.js`; the four pop-up modules import it.
- The border is `var(--control-edge)` on the panel and `#6a625a` on black pop-ups, as planned. On an orange header (the pitch designer and Help) it is `var(--block-ink)`, and on the dark library dialogs it is the text colour at 45 %, because `--control-edge` does not show against either ground.
- In Preferences the button is `var(--prefs-target)` square (at least 40 px), like the other controls there.
- The chord picker’s close button is now named “Close chord settings” (it was “Close”).
- `openPopup` also takes `onTab` and `closeName`, and returns `tab()` and `element`.
- The viewport `place()` measures is the page’s `<main>` element.

Carried over from the earlier version of this plan (slice Q3b; Edward, 2026-12-22), with Edward’s answers of 2026-12-24. It does not need E1 to E4, so it can be built at any time before E6.

- **Files:** `src/ui2/popup.js` (new), `src/ui2/components.css`, `design/ui2/bundle.css`, `src/ui2/lfo-picker.js`, `src/ui2/pitch-sheet.js`, `src/ui2/drum-sheet.js`, `src/ui2/drums-trim-sheet.js` (the close button’s class and icon only), `index.html` (`#studioHelpClose`, `#chordSettingsClose`, `#presetClose`, `#drumKitClose`, `#gameSequenceClose`, `#drumGrooveClose`, `#preferencesClose`), `test/ui2-popup.test.js` (new), `scripts/browser-smoke.mjs`.
- **Calls, pop-up:**
  - `openPopup({anchor, title, tabs, body, onClose})` returns `{close, setTab, place}`. `tabs` is optional. It owns the header, the tabs (`role="tablist"`), the close button, Escape, the outside tap, the return of focus to `anchor`, and `place()`.
  - `placePopup({anchor, size, viewport})` is a pure function in the same file that returns `{left, top, maxHeight}`. `place()` measures the three rectangles and applies the result. The rule is in “ADVANCED pop-up”, under Placement.
  - `place()` runs on open, on resize, on orientation change and when the keyboard drawer goes Slim or Full.
  - Nothing uses `openPopup` yet in this step: the EQ’s ADVANCED pop-up is its first user (E6). The four existing pop-ups keep their own open, close and placement code until E5b.
- **Calls, close button:**
  - One class, `.ss-close`, in `src/ui2/components.css`: 44 by 44 units, a border of `var(--control-edge)`, `border-radius: var(--radius-3)`, a transparent background, `currentColor`, an inline SVG cross of 18 by 18 with `stroke-width: 2.4` and round caps, and a visible `:focus-visible` outline. On dark pop-ups the border is `#6a625a`.
  - **Every close button in the app gets it** (Edward, 2026-12-24): the LFO picker, the pitch designer, the drum sheet and the drums trim sheet (made in their `.js` files); and in `index.html` the help dialog (`#studioHelpClose`), the chord picker (`#chordSettingsClose`), the preset, kit, sequence and groove libraries (`#presetClose`, `#drumKitClose`, `#gameSequenceClose`, `#drumGrooveClose`) and Preferences (`#preferencesClose`, today a text button). Each keeps its id, its `aria-label` and its click handler. The old per-component close rules are removed.
  - **The keyboard drawer is left alone** (Edward, 2026-12-24). It has no close button: it hides with `#keyboardToggle`. The compact close (`.ss-close--compact`, 44 by 36) stays in the design system for a later use and is not copied into the app, so the app holds no unused rule for it.
  - The design system’s rules for `ss-pop`, `ss-close` and `ss-eq__*` are copied from its `components/bundle.css` into `design/ui2/bundle.css` and `src/ui2/components.css`.
- **Today on `main`:** `.ss-picker__close`, `.ss-pitchsheet__close` and `.ss-dsheet--pop .ss-dsheet__close` are 44 x 44 bare icons. `#studioHelpClose` is 36 x 36 and round. `#preferencesClose` is a text button. The four library close buttons have their own rules. The drums trim sheet uses the drum sheet’s. `.ss-drawer__close` (44 x 36, bordered) is in `src/ui2/components.css` and `design/ui2/bundle.css`, and nothing uses it.
- **Tests:**
  - `placePopup`: it fits below the anchor, so it sits below it. Too low: it is shifted up and stays inside the viewport. Too far right: shifted left. Taller than the viewport: `top` is the viewport’s top and `maxHeight` is the viewport’s height.
  - Every element matching `[aria-label^="Close"]` in `index.html`, and the close button each of the four pop-up modules makes, has the class `ss-close`.
  - Browser smoke: each close button’s box is at least 44 by 44 CSS px at scale 1.
  - With a fake document: Escape closes a pop-up opened with `openPopup`, and focus returns to its anchor.
- **Done when:** every close button looks the same on the iPad, in the light and dark themes, and each still closes what it closed before.

### E5b. The existing pop-ups move onto the shared pop-up (`fix:`)

Split from E5 (Edward, 2026-12-24). Nothing in E6 to E11 needs it, so it can be built at any time after E5.

**Built 2026-12-24.** The four files were read first, and Edward decided three things:

| Question | Decision |
| --- | --- |
| The pitch designer is a sheet over the SYNTH panel, not a pop-up at a button. | It stays a sheet with its own code. It already has the shared close button. |
| Three pop-ups have an arrow and the shared one had none. | Every pop-up has an arrow. The EQ’s ADVANCED pop-up gets one in E6 (`arrow:true`). |
| An outside tap only closes (drum pop-ups, Drums trim) or closes and acts (LFO picker, shared pop-up). | Each stays as it is. |

What was built, in `src/ui2/popup.js`:

- `createPopup(options)`: a pop-up that opens and closes many times. `openPopup(options)` is now `createPopup` plus `open()`, with the same result as before.
- New options: `extras` (header elements before the close button), `arrow`, `classes` (the caller’s class names in place of the `ss-pop` ones), `mount` (the parent it lives in), `keep` (stays hidden in the parent between openings), `outside` (`'pass'` or `'scrim'`), `place` (the caller’s own placement), `focus`, `onOpen`, `label`.
- New in the result: `head`, `heading`, `holder`, `closeButton`, `arrow`, `scrim`, `isOpen`, `anchor`, `open(from)`.
- `popupArrow({anchor, spot, size})`: where the arrow goes for the shared placement. With an arrow the pop-up stands 12 from its anchor, not 6.
- A press inside a list that a control in the pop-up opened (`.ss-popover`, on the page body) is not a press outside.

The three callers keep their own class names, so their look is unchanged, and their own placement functions (`pickerPlacement`, `placeDrumSheet`, `placeTrimSheet`), which they pass as `place`. Closing, focus, `aria-expanded`, the scrim and re-placing on resize are the shared code. The drum pop-ups and Drums trim use `mount:host, keep:true, outside:'scrim'`, because the old controls they hold only work inside their panel.

Checked in headless Chrome at 1366 x 1024 against `main`: the LFO picker, wave steps (DRUMS and SYNTH), drum LFO (SID 4 and SID 6) and Drums trim open at the same position and size, with the arrow and the close button in the same place and the same first focus; screenshots of three of them are pixel-identical. Esc, the close button and an outside tap close each as before, and focus returns as before. The one change: the LFO picker’s close button is named “Close LFO 1 target”, not “Close”. Not checked: the iPad, Raiden, WebKit.

The original notes for this step:

- **Read first, then write this step’s calls.** The four files were not read for this plan, and each has its own placement code today: the LFO picker sits right of its anchor with bottoms aligned (`src/ui2/lfo-picker.js`), the drum sheet uses `placeDrumSheet` with its lane column (`src/ui2/drum-sheet.js`), the drums trim sheet measures against its host (`src/ui2/drums-trim-sheet.js`), and the pitch designer is a sheet over the panel (`src/ui2/pitch-sheet.js`). Before coding, list for each what `openPopup` and `placePopup` must offer that they lack, and bring that list to Edward if it changes how any of them looks or opens.
- **Files:** `src/ui2/lfo-picker.js`, `src/ui2/pitch-sheet.js`, `src/ui2/drum-sheet.js`, `src/ui2/drums-trim-sheet.js`, `src/ui2/popup.js`, their tests.
- **Tests:** each one’s existing tests keep passing unchanged, apart from selectors for the header.
- **Done when:** the four open in the same places as before, close on the close button, Escape and an outside tap, and return focus as before, on the iPad and on Raiden.

### E6. ADVANCED pop-up with Hz and Q (`feat:`)

**Built 2026-12-24.** Differences from the text below:

- **The button reads ADV (Edward, 2026-12-24).** The section is 120 wide, and ADVANCED in the header left no room for the name EQ. Its accessible name is "Synth EQ advanced: frequency and Q". It is drawn 20 tall; its touch area reaches down into the empty row under the header, 44 in all. E7 puts the mini curve in or near that row and must keep the two apart.
- **`mountEqSection` also takes `win`** and passes it to `openPopup`. It returns `{button, holder, body, faders, popup}`.
- **ADV pressed while the pop-up is open closes it.**
- **The body sits on the chain's colour**, as the drum pop-ups' bodies do (`.ss-eq-adv`, `--eq-tint`). The pop-up is outside `.ss-fx`, so `.ss-eq-adv` sets the Drums colour of the FX page itself.
- **Fader size in the pop-up:** 52 wide, slot 150 tall. A double-tap returns a fader to the default of `src/fx-eq.js`.
- **Help:** one bullet about ADV was added to `fx-eq` in `src/ui-help-content.js`.
- **Smoke:** the block runs first in `scripts/browser-smoke.mjs`, while the starting patch is unchanged, so it can check that Mid Hz marks the patch as changed.
- **Not done:** `agents/ui2-control-inventory.md` got its four rows corrected by hand, not a rerun of `scripts/ui-inventory.mjs`.


- **Needs:** E4 and E5.
- **Arrow (Edward, 2026-12-24):** open the pop-up with `arrow:true`, so it points at the ADVANCED button like every other pop-up.
- **Files:** `src/ui2/fx-eq-view.js` (new), `src/ui2/page-fx.js`, `src/ui2/pages.css`, `test/fx-eq-view.test.js` (new), `scripts/browser-smoke.mjs`, `docs/ipad-ui2-qa.md`, `agents/ui2-control-inventory.md`.
- **Calls:**
  - `export function mountEqSection({chain, module, $, doc, keep})` in `fx-eq-view.js`. `page-fx.js` calls it in the band loop for the section whose `spec.key` is `'eq'`, after the three gain faders are mounted.
  - It adds the ADVANCED button to `module.head`, before the help button: a `<button type="button">` with `aria-haspopup="dialog"`.
  - It builds the pop-up’s body once: one group per band (LOW, MID, HIGH, plain text in this step), and in them the four faders of `FX_EQ_SECTION.advanced`. Each is `mountFader($(chain.prefix + item.id), {label: item.label, color: chain.tint, curve: 'log', format, spoken, doc})`, with `format` and `spoken` taken from `MASTER_FX_RANGE_FORMATS` as the band loop in `page-fx.js` does.
  - The body waits in a `<div hidden>` holder that the function appends to `module.body`.
  - The button calls `openPopup({anchor: button, title, body, onClose: () => holder.append(body)})`. There are no tabs in this step.
- **Data flow:** a fader in the pop-up, then its native range’s `input` event, then `edited` in `src/sid-studio.js`, then the same path as in E4. The studio listens on each input itself, so it does not matter that the pop-up is outside `#fxPanel`.
- **Tests:**
  - The panel has three gain faders per chain, and the pop-up body has the four Hz and Q faders with the ranges of the Fields table.
  - Before opening, while open and after closing, `doc.getElementById` finds `fxEqLowFreq`, `fxEqMidFreq`, `fxEqMidQ`, `fxEqHighFreq` and the four Drums ids.
  - A change of `fxEqMidFreq` while the pop-up is open marks the preset as changed.
  - Browser smoke: the pop-up’s box is inside the app’s viewport for both chains at 1366 x 1024, with the keyboard drawer Full and Slim.
- **Done when:** on the iPad the Drums EQ’s pop-up is fully on screen with the keyboard drawer open. With a Mid cut set, moving MID Hz sweeps what is cut. Closing returns focus to ADVANCED. A preset save and load keeps Hz and Q.

### E7. Curves (`feat:`)

**Built 2026-12-24.** Differences from the text below:

- **Mini curve size (Edward, 2026-12-24):** fitted to the section, not 150 x 44. It fills the section's top row, about 102 x 30 (the same proportions), so the gain faders stay in line with the other sections' faders. `mountEqSection` takes `top`, that row. E9's band labels have no row of their own yet.
- **Reading the EQ:** `readEq(chain, $)` in `fx-eq-view.js` reads the chain's eight controls. `readFxChainsDom($)` reads every control of every chain and is not needed here.
- **Sample rate:** `mountEqCurve` and `mountEqSection` take `sampleRate` (a number or a function). `page-fx.js` passes none, so the curves use 48000. E8 brings the engine's analyser and should pass its rate. At 44.1 kHz the drawn curve differs by less than a line's width.
- **Not in the document at mount:** `page-fx.js` builds the page before putting it in the document, so the curves find no controls at first. They draw, and start listening, on the first resize or `refresh()`.
- **Off:** a switched-off EQ's curve is drawn at 45 % and its accessible name says the EQ is off.
- **Colours:** the curve is `--bar-ink` on the dark display, the dots are the chain's colour mixed 70 % with white so they show on it, the grid is `--tick`. Grid lines at 100 Hz, 1 kHz, 10 kHz and 0 dB; the large curve also has +6 and -6 dB.
- **Redraw after a preset load:** through `keep`, as the faders are, not through `onPresetState` directly.


- **Files:** `src/fx-eq-curve.js` (new), `src/ui2/fx-eq-view.js`, `src/ui2/pages.css`, `scripts/browser-smoke.mjs` (changed), `test/fx-eq-curve.test.js` (new).
- **Calls:**
  - The four functions of “Curve maths”, plus four pure axis helpers in the same module: `xAtHz(hz, width)`, `hzAtX(x, width)`, `yAtDb(db, height, rangeDb)`, `dbAtY(y, height, rangeDb)`. The x axis is logarithmic from 20 Hz to 20 kHz: `hzAtX = 20 * 1000^(x/width)`.
  - `mountEqCurve(canvas, {chain, $, sampleRate, doc})` in `fx-eq-view.js` draws one curve. `mountEqSection` makes two: the mini curve (150 x 44) at the top of the section’s body, and the large curve (330 x 180) at the top of the pop-up’s body.
  - Drawing: `canvas.getContext('2d')`, sized by a `ResizeObserver` and `devicePixelRatio`. One dot per band at `xAtHz` of the band’s Hz and the curve’s value there. No pointer handlers.
- **Redraw on:** an `input` or `change` event on any of that chain’s eight EQ inputs (listen on the inputs themselves), `onPresetState`, and a resize. There is no animation loop in this step.
- **Data flow:** native ranges, then `readFxChainsDom($)[chain].eq`, then `eqResponseDb(eq, logFrequencies(128), sampleRate)`, then the canvas path.
- **Tests (`test/fx-eq-curve.test.js`):**
  - The six rows of the “Test values” table, each within 0.001 dB.
  - `eqResponseDb(defaultFxEq(), ...)` is 0 at every frequency.
  - The response of an `eq` with a low and a mid band equals the sum of each band alone, within 1e-9.
  - `hzAtX(xAtHz(hz, 600), 600)` returns `hz` for 20, 1000 and 20 000. The same round trip for `dbAtY` and `yAtDb`.
- **Browser smoke:** build three `BiquadFilterNode`s with the settings of the “Test values” table, call `getFrequencyResponse` at 32 frequencies, and compare with `eqResponseDb` within 0.1 dB.
- **Done when:** both curves are flat with every gain at 0. Moving the Mid gain fader moves both curves and the Mid dot. Moving MID Hz in the pop-up moves the dot sideways. The mini curve draws on a fresh load, before any key is pressed.

### E8. Spectrum overlay (`feat:`)

**Built 2026-12-24.** Differences from the text below, each found while building:

- **More files:** `src/ui2/fx-eq-spectrum.js` (new), `src/ui2/page-fx.js`, `src/ui2/pages.css`, `src/ui-help-content.js`, `scripts/browser-smoke.mjs`; `test/fx-eq-spectrum.test.js` (new), `test/fx-eq-view.test.js`, `test/sid-startup.test.js` (its harness runs `startSid` with a listed set of names, so it needs `setEqEngine`).
- **The loop (`createEqSpectrum({$, doc, win})` in `fx-eq-spectrum.js`):** one probe and one `requestAnimationFrame` loop for all four curves. `page-fx.js` makes it and passes it to `mountEqSection` as `spectrum`. It returns `{add(curve), levels(chainKey), sampleRate(), running}`. `levels('synth')` is `{own, other}`, 28 values each, or null while stopped.
- **When it runs:** only while `#workspace[data-tab=fx]`, the engine runs, the document is visible and Pause visuals is off. A `MutationObserver` on `data-tab`, `visibilitychange` and the engine hand-over start and stop it. Stopping closes the probe (both analysers come off) and draws every curve once more without a spectrum.
- **Rate:** 30 drawings a second; 4 a second with `prefers-reduced-motion: reduce`. The work is timed as `eqView` (`timeVisualWork`), so Diagnostics lists it.
- **Hand-over:** `fx-eq-engine.js` also has `onEqEngine(listener)`. The loop needs to hear an engine start and stop: a probe belongs to one engine. `setListen` is handed over as the text says; the engine has no `setEqListen` until E9, so it does nothing yet.
- **Sample rate:** `mountEqCurve` and `mountEqSection` take `spectrum`, not `sampleRate`. The curves use the probe's rate once there is a probe, and 48000 before that.
- **`paint()`:** a curve's `refresh()` reads the controls, the canvas's size and its colours, then calls `paint()`. The loop calls `paint()` alone, which reads no layout and no style. The large curve has no size while the pop-up is closed, so only the two mini curves are drawn then.
- **Scale:** the spectrum has its own scale over the curve's whole height: -12 dB of the engine's full scale at the top, -72 dB at the bottom (the curve's own axis stays +15 to -15 dB). Measured in Chrome at 44.1 kHz: the Init patch's C3 reads -47 dB in its loudest band, the starting drum pattern -40 to -60 dB. A full-scale sine reads -11 dB in its band.
- **Look:** this chain is filled at 60 %, the other chain is a line at 70 %, each in its chain's colour mixed 70 % with white (`--eq-own`, `--eq-other` on `.ss-eq__curve`; `mountEqSection` sets `--eq-other-tint` on each canvas). Filled or line tells the two apart, not the colour alone. A band below -72 dB is put under the bottom edge, so silence draws nothing.
- **Level:** `#fxSynthLevel` and `#fxDrumsLevel` are read for every drawing.
- **Cost, headless Chrome, both mini curves:** 0.75 ms a drawing, of which 0.5 ms is the two `getFloatFrequencyData` calls (an 8192-point FFT each). About 2 % of the main thread at 30 a second.
- **For E10:** Fit should open a probe of its own (`eqEngine().createProbe()`). Each `getFloatFrequencyData` call is one smoothing step, so a second reader of the loop's analysers would change what both see.
- **Not checked on a device:** the four Done-when lines below. They are in `docs/ipad-ui2-qa.md`.

- **Files:** `src/master-fx-bus.js`, `src/create-residfp-audio.js`, `src/sid-studio.js`, `src/ui2/fx-eq-view.js` (changed); `src/fx-eq-fit.js` (new: the band functions only in this step); `src/fx-eq-engine.js` (new); `test/fx-eq-fit.test.js` (new); `test/master-fx-bus.test.js`.
- **Calls:**
  - `export function createEqProbe(context, synthBus, drumsBus)` in `master-fx-bus.js` builds the two analysers described in “Into the engine”, one on each bus’s `toOutput`. The engine’s `createEqProbe()` method returns `createEqProbe(context, bus, drumsBus)`. It lives in the bus file so the fake context can test it.
  - `src/fx-eq-engine.js` is a small hand-over, like `src/fx-levels.js`: `setEqEngine(engine)` and `eqEngine()`. `engine` is `{createProbe, setListen}` or `null`.
  - `src/sid-studio.js` calls `setEqEngine({createProbe: () => audio.createEqProbe(), setListen: (chain, band) => audio.setEqListen?.(chain, band)})` right after `sendFxToAudio(audio)` where the engine starts, and `setEqEngine(null)` at both places that set `sidAudio = null`.
  - `bandLevels`, `frameLevelDb`, `averageBands` and `FIT_BANDS_HZ` from “Fit”. The overlay draws the 28 band levels, not the 4096 bins, on the mini curve and on the large curve.
- **Data flow:** `toOutput` of each bus, then its `AnalyserNode`, then `probe.read('synth', buffer)`, then `bandLevels`, minus 18 dB, plus the chain Level, then the canvas.
- **Tests:**
  - `bandLevels`: a frame with one bin at -20 dB and every other bin at -200 dB reads -20 (within 0.1) in the band that holds that bin, and below -150 elsewhere.
  - At `fftSize` 8192 and 48 000 Hz, and at 44 100 Hz, every band from 31.5 Hz has at least one bin. At 96 000 Hz every band still returns a finite value.
  - `averageBands` of two frames at -20 and -40 dB gives -22.97 dB. `frameLevelDb` of two bins at -20 dB gives -16.99 dB.
  - `createEqProbe` on the fake context connects two analysers with `fftSize` 8192, one to each bus’s `toOutput`, and `close()` disconnects both.
  - `eqEngine()` is `null` until `setEqEngine` is called, and again after `setEqEngine(null)`.
- **Done when:**
  - Raiden (Chrome): with a groove and a held bass note, the Synth EQ’s curve shows the synth’s spectrum filled and the kick’s low end as the dimmed line behind it.
  - Going to the SYNTH page stops the drawing: in Diagnostics the `eqView` call count stops rising.
  - Diagnostics, Effects cost, Watch live: the load with the overlay drawing is within 1 point of the load without it.
  - iPad: the same three checks, and the dropout count does not rise while the overlay draws.

### E9. Listen (`feat:`)

**Built 2026-12-24.** Differences from the text below:

- **Where the buttons are (Edward, 2026-12-24):** in the section they are the names above the three gain faders, not a row of their own: the mini curve has that row. Each button takes its fader's name's place (`mountFader()` now returns `label`, the name's element; `page-fx.js` passes the three gain faders to `mountEqSection` as `gains`; `FX_EQ_SECTION.faders` carry `band`). In the pop-up they are the three group names.
- **Size:** in the pop-up the design system's `button.ss-eq__band`, 44 x 28 with its touch area 44 tall. In the section a name is as wide as its fader, about 32 x 18 inside the name's 22 row, so the faders stay level with the other sections'. Its touch area is the fader's width by 26: it reaches up into the gap under the mini curve, not onto the curve and not down onto the fader. That is below the 44 x 44 rule and is the price of the 120-wide section; the pop-up has the full-size ones.
- **One state for the page:** `createEqListen({$, doc, win})` in `fx-eq-view.js`, made by `page-fx.js` and passed to both sections as `listen`. It returns `{hold(button, chainKey, band), stop(button?), held}`. A second hold takes over from the first (two fingers), and the first one's lift then ends nothing.
- **More ways it ends:** `lostpointercapture` and the window losing focus, besides the plan's list. The button captures the pointer, so a lift off the button is heard. `pointerdown` calls `preventDefault()`: a hold moves no focus and selects no text.
- **A press that starts the engine:** the first press on a fresh page also unlocks audio. The band is set when the engine arrives (`onEqEngine`), if the name is still held.
- **Recording:** `start()` ends Listen in the engine, as the text says. A name still held at that moment stays orange until it is let go; nothing is filtered meanwhile.
- **More files:** `src/ui2/fader.js`, `src/ui2/fx-logic.js`, `src/ui2/page-fx.js`, `src/ui-help-content.js`, `scripts/browser-smoke.mjs`; `test/live-output-diagnostics.test.js` (the engine's `setEqListen`).
- **Measured in Chrome at 44.1 kHz, a held C3 and the drum pattern, EQ off:** holding Synth MID (1 kHz, Q 1) leaves the 1 kHz band as it was and takes 18 dB off the 125 Hz band; LOW keeps 125 Hz and takes 36 dB off 1 kHz; HIGH keeps 8 kHz and takes 68 dB off 125 Hz. The drums' levels do not move. Holding Drums LOW does the same to the drums and leaves the synth alone. With MID held in the pop-up, Mid Hz at 4 kHz moves what is heard there.
- **Not checked on a device:** the Done-when line below. It is in `docs/ipad-ui2-qa.md`.

- **Files:** `src/create-residfp-audio.js`, `src/sid-recorder.js`, `src/ui2/fx-eq-view.js`, `src/ui2/pages.css`, `test/sid-recorder.test.js`, `test/fx-eq-view.test.js`.
- **Calls:**
  - The engine’s `setEqListen(chain, band)` from “Into the engine”, and the two calls at the top of `start(format)` in `src/sid-recorder.js`.
  - The band labels become buttons: three `<button type="button">` in the section, placed as on board G, and the three group labels in the pop-up. Each starts with `aria-pressed="false"`. If a gain fader’s own label then repeats the band name, pass `label: ''` to its `mountFader`. Its native range keeps its `aria-label`.
  - `pointerdown` calls `eqEngine()?.setListen(chain.key, band)` and sets `aria-pressed` to true. `pointerup`, `pointercancel` and `blur` call `setListen(chain.key, null)` and set it to false.
  - Keyboard: a `keydown` of Space that is not a repeat starts it, and the `keyup` of Space ends it. Both call `preventDefault()`. Enter does nothing.
  - It also ends on `visibilitychange` when the document is hidden, when `#workspace`’s `data-tab` is no longer `fx` (a `MutationObserver`, as `src/sid-studio.js` uses for page changes), and when the pop-up closes.
- **Data flow:** the button, then `eqEngine().setListen`, then `bus.setEqListen(band)`, then `eq.listen(band)`. No native control is written, so nothing is marked as changed.
- **Tests:**
  - With a fake engine: `pointerdown` on the Synth MID label calls `setListen('synth','mid')`; `pointerup` calls `setListen('synth', null)`.
  - `keydown` of Space calls `setListen` once, a repeated `keydown` does not call it again, and `keyup` ends it.
  - No `input` or `change` event reaches any EQ input during a Listen.
  - `createSidRecorder(audio).start('wav')` calls `audio.setEqListen` with `null` for both chains before it starts.
- **Done when:** holding MID on the Synth EQ plays only the synth’s mid region, with the drums still playing. Releasing brings the full synth back with no click. Moving MID Hz in the pop-up while holding its MID label sweeps what is heard. Listen works with the EQ switched off.

### E10. Fit (`feat:`)

**Changed 2026-12-26 (Edward's iPad check).** Where the text below differs, this holds:

- **Levels:** the level retune put the factory sounds under `FIT_PRESENT_DB`, so no factory pair gave the 30 frames Fit needs. Measured in Chrome with 8 patches and 14 kits: at -50 dB, 0 to 4 of 80 frames counted. Now `FIT_PRESENT_DB` is -75, `FIT_AUDIBLE_DB` -78 and `FIT_SILENT_DB` -108. An idle chain reads under -110 dB (Door Slide, which buzzes with no note, -61).
- **Dots:** on the FIT tab they are frozen only while Fit listens. The dashed line is what APPLY would leave, so it follows an edit of a band with no reason.
- **Speed:** an edit no longer measures the canvas; edits in one animation frame are drawn once. The spectrum's probe has a smoothing of 0.5 (Fit's own keeps 0.8), and its scale is -30 to -90 dB (it was -12 to -72, set before the retune).

**Built 2026-12-25.** Differences from the text below, each found while building. The last Done-when line (Edward tries three grooves against three patches, and the constants are tuned) is still open.

- **One body, two panels:** the pop-up's body stays one element, so the four ranges never move. The large curve is on both tabs; under it `.ss-eq-adv__bands` (BANDS) or `.ss-eq-fit` (FIT) shows, switched with `hidden` from the pop-up's `onTab`. The pop-up opens on BANDS every time. FIT is as wide as the curve and as tall as BANDS, so the pop-up is 500 tall on both tabs at 1366 x 1024 and the Drums one ends at 1010 of 1024.
- **`createFitCapture`** takes more than the three arguments the step names: `sampleRate`, `fftSize` and `bins` (the probe's, for `bandLevels`), `usable()` and `now()`. It returns `{result, cancel()}`: `result` is the promise, and `cancel()` resolves it with `{cancelled:true}`. With `now` (the app passes `performance.now`), each wait is shortened by what the last timer overran, so 80 frames take 4.0 s; without it every wait is 50 ms.
- **`fitSuggestion(capture, targetKey, currentEq, sampleRate)`** is new in `fx-eq-fit.js`: the capture's levels, then `withoutEq`, then `suggestEqFit`. A quiet or cancelled capture gives `{eq:null, reason:'quiet'}`.
- **Constants beyond the plan's list**, all in `fx-eq-fit.js`: `FIT_SHELF_LEAD_DB` 3 and `FIT_SHELF_FULL_LEAD_DB` 12 (the Low and High cuts' ramp), `FIT_AUDIBLE_DB` -60, `FIT_SILENT_DB` -90 (band levels with no band above it are 'quiet'), `FIT_LOW_REGION_HZ` 160, `FIT_HIGH_REGION_HZ` 5000, `FIT_MID_Q` [4, 2.9, 1.4, 1] and `FIT_FULL_ROOM_DB` 18.
- **How the rules were read:** "has at least 3 dB more power" below 160 Hz (and above 5 kHz) compares the power sum of the region's bands. The Mid Q counts the clashing bands in a row around the chosen one. A reason's `hz` and `db` are the frequency and gain the EQ band is set to (a 63 Hz clash gives `{band:'low', hz:126, db:-5}`).
- **Listen and Fit** (the plan did not say): a capture ends a held band first (`listen.stop()`), and a frame taken while a band is held again does not count (`usable`). A capture taken through the Listen filter would be wrong.
- **APPLY** writes the fields of the bands that have a reason, on top of the EQ as it is at that moment, and switches the EQ on. An edit made to another band between the capture and APPLY is kept. The write is `setControlValue` / `setControlChecked` with `emitChange:false`, then one `change` on `EqEnabled`, as planned; the faders are then refreshed.
- **UNDO** lasts until the next edit of that chain's EQ. An edit by hand is seen as an `input` or `change` on one of the eight controls. A load fires no event: `mountEqSection` keeps a seventh skin whose `refresh()` (called by `page-fx.js` after a load) drops UNDO when the controls no longer hold what APPLY left. Closing the pop-up keeps UNDO.
- **CANCEL, closing the pop-up and going back to BANDS:** all three drop the suggestion; the last two also end a running capture and close its probe. Coming back to FIT listens again.
- **No engine yet** (no sound has played since the page loaded): the tab shows the "play both" text and starts nothing.
- **The dashed curve:** `mountEqCurve()` returns `suggest(eq)`; the colour is `--eq-suggest`, set to `--led-on`. It is drawn on the large curve only, and only while the FIT tab shows.
- **Help:** the FIT tab has its own ? button, which opens `fx-eq-fit`; `page-fx.js` passes `onHelp` to `mountEqSection`. The `fx-eq` entry got one line that points to it.
- **Text:** the reasons are written with the app's own formats (`MASTER_FX_RANGE_FORMATS`), for example "Mid: -4.5 dB at 250 Hz".
- **Checked in headless Chrome** (Preview on DRUMS, C3 held, the Init patch): a capture took 4.0 s and left `readFxChainsDom($)` and the patch's changed mark as they were; the Synth EQ got "Low: -5 dB at 126 Hz, Mid: -4.5 dB at 250 Hz"; APPLY marked the patch; UNDO brought `readFxChainsDom($)` back to what it was.

- **Files:** `src/fx-eq-fit.js`, `src/ui2/fx-eq-view.js`, `src/ui2/pages.css`, `src/ui-help-content.js` (changed); `test/fx-eq-fit.test.js`, `test/fx-eq-view.test.js`.
- **Calls:**
  - `suggestEqFit`, `withoutEq` and the `FIT_` constants from “Fit”.
  - `export function createFitCapture({read, level, schedule})` in `fx-eq-fit.js`. `read(name, buffer)` is the probe’s. `level(chain)` returns that chain’s Level in dB. `schedule(fn, ms)` is `setTimeout` in the app and a fake in tests. It resolves with `{synth, drums}` band levels, or `{quiet:true}`.
  - The pop-up now opens with `tabs: [{id:'bands', label:'BANDS'}, {id:'fit', label:'FIT'}]`. The FIT tab holds the large curve, a line that says which chain it fits to (Fit to Drums on the Synth EQ, Fit to Synth on the Drums EQ), LISTEN AGAIN (4 s), the reasons, APPLY and CANCEL.
  - Selecting the FIT tab starts a capture. LISTEN AGAIN starts another. While one runs, the button is disabled.
  - After a capture: `target = withoutEq(own, currentEq, sampleRate)`, `other` is the other chain’s levels, then `suggestEqFit(target, other, currentEq)`.
  - APPLY, UNDO and CANCEL as in “Apply, Undo, Cancel”.
  - Help entry `fx-eq-fit` with `relatedTab:'fx'`.
- **Data flow:** the FIT tab, then `createFitCapture` (80 reads of two analysers), then `withoutEq` and `suggestEqFit`, then the dashed curve and the reasons, then on APPLY the native controls and the `edited` handler.
- **Tests (synthetic band levels, no audio):**
  - Either side silent: `{eq:null, reason:'quiet'}`. Fewer than 30 counted frames: the same.
  - Other chain peaks at the 63 Hz band, target has less there: `lowGain` is between -6 and -3 and `lowFreq` is 126.
  - Both chains strong at 2500 Hz and within 3 dB of each other: `midFreq` is 2500, `midGain` is -3 or lower, `midQ` is at least 1.
  - The target is more than 3 dB louder than the other chain in the shared band: no mid cut.
  - Spectra that do not overlap: `{eq:null, reason:'no-clash'}`, even though every band has room.
  - A mid cut fires, and above 5 kHz the target is 12 dB above the other chain: one boost, with `highGain` between 1.5 and 3 and a reason whose `db` is positive.
  - A mid cut fires, and both the low and the high region have room: only the region with more room gets a boost.
  - A band that got a cut never gets a boost.
  - Every suggested `eq` passes `validateFxEq`. Among the bands that have a reason, no gain is below -6 or above +3, and at most one is above 0. A band with no reason keeps the values of `currentEq`, whatever they are.
  - `withoutEq` returns its input for an EQ that is off, and for a -6 dB mid at 1000 Hz, Q 1, it raises the 1000 Hz band by 6.000 dB.
- **Done when:**
  - A capture alone changes nothing: the preset is not marked as changed until APPLY.
  - After APPLY and then UNDO, `readFxChainsDom($)` equals what it was before APPLY.
  - Edward tries Fit with three factory grooves against three factory patches and judges the suggestion an improvement in at least two of the three pairs he picks. The constants are tuned until then.

### E11. Docs and device checks (`docs:`)

**Built 2026-12-25**, together with the Gain faders in the ADV pop-up. The checks below are rows in `docs/ipad-ui2-qa.md`; none has been run on a device yet.

- **Files:** `agents/fx-eq-plan.md` (status and what each step built), `agents/fx-chains-plan.md` (section 9 says EQ is out of scope: point it here), `agents/ui2-architecture.md` (FX section), `agents/ui2-control-inventory.md`, `docs/ipad-ui2-qa.md`, `ROADMAP.md` (a Chain EQ entry under “Planned: separate effect chains and insert effects”), `README.md` (the FX row of the pages table).
- **Device checks,** on the iPad (Safari) and on Raiden (Chrome, threaded render on):
  - Load with both EQs on and the overlay drawing during a groove, read from Diagnostics, Effects cost, Watch live.
  - No zipper noise while sweeping MID Hz on a held note.
  - No click when an EQ is switched on or off, when Listen starts and ends, or when the EQ chip is dragged to a new place.
  - The EQ sounds right in each of the six places, and a preset keeps the place.
  - The band labels, ADVANCED, the pop-up’s faders and Fit are usable by touch.
  - A preset keeps the Synth EQ. A kit and a groove keep the Drums EQ.
  - Bypass silences both EQs and brings them back.
  - Split outputs: each EQ still acts on its own output pair.
- **Done when:** the pull request lists each check with who ran it and on which device.

## Order

```
E0 art board (done)

E1 data > E2 controls > E3 EQ stage > E4 EQ joins the chain --+
                                                              +--> E6 ADVANCED pop-up > E7 curves
E5 shared pop-up and close button ----------------------------+        |
  +--> E5b the four existing pop-ups (any time after E5)                |
                                                                       v
                                  E11 docs < E10 Fit < E9 Listen < E8 overlay
```

E5b hangs off E5 alone. E1 to E4 and E5 are two separate lines of work and can be built side by side. E4 is the first step you can hear and see. From E6 on, each step needs the one before it.

## Risks, and what to check first

| Risk | Check first | If it goes wrong |
| --- | --- | --- |
| Six sections in a band make every fader there narrower: from about 38 to about 30 units. | E4 on the iPad: are the faders still easy to grab? | Bring it to Edward with options: a narrower EQ section, or tighter gaps. |
| An EQ dragged in front of Dist feeds the distortion, so a boost adds drive. | Nothing to fix: no special rules is the decision. The `fx-eq` help entry says so. |  |
| A file saved after E4 has six names in its order, and a build from before E4 refuses it. | Whether an older preview build can read drafts a newer build saved in the same browser. How a load error is handled was not read for this plan. | Rebase the preview branch on `main`. |
| The overlay costs too much on the iPad. | Diagnostics, Effects cost, Watch live, with the overlay drawing. The iPad measured 7.7% with every effect on (2026-12-18). | `fftSize` 4096 and 15 frames a second. |
| Fit suggests something unmusical. | The reasons shown with the suggestion. | Cuts and boosts are capped, UNDO is always there, and E10 tunes the constants by ear. |
| Fit is less exact when a compressor follows the EQ. | The E10 listening check, with the compressor on. | Read the target before its EQ (`eq.input`) when the EQ is in its default place. |
| The pop-up runs off the screen for the Drums EQ. | The E6 browser smoke, with the keyboard drawer Full and Slim. | `placePopup` is pure, so the failing case becomes a test. |
| A click when the EQ or Listen switches, or when the EQ chip is dragged. | Switch each on a held note, on the iPad and on Raiden. | Lengthen `EQ_SWITCH_SECONDS`. A drag uses the 12 ms dip every effect uses. |
| The curve maths differs from the browser’s filters. | The E7 browser smoke against `getFrequencyResponse`. | The smoke names the band and frequency that differ. |
| An old preset or kit sounds different. | The E1 and E4 tests: a missing `eq` loads as off, and a five-name order gets the EQ before its compressor. |  |
| `main` moves under the plan. | Re-read the named files at the start of each step. | Adjust the step’s line references before coding. |
| MID Hz is slow from the keyboard: 10 Hz per arrow key across 9880 Hz. | The keyboard pass in E6, with Page Up and Page Down. | A follow-up gives the Hz ranges a larger keyboard step. |
| A Fit boost raises the level into the compressor or the limiter. | The E10 listening check, with the compressor on, before and after APPLY. | Lower the boost cap in the Fit constants. A boost only comes with a cut, which already limits the rise. |

## Out of scope

- An EQ on the master stage, or more than three bands.
- The per-SID insert EQ in `agents/fx-sid-inserts-plan.md`, with its fixed 200 Hz, 1 kHz and 4 kHz bands. It could reuse `createEqStage` later.
- Dynamic EQ or automatic ducking. Fit suggests once, for one chain at a time. A Fit for both chains at once stays a follow-up (see Follow-ups).
- A way to open the Drums EQ from the DRUMS page, as the Drums trim has.
- A schema version bump. `eq` is an optional field everywhere it is saved, and a five-name order still loads.
- Moving the EQ into a worklet, and the desktop and plugin builds. The curve maths in `src/fx-eq-curve.js` would carry over to them.
- Bringing the design system’s component previews in line with the shipped app. It is a follow-up of its own (Edward, 2026-12-22; see Follow-ups).

## What this plan was checked against

- **Repository:** `funkatron/Project6581`, `main` at commit `e34cdae` (“factory drum kits match each other in loudness”, #469, 2026-12-22), version 0.170.4. The plan was first written against `14f5df2` (v0.169.0). #469 changed six lines of `src/fx-chains.js` (a new `FACTORY_DRUMS_TRIM_DB`), none that this plan touches.
- **Earlier version:** this file at commit `860792b` (2026-12-22), in pull request 462. It had the follow rule, the pinned chip, nested data and `fftSize 2048`.
- **Art boards:** boards D and G to J on the SID Studio v2 design canvas. Their titles, visible text and note were read. The pictures themselves were not looked at.
- **Files read:** `AGENTS.md`; `agents/fx-chains-plan.md`, `fx-sid-inserts-plan.md`, `fx-input-trim-plan.md`; `src/fx-chains.js`, `master-fx-bus.js`, `master-fx.js`, `create-residfp-audio.js`, `fx-chains-dom.js`, `fx-levels.js`, `fx-meter-worklet.js`, `fx-probe.js`, `master-fx-format.js`, `diagnostic-context.js`, `drum-kits.js`, `drum-kit-library.js`, `drum-groove.js`, `preset-library.js`, `sid-studio.js` (effects parts), `ui-version.js`, `midi-map-targets.js`; `src/ui2/page-fx.js`, `fx-logic.js`, `fx-input.js`, `fader.js`, `fader-math.js`, `module.js`, `pages.css` (FX rules), `components.css` (close rules), `tokens.css`; `index.html` (`#fxPanel`, the close buttons); `test/ui2-fx.test.js`, `test/fx-chains.test.js`, `test/master-fx-bus.test.js`.
- **Not done:**
  - Nothing was run in a browser or on a device. The page widths come from the CSS, not from a measurement on the iPad.
  - The curve formulas were checked with a short Node script, which gave the “Test values” table.
  - The four pop-up files that step E5b moves, and the design system’s CSS that E5 copies, were not read. E5b starts by reading them.
  - Not read: how a preset or draft that fails to load is handled.

## Next

1. Edward reviews this plan in pull request 462. Merging it is his call.
2. Building starts with E1 and E5, on Edward’s word.

## Follow-ups (not planned)

- **Restyle the dark blue dialogs to match the design system** (Edward, 2026-12-24). The preset, kit, sequence and groove libraries still have the old dark blue look from before the redesign (`.preset-dialog-header` and the dialog rules in `src/v1-base.css`). They should use the design system’s panel, header and control styles, as Preferences and Help do. Since E5 their close buttons are already the shared one.
- **Bring the design system’s components in line with the app** (Edward, 2026-12-22). Several SID Studio v2 component previews no longer match the shipped app; the **TopBar** is one he noticed. For each component in the design system (`components/*/preview.html` and `bundle.css`), compare it with the live app at 1366 x 1024 and update the preview and its README to match the app, not the other way round. List each difference found in the pull request. Start with TopBar, then the FX page pieces (lanes, effect sections), Drawer and Fader.
- The per-SID inserts ([fx-sid-inserts-plan.md](fx-sid-inserts-plan.md)) could use `createEqStage` with sweepable bands in place of their fixed 200 Hz, 1 kHz and 4 kHz bands. That needs Edward’s decision.
- A Fit that suggests changes for both chains at once, each giving way by half.
