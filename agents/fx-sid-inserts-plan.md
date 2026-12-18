# Per-SID insert effects (FX Phase 2)

Status: **planned, not scheduled.** Edward, 2026-12-18: "I want you to plan this, but we may not implement it right away." Nothing here is built. Slice P0 is done (below): the iPad passed the go/no-go rule.

Parent plan: [fx-chains-plan.md](fx-chains-plan.md), section 6.6. Phase 1 (Synth chain, Drums chain, master stage, Align chains) has shipped.

## 1. Goal

Each SID gets a short insert chain of its own, before its sound joins its group's chain: SID 1–3 before the Synth chain, SID 4–6 before the Drums chain.

## 2. Decisions (Edward, 2026-12-18)

- **Effects: Drive + EQ.** Each insert has a drive (soft clip), a three-band EQ and an output level. There is no delay, phaser or compressor in an insert; those stay in the group chains.
- **Which SIDs: all six.**
- **Saved in: the patch for SID 1–3, the kit for SID 4–6.** That matches where each SID's other settings already live. Grooves and presets with drums carry the kit, so they carry SID 4–6 inserts too.
- **Controls: a pop-up from each SID.** It is black, like every pop-up, and its controls sit on that SID's tint.

## 3. Out of scope

- More insert effects than Drive and EQ, a choice of effect, or reordering inside an insert.
- Inserts per drum lane (kick, snare, hats). Closed and open hat share SID 6.
- Sends from an insert to a group effect (the "send to delay" idea in 6.6).
- Split outputs (four-channel interface) routing each SID to its own pair. Inserts work with split outputs exactly as with the stereo mix: they feed the group chains, and the group chains feed the split pairs.
- Moving any effect into a worklet. The inserts are browser audio nodes (the "hybrid" decision in fx-chains-plan.md section 2).
- A schema version bump. The new fields are optional and are only written once set.

## 4. Assumptions

1. **The iPad can afford it.** One insert with drive on costs about the same as Phase 1's distortion (one WaveShaper with `oversample='2x'` plus a few biquads). Six of them on top of both chains is the worst case. P0 measures it; if it is too much, see section 8.
2. **Up to 2.8 ms between SIDs in one group is acceptable.** Drive adds 2.8 ms (the same figure as `FX_EFFECT_LATENCY_MS.distortion`) and EQ adds none. Within a group, a SID with drive on is up to 2.8 ms later than one without. Align chains only lines up the two groups, not the SIDs inside one.
3. **The per-chip sum stays exact.** The engine already sums each chip into int32 bus accumulators. Keeping a per-chip int32 copy and adding the chosen ones back up in the worklet gives the same numbers as today's stems, so with every insert off the sound is bit-identical to today.
4. **The WASM may be rebuilt in S2.** AGENTS.md says not to rebuild WASM for JS/UI changes; S2 is an engine change, so the rebuild is required there and only there.

## 5. Design

### 5.1 Data: one insert

New module `src/sid-inserts.js`:

```js
export const SID_INSERT_COUNT=6;
export const SID_INSERT_EQ_HZ=Object.freeze({low:200,mid:1000,high:4000});
export const SID_INSERT_MID_Q=0.9;
export const SID_INSERT_DRIVE_LATENCY_MS=2.8;
/** {enabled:false, drive:0, low:0, mid:0, high:0, level:0} */
export function defaultSidInsert();
/** Normalized insert or TypeError/RangeError, like the other validators. */
export function validateSidInsert(value);
/** True when the insert changes the sound: enabled and any of drive, low, mid, high, level is not 0. */
export function sidInsertActive(insert);
/** 2.8 when active with drive > 0, else 0. */
export function sidInsertLatencyMs(insert);
/** Six inserts in, the worst latency of SID 1–3 and of SID 4–6 out: {synth, drums}. */
export function sidInsertGroupLatencyMs(inserts);
```

| Field | Type | Range | Default | Meaning |
|---|---|---|---|---|
| `enabled` | boolean | | `false` | Insert on. Off costs nothing (section 5.4). |
| `drive` | number | 0–100 (%) | `0` | Soft-clip amount. 0 = no WaveShaper in the path. |
| `low` | number | −12…+12 dB | `0` | Low shelf at 200 Hz. |
| `mid` | number | −12…+12 dB | `0` | Peaking at 1 kHz, Q 0.9. |
| `high` | number | −12…+12 dB | `0` | High shelf at 4 kHz. |
| `level` | number | −24…+6 dB | `0` | Output level, same range as the chain levels. |

Numbers are rounded the way `validateFxChain` rounds levels; out-of-range values throw `RangeError`, a missing object returns the default.

### 5.2 Engine: per-chip outputs

`native/sid_bridge.cpp` (changed):

- New buffers `int32_t chip_acc[kChipCount][2 * 4096]` (left/right interleaved, the same frame limit as `sid_render`).
- In `accumulate_chips`, inside the frame loop, next to `busL[i] += ...`: `chip_acc[index][i*2] = static_cast<int32_t>(sample * leftGain); chip_acc[index][i*2+1] = static_cast<int32_t>(sample * rightGain);` (the same two values added to the bus, so the per-chip copies sum exactly to the bus accumulators). A chip that is skipped (`!chip`, or past `diagnostic_chip_count`) gets its block zero-filled.
- New export `uintptr_t sid_chip_acc_ptr(int chip)`: the chip's buffer, or 0 when `chip` is out of range.
- `scripts/build-residfp.sh` (changed): add `-Wl,--export=sid_chip_acc_ptr`.
- Rebuild with `scripts/build-residfp.sh`; commit the rebuilt WASM the way earlier engine changes did.

Threaded render (`src/sid-render-worker.js`, `src/sid-thread-mix.js`, changed):

- `readChipAccumulators(e,first,count,frames)` (new, in `sid-thread-mix.js`) copies chips `[first, first+count)` into one `Int32Array(count*frames*2)`.
- The worker posts `{b, acc, peaks, chips}` with `chips` transferred.
- The facade keeps a local `Int32Array(6*frames*2)`; for each worker result it writes `chips` into the slots for that worker's range. `sid_chip_acc_ptr(chip)` on the facade returns a pointer into a buffer it allocates in `local.memory` (same pattern as `sid_keys_pcm_ptr`), so the worklet reads both paths the same way. A missing block zero-fills that range's chips, as it decays the peaks today.

### 5.3 Worklet: routing by mask

`src/residfp-worklet.js` (changed):

- Outputs grow from 3 to 9: 0 mix, 1 keys stem, 2 drums stem, 3–8 chip 0–5.
- New message `{type:'sid-insert-mask', mask}`: an integer, bit `c` set when chip `c` has an active insert. Stored as `this.insertMask` (default 0).
- New message on start, after `fx-stems`: `{type:'sid-inserts', available}` where `available = typeof e.sid_chip_acc_ptr==='function'`.
- In `process`:
  - `insertMask === 0`: today's code exactly (`copyBusStem` for outputs 1 and 2), and outputs 3–8 are zeroed once and then left (a flag records they are already silent).
  - `insertMask !== 0`: build the keys stem from chips 0–2 and the drums stem from chips 3–5, adding only chips whose bit is clear; write each chip whose bit is set to its output `3 + c`. Scale is `1/(6*32768)` then `BUS_OUTPUT_GAIN`, as `copyBusStem` does. Chips whose bit is clear write zeros to their own output.
- A mask change takes effect at the next block. There is no crossfade (risk R4).

### 5.4 Audio graph

New module `src/sid-insert-node.js`:

```js
/** One SID insert: input and output are stereo GainNodes. */
export function createSidInsertNode(context) -> {
  input, output,
  apply(insert),        // validated insert from sid-inserts.js
  latencyMs(),          // sidInsertLatencyMs of the last applied insert
  dispose()
}
```

- Path when active: `input → [WaveShaper (oversample '2x'), only when drive > 0] → low shelf → peaking → high shelf → level gain → output`. Drive curve: `tanh(k·x)/tanh(k)` with `k = 1 + drive/100 * 19`, 2049 points, makeup so a 0 dBFS sine reads the same peak at any drive.
- A filter at 0 dB stays in the path (it is cheap and avoids rewiring when you sweep through 0). The WaveShaper is connected in or out when `drive` crosses 0, the same way `createInsert` in `src/master-fx-bus.js` removes an effect that is off (#418).
- An insert that is not active has no node at all; `setSidInserts` below builds and disposes them.

`src/create-residfp-audio.js` (changed):

- New state: `inserts = Array(6).fill(null)` (nodes), `lastInserts` (validated settings), `insertsAvailable = false`.
- New API on the returned object: `setSidInserts(list)` where `list` is six insert objects. It validates each, builds a node for each active insert that has none (`createSidInsertNode(context)`, then `node.connect(insert.input, 3 + c)`, `insert.output.connect(c < 3 ? bus.keysInput : drumsBus.drumsInput)`), disposes nodes for inserts no longer active, calls `apply` on the rest, then posts `{type:'sid-insert-mask', mask}`. Order matters: connect the new node before posting the mask; post the mask before disposing a node.
- When the worklet reports `sid-inserts` with `available:false` (an old cached WASM), `setSidInserts` stores the settings and does nothing else. Inserts need stems: if `fx-stems` is false they are also skipped.
- `applyAlign` uses the group latencies: `fxAlignDelaysMs(synth, drums, alignChains, sidInsertGroupLatencyMs(lastInserts))`.

`src/fx-chains.js` (changed): `fxAlignDelaysMs(synth, drums, enabled, extra={synth:0, drums:0})` adds `extra` to each group's latency before comparing. The default keeps every current caller and test unchanged.

`src/fx-probe.js` (changed): two new cases after `setup-all`: `{id:'setup-inserts-drive', label:'Setup: all on + six inserts (drive)', setup:'all', inserts:'drive'}` and `{id:'setup-inserts-eq', label:'Setup: all on + six inserts (EQ only)', setup:'all', inserts:'eq'}`. `buildSetup` puts six `createSidInsertNode` instances (drive 50 and EQ ±6 dB, or EQ only) in front of the two chains, fed from the same test source split six ways. These rows are the numbers P0 and S3 compare.

### 5.5 Storage

SID 1–3 (patch), `src/preset-library.js` (changed):

- `validateEngine` keeps `insert` when the engine has one: `...(e.insert!==undefined?{insert:validateSidInsert(e.insert)}:{})`, for all six engines (SID 4–6 needs it too, because kit loads write into `engines`).
- Saving a preset writes `engines[i].insert` only for engines that have one. SID 4–6 are written too, the same way the preset already repeats their model, boost and filter from the kit.
- Patch key: `sound.engines[i].insert`, optional, default `defaultSidInsert()` when missing.

SID 4–6 (kit), `src/drum-kits.js` and `src/drum-kit-library.js` (changed):

- `validateKitSid` keeps `insert` when present: `...(row.insert!==undefined?{insert:validateSidInsert(row.insert)}:{})`.
- `kitPatch` carries it: `engines: k.sids.map(sid=>({..., ...(sid.insert?{insert:{...sid.insert}}:{})}))`.
- `kitFromCurrent` writes `insert` for each drum SID only when it is active or was loaded from the kit (so an untouched kit saves with no `insert` key).
- `matchKit` compares `insert` (a missing insert equals `defaultSidInsert()`), so changing an insert marks the kit changed and makes a kit draft.
- `applyDrumSidRows` in `src/sid-studio.js` copies `sid.insert ?? defaultSidInsert()` into `engines[chip].insert`.
- Kit key: `kit.sids[i].insert`, optional, default `defaultSidInsert()`.

`src/sid-studio.js` (changed): a function `syncSidInserts()` calls `sidAudio?.setSidInserts(engines.map(e=>e.insert ?? defaultSidInsert()))`. It runs after a preset load, a kit load, an insert edit, and audio start. Editing a SID 1–3 insert marks the preset dirty (`refreshPresetDirty()`); editing a SID 4–6 insert marks the kit changed.

No new localStorage keys. Drafts already store whole presets and kits, so they carry inserts with no change.

### 5.6 UI

- An **FX** button on each SID (SYNTH page SID 1–3, DRUMS page SID 4–6) opens the insert pop-up for that SID. Where the button sits is decided on the S5 art board, by Edward.
- The pop-up (new `src/ui2/sid-insert-sheet.js`): black sheet, controls on the SID's tint, positioned with the existing `placeDrumSheet` from `src/ui2/drum-sheet.js`, closed by tapping outside or the close button, as the other sheets are.
- Controls, in order: an **On** switch; vertical faders for **Drive** (0–100 %), **Low**, **Mid**, **High** (−12…+12 dB, centre detent at 0) and **Level** (−24…+6 dB). Reuse the fader component the FX page uses. Touch targets at least 44 px.
- The FX button shows as lit when the insert is active (`data-on`, as the Step segment does).
- Help entries: `sid-insert` (what an insert is and where it is saved) and `sid-insert-drive` (the latency note).

## 6. Slices

Each slice leaves `npm run lint` and `npm test` passing. Versions: `feat:` bumps minor, the rest patch, docs nothing; run `node scripts/sync-package-version.mjs` after the commit, as AGENTS.md says.

### P0. iPad numbers (owner gate)

**Done 2026-12-18 (iPad, Safari 27, 48 kHz):** "Setup: all on" 7.7% load (rule: under 25%), 26.6 ms; routing alone 4.6%; each chain alone +1.4–1.6% over that, the master stage +2.0%. Dropouts in that session: 2 of about 1 s, one with every effect off, so not caused by the effects. Edward: record only, keep the plan unscheduled.

- **Who:** Edward. No code.
- **What:** on iPad and Mac, Diagnostics → Effects cost, run the existing rows, note "Setup: all on" load % and latency.
- **Done when:** the numbers are in ROADMAP's "iPad and Mac numbers" item. Go/no-go rule: if "Setup: all on" is under 25 % live load on the iPad, continue to S1. Otherwise stop and see section 8.

### S1. Insert data (`feat:`)

- **Files:** `src/sid-inserts.js` (new), `test/sid-inserts.test.js` (new).
- **APIs:** as in section 5.1.
- **Tests:** default shape; each field's range edges accepted, one step past rejected; missing → default; `sidInsertActive` false for enabled-but-all-zero; `sidInsertLatencyMs` 2.8 only with drive; `sidInsertGroupLatencyMs` takes the worst of each group.
- **Done when:** `node --test test/sid-inserts.test.js` passes; nothing imports the module yet.

### S2. Engine per-chip outputs (`feat:`)

- **Files:** `native/sid_bridge.cpp`, `scripts/build-residfp.sh`, the rebuilt WASM, `src/sid-render-worker.js`, `src/sid-thread-mix.js`, `src/residfp-worklet.js`, `src/create-residfp-audio.js` (only `numberOfOutputs: 9`, `outputChannelCount` of nine `2`s), `test/residfp-wasm-exports.test.js`, `test/sid-thread-mix.test.js`, `test/sid-threaded-render-parity.test.js`, a new `test/worklet-sid-inserts.test.js`.
- **Data flow:** chip sample × pan gain → `chip_acc[c]` (and the bus as today) → worklet reads by `sid_chip_acc_ptr(c)` → output `3 + c` only when its mask bit is set. Nothing connects outputs 3–8 yet.
- **Tests:**
  - Exports test: `sid_chip_acc_ptr` exists.
  - Real-WASM test: play a note on each chip, render a block, check `sum(chip_acc[0..2]) == keys_acc` and `sum(chip_acc[3..5]) == drums_acc` sample for sample.
  - Thread parity: threaded and single-thread chip buffers match.
  - Worklet: mask 0 gives today's stems exactly; mask `0b000001` moves chip 0 out of the keys stem into output 3 and keys stem + output 3 equals the mask-0 keys stem.
- **Done when:** `npm test` passes; the browser smoke passes with no audible change (nothing sets the mask).

### S3. Insert nodes and graph (`feat:`)

- **Files:** `src/sid-insert-node.js` (new), `src/create-residfp-audio.js`, `src/fx-chains.js`, `src/fx-probe.js`, `test/sid-insert-node.test.js` (new), `test/fx-chains.test.js`, the fx-probe test.
- **APIs:** sections 5.3 and 5.4.
- **Tests:** node path with drive 0 has no WaveShaper; drive > 0 inserts one with `oversample '2x'`; EQ frequencies, Q and gains match section 5.1; `setSidInserts` builds only active inserts and posts the right mask; `fxAlignDelaysMs` with `extra`; old callers unchanged; fx-probe lists the two new rows.
- **Done when:** in the browser smoke, calling `sidAudio.setSidInserts` from the console with SID 1 drive 80 audibly drives only SID 1; Diagnostics → Effects cost shows the two new rows with numbers.

### S4. Storage (`feat:`)

- **Files:** `src/preset-library.js`, `src/drum-kits.js`, `src/drum-kit-library.js`, `src/sid-studio.js`, `test/preset-library.test.js`, `test/drum-kits.test.js`, `test/drum-kit-library.test.js`.
- **Keys:** `sound.engines[i].insert`, `kit.sids[i].insert` (section 5.5).
- **Tests:** a preset with an insert on SID 2 round-trips; a preset with none saves no `insert` key; a kit with an insert on SID 5 round-trips through `kitPatch` and `kitFromCurrent`; `matchKit` reports `edited` after an insert change; every factory preset and kit still validates and saves byte-identical.
- **Done when:** `npm test` passes; loading a saved test preset with an insert set (made in the test, not shipped) drives that SID in the browser.

### S5. Art board (design)

- **What:** an art board with two or three options for where the FX button sits on a SYNTH SID and a DRUMS SID, and the pop-up layout with the six controls from section 5.6. Light theme only.
- **Done when:** Edward picks one; the choice is written into this plan's section 5.6.

### S6. UI (`feat:`)

- **Files:** `src/ui2/sid-insert-sheet.js` (new), `src/ui2/page-synth.js`, the DRUMS page module, `src/ui2/pages.css`, help entries, `test/ui2-sid-insert-sheet.test.js` (new), the smoke and a11y audit.
- **Data flow:** fader input → `engines[c].insert` updated → `syncSidInserts()` → `setSidInserts` → nodes and mask; preset dirty (SID 1–3) or kit changed (SID 4–6).
- **Tests:** the sheet opens for the right SID and shows that SID's values; On toggles `data-on` on the FX button; reopening SID 2 after SID 1 shows SID 2's values (the bug #444 fixed in the drum sheet); a11y audit clean; touch targets ≥ 44 px.
- **Done when:** smoke passes; in the browser, an insert set on SID 5 survives saving the kit, loading another kit and loading it back.

### S7. Docs and QA (`docs:`)

- **Files:** `docs/ipad-ui2-qa.md` (device checks), `agents/ui2-architecture.md`, `ROADMAP.md` (tick Phase 2), this plan's status line, the "SID Studio iPad and Mac checks" doc.
- **Done when:** the PR lists the device checks: CPU with six inserts on during a groove on the iPad; no click when switching an insert on and off while a note holds; drive latency not noticeable between SIDs.

## 7. Risks, and what to check first

- **R1. iPad CPU.** Six oversampled WaveShapers on top of both chains. Check first: P0 and the S3 Effects cost rows. If drive is the cost, the EQ-only row shows it.
- **R2. Latency inside a group.** Drive on one SID offsets it by 2.8 ms from its neighbours. Check first: a drum groove with drive on SID 4 only. If it is heard as flamming, the fix is to delay the other SIDs of that group by the same amount (an extra `DelayNode` on the stem path), which is a follow-up slice, not part of this plan.
- **R3. Threaded render.** Per-chip data crosses worker messages: six more buffers per block. Check first: `threadStats().missingBlocks` with threaded render on and inserts on, compared with off.
- **R4. Clicks when the mask changes.** A chip moves between the stem and its insert path at a block edge; with drive on the two paths differ by 2.8 ms. Check first: switch an insert on and off during a held note. Fix if needed: a 5 ms crossfade in the worklet between the two writes.
- **R5. WASM rebuild.** Old cached WASM has no `sid_chip_acc_ptr`. Check first: `sid-inserts` `available:false` keeps the app working with inserts stored but silent (S3 test).
- **R6. Meters.** The per-SID meters read `chip_peaks`, which is before the insert. That is intended (they show what the SID plays). If Edward wants post-insert meters, it is a follow-up.

## 8. If P0 says no

Options to bring to Edward, in order of preference:

1. **EQ only:** drop drive from inserts (no WaveShaper, no latency), keep the rest of the plan.
2. **Drive without oversampling** (`oversample='none'`): cheaper, harsher aliasing, no latency.
3. **Fewer inserts:** SID 1–3 only, or one insert per group that you assign to a SID.
