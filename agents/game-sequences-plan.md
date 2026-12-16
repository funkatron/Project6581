# Game Arp sequences: save, load, import, export

Status: plan approved by Edward 2026-12-16 (answers in section 2). Slices G1–G5 are built (#414, #415, and the drafts and docs PR); the iPad check is open. ROADMAP: "Planned: load and save Game Arp sequences".

## 1. Goal

Keep Game Arp sequences of your own and load them back, the way kits and grooves work for the drums.

Today the only way to keep a sequence is to save a whole preset, which also saves the sound.

## 2. Decisions (settled, Edward, 2026-12-16)

Q1 = A (steps, length and rate). Q2 = A (copies, not links). Q3 = A (built-ins shown as read-only Factory entries). Q4 = B (sequence drafts, added as slice G4). Q5 as proposed.

**Q1. What does a saved sequence hold?**

- **A (proposed):** the 16 steps (pitch offset, gate, duration), the length (4, 8 or 16) and the rate. This is the phrase and how fast it runs.
- B: steps and length only. Rate stays whatever the page shows.

Not saved in either case: which SID plays it, the trigger mode, sync and BPM, the scale, the Arp settings. Those belong to the performance, not the phrase.

**Q2. How do saved sequences fit with presets?**

- **A (proposed): copies, not links.** A preset keeps carrying its own sequence, exactly as today. Loading a sequence from the library replaces the steps on the page, and the preset then shows as changed, as it does after editing a step by hand. Saving the preset stores the new steps in it. Deleting a library sequence never changes a preset.
- B: presets point to a library sequence by name. Rejected in this plan: an exported preset would stop being self-contained, and deleting a sequence could break presets.

**Q3. The three built-in phrases (Action, Adventure, Arcade).**

- **A (proposed):** they stay in the Pattern picker as today, and also appear in the library as read-only "Factory" entries, so there is one place to browse everything. Their names are reserved, as factory groove names are.
- B: library holds only your own sequences.

**Q4. Drafts.**

- A: none in the first version.
- **B (chosen): sequence drafts, like groove drafts.** When a library load would replace a sequence you changed since it was last loaded or saved, the changed one is kept as a draft in the dialog. A draft can be loaded back or saved under a name. Preset loads already keep a preset draft, which holds the sequence, so they add no sequence draft (the cover rule of the drafts plan).

**Q5. Loading while the phrase is playing.**

- **Proposed:** playback carries on at the same step with the new sequence, as a preset load does today (drafts plan D1). The "kept phrase" rule is unchanged: a preset loaded while the phrase plays still keeps the playing phrase, whether it came from the library or was edited by hand.

## 3. Design

Built like the groove library (`drum-groove-library.js`, `drum-groove-library-ui.js`).

### 3.1 Data

A user sequence: `{id, name, length, steps[16], rate}` (rate only with Q1 = A), checked by `validateSequence` from `game-step-sequencer.js` plus the name rule shared with presets (`cleanPresetName`).

- Storage: `localStorage['project6581.user-sequences.v1'] = {version:1, sequences:[…]}`.
- Limit: 50, as for grooves.
- Names: unique without regard to case; factory names reserved; a clash on save or import gets "(mine)" or "(imported)" added.
- Bad stored data: the library opens empty and says so; it never blocks the studio (startup guard rule).

### 3.2 Files

- One sequence: `<name>.6581seq.json`, `{format:"6581seq", version:1, name, length, steps, rate}`.
- Export all: a bank, `{format:"6581seq-bank", version:1, sequences:[…]}`.
- Import accepts either. Invalid files are refused with a message and change nothing.

### 3.3 Interface

- A **Sequences…** button in the SEQ page Steps footer, beside Reset steps.
- It opens a dialog like the Groove library: a Factory group (Q3 = A) and a My sequences group.
- Per row: Load. For your own: Save over, Rename, Export, Delete (Delete asks first).
- Dialog footer: Save current as…, Import, Export all.
- Loading writes the steps, length and rate through the same path a manual edit uses, so the worklet mirror, the Pattern picker ("Custom") and the preset's changed marker all follow without special cases.
- Help entry for the dialog; one paragraph in the user docs.

## 4. Slices

One PR each. Each has automated checks and an iPad/Mac checklist.

| Slice | What | Type |
| --- | --- | --- |
| G1 | `game-sequence-library.js`: validate, read, write, names, file formats, import merge. Unit tests. No UI. | `feat:` |
| G2 | Dialog and Sequences… button: list, load, save as, save over, rename, delete. Smoke test for save → reload page → load. | `feat:` |
| G3 | Import, Export, Export all. | `feat:` |
| G4 | Sequence drafts: a `sequence` kind in `drafts.js`, a baseline for "changed since loaded or saved", a Drafts list in the dialog (load, Save…, Clear). | `feat:` |
| G5 | Help text, user docs, ROADMAP ticked. | `docs:` |

## 5. Risks

| Risk | Check |
| --- | --- |
| Loading a sequence while the worklet plays the Game Arp leaves the worklet on the old steps | G2 smoke: load during playback, then compare the worklet mirror (test hook `audioTiming().sequencerMirror`) |
| A library load is mistaken for a preset load and creates a preset draft | A library load counts as an edit of the preset, as changing a step does; only a sequence draft is kept (G4 unit test on `draftsForLoad`) |
| Storage full | Save reports the failure and keeps the dialog open, as grooves do |
| Wording in tests | Tests assert ids, state and stored data, never label text |

## 6. Out of scope

- Sequences longer than 16 steps, or per-step parameters beyond pitch, gate and duration.
- Sharing sequences between the Game Arp and the drum grid.
- Linking presets to library sequences (Q2 B).
