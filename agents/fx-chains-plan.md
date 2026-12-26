# Insert effects and separate effect chains

Status: direction approved by Edward 2026-12-16 (answers in section 2). Nothing here is built yet. Edward is reading the plan before it merges.

## 1. Goal

Edward, 2026-12-16: plan "how we could do insert effects and also separate effect chains that are customizable to some extent".

Two things are wanted:

- **Separate chains:** the synth (SID 1–3) and the drums (SID 4–6) each get their own effects with their own settings.
- **Insert effects:** an effect on one source before it is mixed with the others.

## 2. Decisions

- **Where effects run (Edward, 2026-12-16): hybrid.** The effects stay as browser audio nodes. The SID worklet gains outputs where a source needs its own effects. Only an effect that needs it is written inside a worklet.
- **Q1 (2026-12-16): groups now, per-SID next.** Build the Synth and Drums chains first. Per-SID inserts are a firm second phase, not a maybe.
- **Q2 (2026-12-16): B.** The same five effects in each chain, in an order you choose.
- **Q3 (2026-12-16): A.** A master stage (compressor and limiter) after the two chains, off by default.
- **Q5 (2026-12-16): dropped.** First answered "later"; after weighing the trade-offs Edward dropped it. 6 ms per compressor or limiter while it is on is acceptable. No no-delay versions are planned.
- **Q4 (2026-12-16): in the kit.** Edward: "The kit. That is what makes the sound." The Drums chain's effects belong to the drum kit, not to the preset's effects block. This was not one of the options offered; section 6.3 is rewritten for it.

## 3. The questions as asked

**Q1. What is an insert on?**

- **A (proposed): the two groups.** Synth and drums each have a chain. This needs no engine change: the worklet already outputs both.
- B: each SID (six sources). Needs the engine (WASM) to output each chip separately, and six small chains.
- C: each drum lane (kick, snare, hats). Closed and open hat share SID 6, so this is three sources, with the same engine work as B.

**Q2. How customizable is a chain?**

- A: fixed order, as today (distortion, phaser, delay, compressor, limiter). Each chain has its own settings and on/off switches.
- **B (proposed): the same five effects, but you can reorder them** in each chain.
- C: free slots. Each chain has a number of slots and you pick any effect for each, so two delays are possible. The most work, and presets get more complex.

**Q3. Is there a shared stage after the two chains?**

- **A (proposed): yes, a master stage** with a compressor and a limiter on the sum of both chains, for "glue" and a final ceiling. The chains keep their own compressor and limiter too.
- B: no. Each chain ends on its own; the two are just added together.

With split outputs there is no sum, so a master stage would be skipped there in either case.

**Q4. Where are the drum chain's settings saved?**

- **A (proposed): in the preset,** next to the synth chain, as the effects are today.
- B: also in grooves, so a groove brings its own drum effects. A groove load would then change effects, which it never does today.

**Q5. Compressor and limiter with no delay?**

Each adds 6 ms while switched on, because the browser's compressor looks ahead. A version with no look-ahead has to be written as a small worklet of its own, and it will sound different on sharp attacks.

- **A (proposed): later,** as its own slice after the chains work, with a listening comparison before it replaces anything.
- B: first, before the chains.
- C: not at all; 6 ms while on is acceptable.

## 4. What exists today

- One chain in a fixed order: distortion, phaser or flanger, delay, compressor, limiter (`src/master-fx-bus.js`).
- An **Input** switch chooses whether synth, drums or both go through it. What does not go through is added dry.
- The worklet outputs three signals: the mix, the synth stem and the drums stem.
- With **split outputs** (4-channel interface) a second copy of the chain is built for the drums. It uses the same settings as the first.
- Settings are saved in the preset as `sound.fx` (schema v6).
- After the chain: the output guard, a soft clip with no delay. The safety limiter was removed in #419.

## 5. Measurements

From **Diagnostics → Effects cost** in headless Chrome, 44.1 kHz. These are not iPad or Mac figures. Load varies by about ±0.5% between runs.

| Case | Latency | Load (share of one core) |
|---|---|---|
| No effects bus | 0 ms | 0.1% |
| One chain, all effects off | 0 ms | 1.0–1.7% |
| Distortion | 2.8 ms | about 1.7% |
| Phaser | 0 ms | about 3.0% |
| Flanger | 0 ms | about 2.0% |
| Delay | 0 ms | about 1.0% |
| Compressor | 6.0 ms | about 1.1% |
| Limiter | 6.0 ms | about 1.0% |
| All five on | 14.8 ms | about 4.5% |
| Output guard | 0 ms | under 1% |

The real setup (Effects cost → Setup rows, added 2026-12-17): both chains, the master stage and the guard, headless Chrome.

| Setup | Latency (Synth / Drums) | Load |
|---|---|---|
| All off | 0 / 0 ms | about 1.6–2.0% |
| Drums Compressor + Limiter on | 0 / 12 ms | about 3–4.3% |
| Everything on, both chains and master | 26.8 / 26.8 ms | about 12–15% |

What follows from them:

- **Processor load is not the constraint** on this machine. A second full chain would add about 4.5% at worst. The iPad has less headroom, so its numbers are needed before six per-SID chains (Q1 B) are promised.
- **Latency is the constraint,** and it only comes from three effects. Two chains do not add up: synth and drums each wait only for their own chain.
- **Unequal delay between chains is audible as timing.** If the drums chain has its compressor on (6 ms) and the synth chain does not, drums land 6 ms late against the synth. Section 6.4 deals with this.

## 6. Design (assuming the proposed answers)

### 6.1 Signal path

```
SID 1–3 ─ synth stem ─► Synth chain ─┐
                                      ├─► Master stage ─► output guard ─► speakers
SID 4–6 ─ drums stem ─► Drums chain ─┘
```

- Each chain is the existing insert chain plus its own compressor and limiter, built by the existing `createMasterFxBus` with one stem as input.
- The master stage is a compressor and a limiter, off by default.
- With split outputs, each chain goes to its own output pair through its own output guard, and the master stage is skipped. This is what split outputs already do, minus the shared settings.
- The **Input** switch goes away. A chain with every effect off passes its sound unchanged, which is what "not through the effects" meant.

### 6.2 Reordering (Q2 B)

- A chain's order is a list of the five effect names, saved with the chain.
- Changing the order reconnects the nodes; it does not rebuild them, so delay tails and settings survive.
- Each effect already has one input and one output inside the bus. The work is to make the wiring between them follow the list.
- The reconnection is done with a short fade to avoid a click.

### 6.3 Saved data

- **Synth chain and master stage: in the preset.** Preset schema v7: `sound.fx` becomes `{synth:{order,…effects}, master:{compressor,limiter}}`.
- **Drums chain: in the kit** (Q4). A kit gains `fx:{order,…effects}`. Everything that carries a kit carries the Drums chain with it:
  - choosing a kit sets the Drums chain;
  - a groove holds a kit, so loading a groove sets it too;
  - a preset saved with drums holds a kit, so it sets it; a preset without drums leaves the Drums chain alone.
- Kit drafts and "kit changed" include the Drums chain, so an effects edit marks the kit as edited and is kept as a draft like any other kit change.
- Kit, groove and preset files exported before this keep loading.
- **Migration of a v6 preset** (built in X1a, `migrateMasterFx` in `src/fx-chains.js`):
  - One group went through the effects: that group's chain gets all five. This sounds the same.
  - Both groups did: each chain gets the distortion, phaser and delay, and the compressor and limiter move to the master stage, which sees the sum as the old chain did. Phaser, delay, compressor and limiter sound the same.
  - **Distortion cannot sound exactly the same in that case.** The old chain clipped the mix of synth and drums together; two chains clip each on its own. A distorted preset with both playing will sound cleaner, with less of the grit that came from the two interacting. This is a consequence of separate chains, not a bug; X2 will measure how far each factory preset moves.
  - Neither group did (Bypass): every effect off, settings kept.

**Kits with no effects in them (Edward, 2026-12-16): leave the chain as it is.** A kit saved before this, or a factory kit, does not touch the Drums chain when loaded; the current drum effects stay on. Only a kit that was saved with effects sets them.

- So "no effects saved" and "effects saved, all off" are different, and the kit file has to tell them apart: a kit without an `fx` block leaves the chain alone.
- Saving a kit always writes its `fx` block from then on, including when every effect is off.

### 6.4 Keeping the two chains in time

- Each chain knows its own delay from which effects are on: 2.8 ms for distortion, 6 ms each for compressor and limiter.
- Option 1 (proposed): **do nothing by default,** and show each chain's delay on the FX page. Up to 6–15 ms of offset is what hardware users live with.
- Option 2: a preference, **Align chains,** that delays the faster chain to match the slower one. Timing stays tight; the faster chain loses its low latency.
- This is listed as a question for the slice that builds it, once it can be heard.

### 6.5 FX page

- A chain switch at the top of the page: **Synth · Drums · Master.**
- The page shows the chosen chain's five modules in its order, with a control to move a module earlier or later.
- Meters and reduction readouts show the chosen chain. The two-meter display used for split outputs is no longer needed.
- An art board comes before this is built.

### 6.6 Per-SID inserts (second phase)

- The engine has to expose each chip's sound; today it exposes the mix and two stems. That is a change to the WASM core and a rebuild.
- Each SID would get a short insert chain, not the full five: for example drive, a filter or EQ, and a send level to the group's delay.
- Six short chains cost roughly six times one effect each, on top of the group chains. The iPad measurement decides whether this is affordable.
- Planned (not scheduled) in [fx-sid-inserts-plan.md](fx-sid-inserts-plan.md): Drive + EQ on all six SIDs, saved in the patch (SID 1–3) and the kit (SID 4–6), with a pop-up from each SID.

## 7. Slices (assuming the proposed answers)

| Slice | What | Kind |
|---|---|---|
| X1a | The chain data as its own module with tests (`src/fx-chains.js`): chain, order, master stage, per-chain delay, migration from the v6 block. Not wired in. | `feat:` |
| X2 | Audio (done before X1b, see below): the engine always runs the Synth chain on the keys, the Drums chain on the drums and the master stage on their sum; split outputs skip the master stage. The FX page is unchanged: its one set of controls and its Input switch are turned into chains on the way to the engine (`migrateMasterFx`). | `feat:` |
| X1b | Synth chain and master stage in presets (schema v7, migration from v6); Drums chain in kits, carried by grooves and presets with drums; kit drafts and "changed" include it. Lands with or just before X4, when the page can show two chains. | `feat:` |
| X3 | Art board for the FX page: done. Edward chose option D ([art board](https://claude.ai/artifact/WX8mx8fxgvya8en6sKY3Wz)), see "The FX page" below. | design |
| X4a | Engine: level for each chain and the master stage, mute and solo for the chains, mute for the master. | `feat:` |
| X4b | Done. FX page as option D, the app holding the chains, and presets saving the Synth chain and master stage (schema v7). See "What X4b built" below. | `feat:` |
| X1b | Done. Drums chain in kits, carried by grooves and presets with drums; kit drafts and "changed" include it. See "What X1b built" below. | `feat:` |
| X5 | Done. Reordering: rewiring with a fade, drag in the lanes. See "What X5 built" below. | `feat:` |
| X6 | Done. Edward chose (2026-12-17) an **Align chains** preference, off by default. When on, the chain with less effect delay waits the difference (`fxAlignDelaysMs`), through a delay at the end of each chain (`setAlignDelay`, glided over 10 ms). It applies with split outputs too. | `feat:` |
| X7 | Done. Help (Effects, Effect chains), README, DAW routing, ROADMAP; the iPad checklist was updated with each slice. | `docs:` |
| Phase 2 | Per-SID inserts: engine outputs per chip, short insert chains, iPad load check first. | |

**What X4b built.**

- The page is option D. Every control of the three parts is a native input in `#fxNatives` (ids `fx…` for the Synth chain, `fxDrums…` for the Drums chain, `fxMaster…` for the master stage); `src/fx-chains-dom.js` reads and writes them, and the studio sends `{synth, drums, master}` to the engine.
- The lane buttons switch an effect on and off. They show the order but do not move yet (X5).
- The Input switch is gone. Bypass stays as the FX button by the keyboard (`#fxBypass`): every effect off, levels kept. It is not saved.
- Preset schema v7: `sound.fx` is `{synth, master}`, plus `drums` when the preset was saved with drums. A preset without drums leaves the Drums chain alone. Banks and files from v3 to v6 are migrated on read.
- **Until X1b a preset with drums holds the Drums chain itself** (`sound.fx.drums`), so drum effects are not lost on save and a v6 preset's drum effects survive. X1b moves that chain into the kit the preset carries. Kits and grooves do not hold effects yet.
- With split outputs the Master band is hatched and says it is not used.
- Meters: the engine now reports the Synth chain, the Drums chain and the master stage apart in every layout (`fx-levels.js`).

**What X5 built.**

- Engine (`master-fx-bus.js`): every effect has its own input and output node, and the bus wires them in the chain's `order`. The DC blocker follows the last of distortion, phaser and delay (`fxSignalPath`), so the default order is wired as before. A new order is applied inside a 12 ms dip to silence and back on the chain's `end` node; with the chain unused (Bypass) it is rewired at once.
- Store: `#fxSynthOrder` and `#fxDrumsOrder` in `#fxNatives` hold the order as five comma-separated names (`fx-chains-dom.js`). Presets, kits and grooves already carried `order` in the chain.
- Page: a Synth or Drums lane button can be dragged sideways (pointer events, 8 px before it counts as a drag; a tap still switches the effect). Alt+← / Alt+→ move the focused button, and a status line says the new place. The band's boxes follow the order. The master stage's order is fixed.
- Meters stay per effect: the tap after the delay is now before the DC blocker.

**What X1b built.**

- A kit holds the Drums chain as `fx` (`validateKitDefinition`, `kitPatch`, `kitFromCurrent`). Saving a kit always writes it, also with every effect off. A kit without `fx` (factory kits, kits saved before) leaves the chain alone when loaded.
- A groove holds it as `drumFx`, written on every save; factory grooves and older grooves have none and leave the chain alone.
- Kit and groove drafts hold the chain, and a drum effects edit marks the kit and the groove as changed. In the kit readout the `*` shows only for a kit that holds a chain.
- Presets are unchanged: a preset that holds the kit part keeps the Drums chain as `sound.fx.drums` (schema v8). There is no kit object in a preset, so the chain stays there instead of moving.
- Storage versions are unchanged (kits v1, groove files v1): `fx` and `drumFx` are optional fields.

**Why X2 came before X1b.** A kit's Drums chain and a preset's Synth chain cannot be folded back into one chain without loss, so the storage could not go first while the engine still ran one chain. With X2 in place the engine takes chains; storage (X1b) and the page (X4) follow.

**What X2 found.**
- No factory preset uses an effect (89 checked), so none of them changes.
- Offline, an old setting with delay and compressor on both groups differs from the chains version by at most 3.2e-4 of full scale (about −70 dB): the same sound.
- Distortion on both groups sounds cleaner, as section 6 says.
- Split outputs skip the master stage. An old setting with both groups compressed or limited therefore plays without that compressor or limiter on split outputs, until each chain's own can be set on the page (X4).
- Fixed on the way: switching an effect on and off again within a few ms could leave that stage silent.

**The FX page (option D, chosen 2026-12-16).**
- On top, one lane per chain across the full width, tinted like the drum lanes: Synth green, Drums brown, Master purple. A lane has mute, solo (not on Master), a horizontal level slider, then the chain's effects in order as equal-width buttons; drag to reorder.
- Below, a coloured band per chain with every effect in view: vertical sliders, a meter, and an on/off state in each header. Each effect box keeps its band's pale background, so it is clear which chain it belongs to; a box that is off is slightly darker. The Master band sits at the right and spans both rows.
- Labels show the SIDs and the delay a chain adds. They do not say where a chain is saved.
- Level is saved with its chain (Synth and Master in the preset, Drums in the kit), −24 to +6 dB. Mute and solo are not saved.
- With split outputs the master stage is skipped, and so are its level and mute.

## 8. Risks

| Risk | Handling |
|---|---|
| A kit load now changes effects, which may surprise | The Drums chain is shown as part of the kit on the FX page; kit drafts keep an edited chain |
| Old presets sound different after the migration | Offline render comparison of every factory preset before and after, in X2 |
| Drums and synth drift apart in time when their chains differ | Show each chain's delay; Align chains option (6.4) |
| Two chains cost too much on iPad | Idle effects already cost nothing (#418); measure on the iPad with Effects cost before X2 merges |
| Reordering clicks or drops a delay tail | Reconnect, never rebuild; short fade; offline test for level dips, as used in #418 |
| The FX page gets crowded | Art board first (X3) |

## 9. Out of scope

- New effect types (reverb, chorus, bitcrush). The plan makes room for them; it does not add them. EQ was on this list and has been added since: [fx-eq-plan.md](fx-eq-plan.md).
- Sends and returns (one shared delay fed by several sources).
- Per-voice effects inside a SID.
