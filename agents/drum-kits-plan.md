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

**Out of scope this round:** user kits (save the current lanes as a kit; import/export), the listening pass on Factory 6581 (Edward, after K2), more than four kits.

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

Saved in patches and grooves exactly as today (`performance.drumKit` with `name` set to the kit's name; `sound.engines[3..5]`, `sound.drumLfos`). **No new saved keys and no preset format change.** The picker shows the kit whose name matches `drumKit.name`; once any lane or drum SID setting differs from that factory kit, it shows the name with " *" (edited).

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

- `FACTORY_PRESETS` (Drums category) gains the sounds the kits need, each a normal factory preset: **Clean Kick** and **Clean Snare** (8580), **Pulse Kick** (pulse + pitch drop), **Sync Hat Closed / Open** (ring and sync), **Rimshot**, **Mid Tom**, **High Tom**. Each with a `voice` and default `pitchEnvelope` as the existing drum presets.
- `FACTORY_DRUM_KITS` adds **Clean 8580**, **Electro**, **Percussion** (lanes: Low Tom, Rimshot, Mid Tom in place of CH, Noise Clap in place of OH; lane names stay Kick/Snare/CH/OH in this round).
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

### K5. Listening pass (Edward)

- Edward plays each kit on Raiden and iPad; tuning changes go in small `fix:` PRs to the presets in K2.

## 5. Risks

| Risk | First check |
|---|---|
| Applying engines 3–5 through a different path than preset load leaves the worklet out of sync | Reuse the preset-load code path for those fields; compare the worklet mirror digest after a kit switch with a fresh load of the same settings |
| A kit switch mid-pattern clicks (DC steps from filter/model changes) | The drum-click fixes (#346): volume as output level, filters primed; render a switch at step 9 and check for steps as in `test/drum-clicks.test.js` |
| "Edited" flag wrong after preset load (v1 writes without events) | Recompute on preset state and next frame, as the DRUMS page does for its readouts |
| New factory presets change the factory bank order or audition fixtures | Append to the Drums group; update the audition matrix test deliberately |
