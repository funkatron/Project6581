# Patch save parts: plan

**Status:** plan for review. Nothing is built.
**Owner decisions (Edward, 2026-12-16):** six parts; chosen when saving only; a patch sets the parts it holds and leaves the rest alone.

## 1. Today

- The save dialog has one switch, **Include drum kit and pattern** (`includesDrums`).
- With it off, the patch leaves out: the kit, the drum pattern, the drum SID filters, the drum LFOs, the Drums effect chain, and everything on SID 4–6 except pan.
- Everything else is always saved and always loaded.
- One exception at load: while the synth phrase is playing, a patch brings its sound and the phrase carries on (`keepPlayingPhrase`).

## 2. The six parts

| Part | Key | Holds | Can be left out |
|---|---|---|---|
| Synth sound | `sound` | SID 1–3 (model, pan, boost, voice, filter), voice count, unison, assignment, detune, velocity, the three LFOs, aftertouch | No |
| Synth effects | `effects` | Synth chain, master stage | Yes |
| Drum kit | `kit` | Kit, SID 4–6 (model, boost, voice, filter), drum SID filters, drum LFOs, Drums chain | Yes |
| Drum pattern | `pattern` | Drum steps, rate, sync, pattern tempo, length | Yes |
| Phrase | `phrase` | Arpeggiator, Game Arp and its sequence, scale, chord | Yes |
| Tempo | `tempo` | Master BPM | Yes |

Not in any part that can be left out, so always saved with the synth sound:

- **Key routing** (what the keyboard, Root Arp and Game Arp play). It decides which SIDs sound, so a patch without it could load silent.
- **Pan of SID 4–6.** It is saved today even without drums; that stays.

## 3. Rules

1. **Saving.** The dialog shows five tick boxes (Synth sound is always on and is not shown as a choice). They start as they were the last time you saved.
2. **Saving over a patch you loaded.** The boxes start as that patch has them.
3. **Loading.** A part the patch holds is set. A part it does not hold is left exactly as it is, including its drafts.
4. **"Changed" mark.** Only the parts the patch holds are compared. Changing the drum pattern does not mark a patch that has no pattern.
5. **Drafts.** A patch draft holds the same parts as its patch. The kit and groove drafts work as now for parts the patch does not hold.
6. **Playing phrase.** The existing rule stays: while the synth phrase plays, a loaded patch does not replace it, whether or not the patch holds a phrase.
7. **The library** shows which parts a patch holds, as small marks on its row.

## 4. Saved format

- Preset schema v8. `includesDrums` is replaced by `parts`, a list such as `["sound","effects","kit"]`.
- A part that is left out has no fields in the file, as drums are left out today.
- **Older patches** (v3–v7) load as now:
  - `includesDrums` true or missing → all six parts.
  - `includesDrums` false → `sound`, `effects`, `phrase`, `tempo`.
- Factory patches hold `sound`, `effects`, `phrase` and `tempo`: they have left the drums alone since the kits work (K6), and that stays.

## 5. Questions for Edward

Questions 2, 3 and 5 are still open; the plan's answer is used until Edward says otherwise.


1. **Chord.** Decided (Edward, 2026-12-16): Phrase.
2. **Tempo and the arpeggiator's own tempo.** The arpeggiator and the drum pattern each have a local tempo used when Sync is off. I keep those with Phrase and Drum pattern, and Tempo is the master BPM only. OK?
3. **Kit without pattern, pattern without kit.** Both are allowed by this plan. A pattern without a kit plays on whatever kit is loaded. OK?
4. **Starting ticks for a new save.** Decided (Edward, 2026-12-16): all on the first time, then as last used.
5. **Export.** A patch file holds the parts of the patch. Should Export offer the tick boxes too, or use the patch as saved?

## 6. How this meets the FX plan

- X4b put the Drums chain in a patch saved with drums. Here it belongs to the Drum kit part.
- X1b (Drums chain in kits) is unchanged: when it lands, the kit inside a patch carries the chain, and `sound.fx.drums` moves into it.
- Either can be built first. Building parts first means X1b touches one part instead of the whole patch.

## 7. Slices

| Slice | What | Type |
|---|---|---|
| P1 | Done. Data: `parts` in the preset format, schema v8, migration, strip and compare by part (`preset-library.js`), with tests. The dialog still shows one switch, mapped to parts (`presetPartsFor`). | `feat:` |
| P2 | Done. Studio: load applies only the parts held; snapshot, "changed" and drafts go by part. `scripts/preset-parts-smoke.mjs` leaves out each part in turn. Found on the way: an effects edit did not mark the patch as changed until something else did; it does now. | `feat:` |
| P3 | Save dialog with the tick boxes (art board first), part marks in the library, help text, iPad checklist. | `feat:` |

**P3 built (Edward chose art board option B, 2026-12-16):** the parts are lit buttons in a two-column grid with **All** and **Sound only**; library rows show the five marks, filled or outlined. Save as starts from the loaded preset's parts when it is one of yours, otherwise from the parts last ticked (all the first time). Export of an unsaved or factory sound uses the parts last ticked. Art board: https://claude.ai/artifact/41KZ8L3sS66rGCJ2pttWZf

## 8. Risks

- **"Changed" and drafts** are where mistakes would show: a patch marked changed when it is not, or a draft that drops a part. P2 gets a smoke per part.
- **A patch with no kit loaded onto different drum SIDs** sounds different from when it was saved. That is the point of leaving the kit out, but the library marks must make it visible.
- **Schema bump so soon after v7.** Migration is read-time and tested from v3 up, as before.
