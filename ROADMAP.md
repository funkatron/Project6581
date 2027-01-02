# Project6581 roadmap

> **Doc sync (2026-11-16):** Triple SID engine cards, preset format **v5**, layer routing, pitch-envelope audio path, footer **Diagnostics** (studio trace + unified **Activity log** ([#120](https://github.com/meadestreet/Project6581/pull/120))), and layered **Unison/voice-budget** hardening are on `main`. Remaining gaps below are verification, polish, and net-new milestones—not unshipped core engine work unless marked *planned*. See [docs/README.md](docs/README.md).

## Delivery priorities: musical features first

Prioritize features that help people **make, retain, exchange, and perform music**. Keep regression tests proportionate to the feature being shipped; defer extended audio-clock research and large architecture changes unless an observed defect requires them. Work in small, separately reviewable PRs, inspect all Copilot review findings, and verify deployment independently.

**Near-term order:** **1. Factory/user presets and import/export** (polish + iPad verification) → **2. Composable Arpeggiator + Game Arp** (device checks) **and Western scale lock** ([#130](https://github.com/meadestreet/Project6581/pull/130)) → **3. MIDI input on iPad and desktop** → **4. App-like installation and offline access**. **Owner backlog (planned, not scheduled):** dedicated **FX** section (compressor, distortion, delay, phaser), a **drum sequencer**, and a **toggle-able drum level boost** so noise/drum hits sit with PWM-heavy sounds. WAV/M4A recording and stationary-thumb LFO display are **shipped**; iPad validation remains. Triple-SID **UI, routing, and layer per-chip voice ownership** are **shipped** on `main` ([#94](https://github.com/meadestreet/Project6581/pull/94)); confirm layer mutes on iPad still open.

### How we execute: one roadmap step at a time

Finish the **active step** (code, doc, or device verification) in a single focused PR before starting the next. Mark roadmap checkboxes only when that step’s **completion checks** are met—not when CI alone passes. Cross-browser work uses [desktop-chromium-qa.md](docs/desktop-chromium-qa.md) on desktop and [ipad-safari-qa.md](docs/ipad-safari-qa.md) on iPad unless the step says otherwise.

| Step | Focus | Primary doc / section |
| --- | --- | --- |
| **A** | **Closed** (owner, 2026-11-29). Desktop **Chromium** baseline | [desktop-chromium-qa.md](docs/desktop-chromium-qa.md), [Latency](#keyboard-to-audio-latency-good-in-practice-measure-if-complaints-return) |
| **B** | **Closed** (owner, 2026-11-29). **Preset workflow** iPad verification | [Priority 1](#priority-1-factory-presets-and-user-preset-management) |
| **C** | **Closed** (owner, 2026-11-29). **Arp + Game Arp** four-mode iPad verification | [Priority 2a](#priority-2a-composable-arpeggiator-and-game-arp) |
| **D** | **Closed** (owner, 2026-11-29). **Factory bank** listening pass | [Priority 1 follow-up](#priority-1-follow-up-c64-game-inspired-factory-sounds) |
| **E** | **Web MIDI** note input on desktop HTTPS | [Priority 3](#priority-3-midi-input-on-ipad-and-desktop) |
| **F** | **PWA** shell (install, offline WASM/JS pairs, version indicator) | [Priority 4](#priority-4-package-project6581-as-an-application) |
| **G** | **iPad MIDI** route decision (MIDI browser vs native shell) | Priority 3 + Priority 4 |
| *later* | Western scale lock ([#130](https://github.com/meadestreet/Project6581/pull/130)), master **FX** bus, **drum sequencer**, drum level boost, `.sid` player, visualization, audio-clock LFO migration | Sections below |

**Closed (owner, 2026-11-29):** Steps **A**, **B**, **C**, and **D**. The Chromium baseline, the iPad preset workflow (code in [#122](https://github.com/meadestreet/Project6581/pull/122)), four-mode arp verification ([#128](https://github.com/meadestreet/Project6581/pull/128)), and the factory-bank listening pass are finished. Broader latency measurements and extra factory patch prototypes stay in their own sections.

**Active step:** *Owner choice.* **Step G** (iPad MIDI) and **Step F** (PWA) stay pinned (owner, 2026-11-17); resume in [agents/roadmap-step-g-midi.md](agents/roadmap-step-g-midi.md).

**Deferred (owner, 2026-11-17):** Step **G** Launchkey 37 MK3 + Web MIDI Browser USB spike; Step **F** PWA (low upside vs Safari for current use).

## Release milestones (v0.2.0+)

- [x] Agree that the expanded feature set merits **v0.2.0** rather than continuing the 0.1.x series indefinitely.
- [x] Ship **v0.2.0** scope on `main`: triple SID panels, routing, preset **v5**, startup recovery, timing diagnostics (see [docs/versioning.md](docs/versioning.md)).
- [x] Record **v0.3.0** release floor: per-engine modulation targets and live per-chip settings.
- [ ] Bump `package.json` / `BASELINE` to match commit-derived **0.4.0** (or next milestone) when explicitly authorized, with device-validation notes for layer presets (including post-#94 layer mutes).
- [x] Commit-derived version stamper aligned with milestone floors; ordinary builds use timestamps + SHAs for exact identification.
- [ ] Check CI, Copilot reviews, release notes, and production deployment separately before calling a milestone *released* to users.

## SID initialization recovery (#58) — shipped

- [x] Characterize production and PR #56 startup in Work's remote Chrome; both reach ready while suspended. The intermittent iPad failure remains unconfirmed.
- [x] Add startup-stage acknowledgments, explicit audio activation, bounded cleanup, serialized retry and stale-callback protection without changing note scheduling or native WASM.
- [x] Add opt-in correlated input/register/render event logging, bounded local capture, and copyable diagnostic reports.
- [x] Footer **Diagnostics** workspace: download bundle, unified **Activity log** (studio trace + note events), live refresh while open ([#118](https://github.com/meadestreet/Project6581/pull/118)–[#120](https://github.com/meadestreet/Project6581/pull/120)).
- [x] Add behavioral lifecycle regression coverage; see [evidence and limits](docs/sid-startup-investigation.md).
- [x] Verify iPad Safari startup/recovery, direct keys, sequencer, and perceived latency (owner, verified on iPad 2026-12-04).
- [x] Merge startup recovery to `main`; factory preset work landed separately.
- [x] Re-verify on current production after major UI changes (triple SID, layer routing, redesigned interface) (owner, verified on iPad 2026-12-04).

## UI redesign — shipped (v0.60–v0.62)

Replaced the planned "control widths and dedicated LFO tab" refinement. The redesigned interface ([agents/ui2-architecture.md](agents/ui2-architecture.md), [docs/ipad-ui2-qa.md](docs/ipad-ui2-qa.md)) is the only interface since v0.61.0.

- [x] Four pages: **SYNTH** (voices, oscillators, envelopes, filters, LFOs), **SEQ**, **DRUMS**, **FX**; top bar and keyboard drawer; design-system modules with per-section help.
- [x] LFOs live on SYNTH; the dedicated LFOs tab was dropped (U11c).
- [x] Drum sound editor, drum pads, FX page with meters, chord mode in the keyboard drawer.
- [x] Accessibility pass (names, landmarks, contrast tests) and iPad landscape sign-off (U9–U10).
- [x] Theme setting: Follow system (the default), Light or Dark, in System preferences, Appearance (Edward, 2026-12-30). Open: iPad check, [docs/ipad-ui2-qa.md](docs/ipad-ui2-qa.md).
- [x] Classic layout removed (U11a–d); browser smoke runs on the new interface.
- [x] Optional: move the controls still held in retired classic containers into the v2 modules, then drop the `:root[data-ui="2"]` scope. Plan: [agents/ui-v1-cleanup-plan.md](agents/ui-v1-cleanup-plan.md) (slices C1–C6, no visible change).
- [x] Diagnostics page redesigned in the v2 look: Log and Output test modules on the left, one large log on the right with an Activity / Audio timing switch. Every action kept. iPad check still open.
- [x] Diagnostics bundle adds the effects state (what is on in each chain, order, mute/solo, delay, Align chains), every saved setting, storage use and startup failures; the activity log adds MIDI devices plugged in or out and failed storage writes.
- [x] Diagnostics: watch for dropouts during normal playing (audio clock against real time, once a second; `audio-dropout` in the activity log, totals in the bundle).
- [x] Diagnostics: Effects cost for the real setup (both chains and the master stage together: all off, the FX page now, all on; latency per chain).
- [x] Diagnostics bundle keeps the last 20 dropouts with their context (chips, threaded render, visuals, effects on and their delay), apart from the trace that note lines overwrite, and the last Effects cost results with when they ran.
- [x] iPad dropouts investigated (owner, 2026-12-18): each dropout now records what happened before it, the page, what was playing, whether Effects cost was measuring, and page stalls. Four bundles from the iPad (Safari 27, 4 cores) show one short dropout every few minutes, 48–119 ms each, with effects on or off. Nothing happened in the seconds before. In the 17:51 bundle the whole page also stopped drawing for 96 ms at the same moment. Effects use about 7–9% of the audio budget. **Parked as an iPadOS/Safari stall** (owner). If it gets worse, the next tests are Pause visuals on the iPad, or the same setup in Chrome on the Mac, which reports long-running page script.
- [x] Diagnostics: each dropout lists the controls that were being moved (`controlEdits`), and the trace keeps 1024 events apart from 512 note lines, so playing no longer pushes events out (owner, 2026-12-26).
- [x] FX page: one level meter, after the master limiter (owner, 2026-12-26). Edward heard pops and dropouts on FX on the iPad, where threaded render had missed 6% of its blocks. In Chrome with 6 workers on 2 cores the page kept the main thread 78 to 89% busy (SYNTH 35 to 42%), a third of it on layout: the meters and the Reduction numbers, which changed 30 times a second. The numbers now change 4 times a second, and the engine measures 2 points instead of 14.
- [x] Threaded render's missed blocks are logged by time and page (`missedBlocks` in the bundle): the dropout watch cannot see them (owner, 2026-12-26).
- [x] Threaded render on Safari: its messages go through the page's main thread, so a busy page silences all chips. At app.project6581.com the workers now use shared memory instead. Plan: [agents/shared-memory-render-plan.md](agents/shared-memory-render-plan.md).
- [ ] Threaded render with shared memory: check it on the iPad at app.project6581.com (step 4 of the plan), then test the iPad app (step 5).
- [x] While one page is open, the hidden pages' scopes and meters are no longer updated: in Chrome about 1,150 hidden changes a second became 10 to 19. The old interface's meters, which nothing could show, are gone, and an LFO no longer costs a search for its old sliders on every frame.
- [x] Noise when nothing plays, with effects on (owner, iPad, 2026-12-28). Distortion raised the resting SID's last-digit flicker by 50 dB and more; an LFO on volume or resonance added a buzz, near full scale with every effect on. Once every release has ended, the Synth and Drums outputs now follow their resting level slowly (`StemRest` in `src/residfp-worklet.js`).
  - [x] Checked on the iPad (owner, 2026-12-29).
- [x] A Gate on the Distortion, Synth and Drums, as on guitar pedals (owner, 2026-12-28): GATE is its first fader, off at the bottom and by default. `src/fx-gate-worklet.js`; it is in the path only while it is on.
  - [x] Checked on the iPad (owner, 2026-12-29).
- [x] Exports on the iPad (owner, 2026-12-28): Export bank ended in "WebKitBlobResource", an error of Safari's. On an iPad or iPhone the JSON exports and the diagnostics download now open the share sheet, and the Download JSON link holds the file itself (`src/export-file.js`).
  - [ ] Checked on the iPad.
- [x] All saved sounds in one file (owner, 2026-12-28): System preferences, Saved sounds, Export all and Import all take presets, kits, grooves, sequences and drafts to another address, browser or device. Device settings are not in the file (`src/all-sounds.js`).
  - [ ] Checked on the iPad, from the old address to app.project6581.com.
- [x] The library pop-ups (presets, kits, sequences, grooves), Save as… and Send to support match the design system (owner, 2026-12-24 and 2026-12-28): sounds are lined rows, only real buttons look like buttons, and every button is at least 44 px high. Styles: `.ss-library` and `.ss-form-dialog` in `src/ui2/shell.css`; check: `scripts/library-popups-smoke.mjs`.
  - [x] Checked on the iPad (owner, 2026-12-29).
- [ ] Stopping a WAV recording on the iPad: no drawing for about 2 s, and threaded render over messages missed 72 blocks, 0.19 s (owner's diagnostics, 2026-12-28).
  - [x] The app's share: it copied the recording sample by sample. In WebKit the page was held 192 ms after 100 s of recording, now 58 ms (`wavParts` in `src/wav-encoder.js`).
  - [ ] The rest is probably Safari's download prompt. The trace now has a `recording-saved` line that tells held code from held drawing (`src/recording-save-log.js`): read it in Edward's next bundle.
- [ ] Optional: zip the bundle that Send to support emails (owner's idea, 2026-12-26). A 162 KB bundle zips to 17 KB, but the mail Worker takes 4 MB, so size is no problem today. It needs a change in the Worker, and the attachment must be unzipped to be read.
- [x] Diagnostics page layout: Log, Output test and Effects cost side by side, one large log below with Activity, Audio timing, Measurement and Effects cost views. Nothing scrolls on a landscape iPad. Lists and buttons at the design-system sizes.

## Priority 1: factory presets and user preset management

**Goal:** Open Project6581 and immediately select a useful sound, experiment with it, save custom sounds, and move them between devices. This is the highest-priority new feature.

- [x] Create a small **Factory Presets** browser (Bass, Lead, Pluck, Pad and FX) with six original settings. Display unsaved edits clearly.
- [x] Add a separate **My Presets** collection with **Save**, **Save As**, **Rename**, and **Delete**. Factory presets remain read-only.
- [x] Save and restore **all sound and performance settings**: SID model, waveform, ADSR, pulse/PWM, filter, level, unison/polyphony/detune, all three LFOs, master BPM, regular Arp and Game Arp settings. Presets never contain held notes or latches' active note contents, and loading never starts playback that wasn't already running (a playing drum pattern or synth phrase carries on; [drafts plan](agents/drafts-plan.md) D1).
- [x] Make loading predictable while a note is sounding: **panic only when** routing, voice budget, mode, per-engine enable, or chip model changes (`presetLoadRequiresSilence`); always reset arp/seq state; user message on load. Device pass closed with Step **B** (owner, 2026-11-29).
- [x] Persist user presets locally in browser storage with error reporting. Presets are **not** synchronized across devices.
- [x] **Export** individual presets or a user bank as readable versioned JSON; **import** either with schema/range validation, actionable errors, and confirmation before replacing duplicate names.
- [x] Use a simple **version 2** preset format including Game Arp Pattern rate, with no migration for earlier files. Validate imported content before modifying storage.
- [x] Put preset actions at the top of the Sound tab, preserving keyboard access and avoiding an additional full-size editor.
- [x] Complete iPad Safari device verification for choose factory → edit → save → reload → export → import → play, including loading a different SID chip model. Closed with Step **B** (owner, 2026-11-29). Unit tests cover validation, persistence, and JSON roundtrips.

**Completion checks:** A new user can load a factory sound in one action. A returning user can save, retrieve, export, and import a custom sound without losing its important settings or needing a server account.

## Priority 1 follow-up: C64 game-inspired factory sounds

**Implementation status (2026-11-16):** The **30-sound C64-inspired bank** is on `main` (24 category presets + six legacy factory sounds). **Ten layer showcase presets** exercise **Layer (per SID)** routing (40 factory sounds total). Tests check IDs, categories, validation and JSON roundtrips. **Owner iPad listening (2026-11-16):** presets reported sounding fine in regular use; no per-preset matrix or patch tweaks filed. See [factory-bank notes](docs/c64-factory-bank.md). Further work: formal phrase-matrix logs, pitch-envelope drum validation, and adjustments only from evidence—not duplicate IDs.

**Headroom rule (Edward, 2026-12-20; on the output's scale since 2026-12-25):** no factory drum kit, SFX or drum patch peaks above **-6 dBFS before the effects**, and no other factory patch above **-3 dBFS**, to leave headroom. (All patches were held at -6 at first; the played ones came up 4 dB because they sounded too quiet against the drums.) Since the level retune (`agents/level-retune-plan.md`) that is dBFS as the level reaches the output, which is what the PRE-FX meter reads; before it, -6 was on the engine's own scale and the kits arrived about 12 dB over full scale. The kits came down 18.5 dB (saved Drums trims follow), and every factory patch has its own Synth trim (`src/factory-patch-trims.js`), measured with `scripts/level-survey.mjs`: -16 dBFS loudness for played patches, the kits' -20 for SFX and drum sounds. The rest of this paragraph is the rule as first built: `test/factory-headroom.test.js` enforces it: synth patches can't boost SID 1–3, and nine voices at full volume on SID 1–3 stay at -6.02 dBFS (the engine sums six SIDs and divides by 6); each factory kit is rendered on an all-lanes groove and its factory grooves, after the engine settles. Measured 2026-12-20: the kits peak at -9.4 to -15.2 dBFS. A patch and a kit together can still sum above -6.
- [x] **Shipped (#466): input trim per bus before the effects** (Edward, 2026-12-20). A Synth trim and a Drums trim (dB) on the two buses the FX chains read, with a pre-FX meter marked at -6 dB, so drums and synth balance in one place instead of through +18/+24 dB drum SID boosts. Must also apply to the plain (no-FX) output and recordings. Design picked (board B: an INPUT group with TRIM and a PRE-FX meter in each FX chain tab); plan: agents/fx-input-trim-plan.md.
- [ ] **Remove the drum SID Boost** (Edward, 2026-12-21). Plan: agents/drum-boost-removal-plan.md.
  - [x] Phase 1 built (0.169.0): the pre-FX Drums trim carries the drum level (range −24…+36 dB in 0.1 dB steps, Drums default +24); the Boost picker is gone, and a TRIM chip in the DRUM SIDS header opens the trim and Pre-FX meter. Saved kits, presets and grooves convert so they sound the same (every lane within 0.6 dB). Drum bus volume moves in 0.1 % steps: the engine plays the exact level instead of the chip's 16 volume steps.
  - [x] Kits match in loudness (Edward, 2026-12-22): each factory kit's Drums trim (+1.7 to +14.2 dB since the level retune; +20.2 to +32.7 before it) puts it at −27 dBFS RMS before the effects with all lanes playing, and the highest peak is at −6 dBFS. The RMS spread was 12 dB. `test/factory-headroom.test.js` holds it within 0.5 dB.
  - [ ] Phase 2, the rest: a sound-design pass makes kits louder at the source so they need less trim, then a listening pass with Edward.
- [x] **Start-up pop:** the engine's first moment after loading peaked about +12 dBFS at the output (all chips start up together), and a SID model switch popped too. Done: the worklet stays silent for 350 ms while restarted chips settle, then fades in over 100 ms, and a preset load no longer restarts a SID that already runs the model it asks for.

**Goal:** Maintain and validate the expanded bank of **24 original presets**, six per category, and expand only after listening on iPad.

| Category | Sounds to cover |
| --- | --- |
| Bass | Tight pulse, PWM bass, filtered saw, hollow square, octave pulse and soft triangle |
| Keys | Pluck, bell, chord stab, organ, slow pad and shimmering PWM keys |
| Leads | Bright pulse, nasal PWM, smooth legato, vibrato, octave lead and filtered saw |
| Drums | Kick, snare, closed hat, open hat (four sequencer lanes) |

- [x] HVSC reference log for [Turrican](https://www.lemon64.com/game/turrican), [Parallax](https://www.slayradio.org/sidinfo/MUSICIANS%2FG%2FGalway_Martin%2FParallax.sid), and [Commando](https://www.slayradio.org/sidinfo/MUSICIANS%2FH%2FHubbard_Rob%2FCommando.sid): composer, subtune, time range, traits, factory mapping — [c64-soundtrack-references.md](docs/c64-soundtrack-references.md); audition phrases in [factory-audition-matrix.js](src/factory-audition-matrix.js).
- [x] Listen for short, articulate bass and percussion, slow modulation and evolving keys, and clear pulse leads — owner qualitative pass on iPad Safari (2026-11-16; no per-preset adjust log). Register-trace tuning remains optional for future HVSC-close work.
- [ ] Prototype one patch per category first. For drums, start with one playable hit per preset. If a convincing hit needs a fast pitch sweep or timed waveform changes beyond the current controls, document the gap and scope that work separately.
- [x] Group the existing and new factory presets in the preset browser while retaining My Presets and version-3 import compatibility.
- [x] Soundtrack reference research and per-preset audition phrases (register traces still **manual** when tuning). Agent sheet: [agents/roadmap-step-d-factory.md](agents/roadmap-step-d-factory.md).
- [x] Audition every preset on iPad with a consistent set of low, middle and high notes — owner reported factory presets sound fine in extended iPad use (2026-11-16); summary in [ipad-safari-qa.md](docs/ipad-safari-qa.md) factory listening section. Formal low/mid/high matrix per [factory-audition-matrix.js](src/factory-audition-matrix.js) not filed.

**Completion checks:** At least 24 new sounds are easy to find across the four categories, with a short reference and patch-design log for each game.

## Programmable pitch envelopes (engine shipped; presets and drums open)

**Why this matters:** Classic SID percussion and FX rely on rapid *per-note pitch* changes after note-on, not only ADSR volume. A kick's deep falling attack, a tom's descending body, laser/zap effects, and other classic SID percussion rely on rapid changes to the SID oscillator **frequency registers** after a note starts. A static note or a stepped Game Arp cannot reproduce those smooth, millisecond-scale pitch sweeps. The current factory drums are explicitly approximations rather than authentic pitch-swept drum patches. This also unlocks intentional pitch bends in basses, leads, and effects without requiring a full SID-tune player.

**Implementation status:**

- [x] Editable pitch envelope per **engine voice** (enable, breakpoints, linear/curved interpolation); disabled state matches legacy playback. See [docs/pitch-envelope.md](docs/pitch-envelope.md).
- [x] Audio-clock scheduling in the **AudioWorklet** render path; frequency writes via reSIDfp without changing the WASM synthesis core.
- [x] Per-note / per-unison-slot ownership, legato retune, Stop All, and regression tests (`test/pitch-envelope-*.js`).
- [x] Persist in preset schema **v4+** / **v5** (per-engine `pitchEnvelope`); import upgrades v3 with envelope off.
- [x] Compact graph editor UI (`pitch-envelope-editor.js`).
- [ ] Full breakpoint editor polish, iPad touch verification, and recorded curve-vs-request comparisons (kick/tom transients).
- [ ] Compare recordings on 6581/8580, concurrent voices, and fast arp rates on iPad Safari before claiming drum validation.

**Preset updates and new sounds after pitch-envelope support (follow-up PR):**

- [x] **Revisit existing drum presets first** (kick/tom pitch-envelope presets auditioned (owner, verified on iPad 2026-12-04)). `Low Thud Kick` / `Low Tom` now use kick/tom pitch templates (Step D tuning PR); iPad audition still open. Next: `Noise Snare` / `Noise Clap` listening pass. Keep hats noise-based unless pitch modulation materially improves them. The goal is audible improvement, not simply using the new feature everywhere.
- [ ] **Preserve recognizable existing sounds.** Before changing any shipped factory preset, record its current settings and a reference audio sample. For substantial tonal changes, consider a new named variant with a new ID rather than silently replacing a well-liked patch. Do not overwrite users' saved copies or change factory IDs casually.
- [ ] **Create new pitch-envelope presets** (drafts added 2026-12-15, listening pass open: Sweep Kick, Arcade Tom, Dive Bass, Scoop Lead, Laser Fall; rising and falling FX were already covered by the SFX bank) once the effect is tested: swept kick, descending arcade tom, laser/zap, rising or falling FX, pitch-diving bass, and a lead with a short attack scoop. Place them in the existing Drums, FX, Bass and Leads groups, using original sound designs rather than copying commercial soundtrack patches.
- [x] **Protect user presets across the schema change.** v3/v4 imports upgrade with pitch envelope off; v5 round-trips per-engine envelopes (`test/preset-library.test.js`).
- [ ] **Audition before replacing or adding to the default bank.** Compare before/after recordings, pitch trajectory, attack, sustain, levels, retrigger behavior and release tails on iPad Safari for both SID models. Retain distinct, useful sounds; reject redundant or ineffective additions. Document each patch's purpose and what the pitch envelope contributes.
- [ ] **Extend regression coverage** to enforce unique factory IDs/names, preserve legacy sounds and user presets, verify envelope-enabled presets round-trip correctly, and confirm older saved presets retain their prior audio behavior.

**Suggested delivery sequence:** First ship the pitch-envelope engine and editor without altering factory sounds. Then make a separately reviewable preset-refresh PR, testing improved legacy drums and new pitches before merging either set.

**Completion checks:** A user can program and save an audible, repeatable pitch sweep, hear convincing pitch-descending kick/tom examples, and play overlapping notes without pitch leaks or stuck voices. iPad playback and render-time measurements are required before claiming the audio result is validated.

## Priority 2a: composable Arpeggiator and Game Arp

**Goal:** Make Game Arp a reusable pattern triggered at a root pitch, while the regular Arpeggiator independently selects and advances that root. The two features should work together rather than being mutually exclusive.

**Signal flow:**

```text
Held / latched keyboard notes
           |
           v
Arpeggiator (optional)  -> chooses the current root note
           |
           v
Game Arp (optional)     -> applies pattern intervals to that root
           |
           v
SID playback + highlighted keyboard keys
```

- [x] Support four modes: both off (direct notes), Game Arp only (pattern from held/latched root), Arpeggiator only (ordered notes), and both on (ordered roots driving Game Arp).
- [x] Give Arpeggiator responsibility for note ordering, latch and root, and Game Arp responsibility for interval patterns. Both can run together.
- [x] Add independent root-change and pattern-step rates sharing master/local BPM. Root changes preserve the ongoing Game Arp phase until its next pattern tick; selecting a new mode, style or rate restarts the phrase.
- [x] Trigger immediately on first key press, stop on final release when latch is off, and preserve clear-latch/stop behavior. Verify on iPad Safari before claiming device-level reliability.
- [x] Bound the final Game Arp note to MIDI 0–127 and illuminate that actual note. The future scale-lock policy must run after root transposition and pattern offsets.
- [x] Label each role and rate explicitly and avoid a redundant current-note readout above the keyboard. iPad layout verification remains pending.
- [x] CI regression: four composable modes, root/interval math, `resolveGameRoot`, latch release, and source-wiring (`test/arp-composition.test.js`, `test/arp-four-modes.test.js`, `test/arp-key-integration.test.js`). Agent notes: [agents/roadmap-step-c-arp.md](agents/roadmap-step-c-arp.md); desktop pass: [desktop-chromium-qa.md](docs/desktop-chromium-qa.md).
- [x] iPad Safari verification of all four modes, independent timing, transitions, latch/stop and keyboard highlights — owner exercised all combinations on iPad Safari (2026-11-16, summary in [ipad-safari-qa.md](docs/ipad-safari-qa.md) composable section).

**Completion checks:** Both generators can run simultaneously; Arpeggiator changes the root of the ongoing Game Arp phrase, each feature retains a clear independent purpose, and no combination produces stuck notes or misleading highlights.

## Implementation preview: Game Arp step sequencer and 64C layout

**Design reference:** The approved Game Arp sequencer mockup, with the keyboard stretching across the bottom and an optional collapse control. This is the first functional adaptation, not a claim that the entire image is implemented.

- [x] Full-width Arp/Seq editor with a warm Commodore 64C-inspired palette, orange highlights, accessible tab navigation and horizontal scrolling on narrow displays.
- [x] Editable 16-step custom Game Arp pattern with semitone offsets, gate/rest and per-step note length; switch between 4/8/16 active steps.
- [x] Game Arp Preview transport, existing pattern rate/sync/latch, and visual highlighting for the active step.
- [x] Preserve authentic reSIDfp note output and separate root-arpeggiator timing; add sequence state to version-3 presets without invalidating existing files.
- [x] Full-width keyboard with Show/Hide control and remembered visibility. Maintain keyboard and arpeggiator note ownership when hiding or changing octaves.
- [ ] Verify desktop, iPad landscape, portrait, scrolling, touch slider hit targets, keyboard focus and sound on a real device; CI source tests alone are insufficient.
- [ ] Evaluate glide/portamento, accent and filter parameter automation in a separate slice, with deterministic per-step timing and authentic SID register behavior.
- [ ] Design the rest of the broader mockup (FX, Mix, additional independent SID devices) only after the existing working controls fit clearly; never ship decorative dead buttons.
- [ ] Investigate browser timer jitter and AudioWorklet scheduling independently.

## Priority 2b: selectable Western scales and scale-constrained playback

**Goal:** Support conventional 12-tone equal-tempered Western musical scales on the keyboard and in all sounding notes, with predictable, opt-in pitch restrictions.

- [x] Add a **Key** selector (all 12 pitch classes) and a **Scale** selector: Chromatic (default), Major, Natural Minor, Harmonic Minor, Melodic Minor, major-scale modes, Major/Minor Pentatonic, and Blues — `src/western-scales.js`, Play panel (agent notes: [agents/roadmap-step-2b-scale.md](agents/roadmap-step-2b-scale.md)).
- [x] Show in-scale versus out-of-scale keys on the touch keyboard (dimmed out-of-scale when scale ≠ chromatic).
- [x] **Scale lock** quantizes to nearest scale tone (lower MIDI on ties); chromatic or lock off = no quantization.
- [x] Policy at `play()` / `stop()` boundary for keyboard, Root Arp, Game Arp (offsets after transposition).
- [x] Preserve intended octaves and note-off ownership: when multiple pressed keys map to one pitch, releasing one must not silence the other or leave a stuck note. (owner, verified on iPad 2026-12-04)
- [x] Test all root keys and scale interval sets, negative/positive transpositions, octave crossings, MIDI note boundaries, held/latch transitions, mode switching, and note-highlighting accuracy. (owner, verified on iPad 2026-12-04)
- [x] Verify responsive and accessible presentation on iPad Safari, with no avoidable audio latency or extra WASM rebuild. (owner, verified on iPad 2026-12-04)

**Completion checks:** A user can select a conventional key/scale and enable scale lock; all keyboard and arpeggiator output then follows that scale, visibly and audibly. Chromatic/default behavior stays unchanged.

## Priority 3: MIDI input on iPad and desktop

**Goal:** Play Project6581 from a connected controller and from another music app running on the same iPad.

**Delivery order (step-by-step):** **(1)** Desktop [Web MIDI](https://caniuse.com/midi) over HTTPS — Step **E** in the queue above. **(2)** Document and test iPad-capable browsers or a native shell — Step **G**. CC mapping, MIDI Learn, MIDI out, and clock are explicitly later slices.

- [x] **Desktop first — implement** minimal `requestMIDIAccess()` adapter, port/channel UI, note on/off + velocity-zero off + CC64 sustain, routed through keyboard `keyDown`/`keyUp` (**Prefs** dialog). Shipped [#124](https://github.com/meadestreet/Project6581/pull/124)–[#125](https://github.com/meadestreet/Project6581/pull/125). **Verify** on desktop HTTPS with [desktop-chromium-qa.md](docs/desktop-chromium-qa.md) (optional per owner).
- [ ] **Then verify iPad routes.** Stock Safari on iPad does not expose Web MIDI. Test a MIDI-enabled iPad browser such as [Web MIDI Browser](https://apps.apple.com/us/app/web-midi-browser/id953846217) for both MIDI input and AudioWorklet/WASM playback. Test USB and Bluetooth controllers and a same-iPad sequencer or DAW as separate cases. Record hardware, app and OS versions, routing steps, foreground/split-view behavior and audio recovery after switching apps.
- [ ] **Prototype a native route if needed.** If a MIDI-enabled browser cannot cover both use cases reliably, try a minimal iPad shell hosting the existing synth. Use [Core MIDI](https://developer.apple.com/documentation/coremidi) for physical inputs and expose a [virtual destination](https://developer.apple.com/documentation/coremidi/mididestinationcreatewithprotocol(_:_:_:_:_:)) another app can select. Verify the complete path from MIDI event to audible SID output, including app switching. Record the chosen route and setup steps before committing to packaging.
- [x] **Share the performance path.** On supported desktop browsers use Web MIDI over HTTPS. Route Web MIDI or native input through the same note and arp logic as the on-screen keyboard. Port/channel selector and status in **Prefs**; note-on/off, velocity-zero off, CC64 sustain, panic/unplug cleanup; note ownership across keyboard/MIDI ([#125](https://github.com/meadestreet/Project6581/pull/125)).
- [ ] **Verify live playing.** Measure MIDI-to-audio onset alongside the existing keyboard latency baseline. Test channel filtering, repeated notes, simultaneous touch/MIDI, both arps, latch, hot unplug/reconnect and Stop All. Verify on a physical iPad with a connected controller and with another app sending notes to Project6581.
- [ ] **Follow-up slices.** Add optional CC mapping and MIDI Learn. Scope MIDI output separately, distinguishing direct and generated notes and handling matching note-offs and feedback. Evaluate clock sync after live input is stable.

**Completion checks:** A documented iPad setup plays the synth from both a physical controller and another app on the same iPad. Supported desktop browsers pass the same note-lifecycle checks.

## Done: Root Arp on the audio clock (G5b, 0.200.0)

**Goal (owner, 2026-12-27):** The audio clock runs the drums, the Game Arp and the Root Arp, with no settings to choose. Plan: [agents/root-arp-worklet-plan.md](agents/root-arp-worklet-plan.md).

- [x] Plan approved (owner, 2026-12-27): without drums, the first note sounds at once for both arps.
- [x] Root Arp alone plays on the audio clock, chords included; the two clock settings are gone (0.200.0).
- [x] Checked on the iPad (owner, 2026-12-28).
- [x] G5c: remove the page's arp timers. Plan: [agents/arp-page-timers-removal-plan.md](agents/arp-page-timers-removal-plan.md), approved (owner, 2026-12-28).
  - [x] Nothing ticks on the page for the arps; alone they keep their own time, with drums they move together.
  - [x] Checked on the iPad (owner, 2026-12-28).
  - [x] The page's second arp player is gone; if the audio thread cannot play the arps, the app says so (0.201.0).

## Done: a loading sheet, the 6581 warming up (0.199.0)

**Goal (owner, 2026-12-27):** One sheet covers the app while it cannot be used yet: at page load, so the interface is never seen before its styles, and during long pauses such as turning on threaded render. It shows a MOS 6581 chip that appears to be warming up.

**Where the time goes now:** every audio engine start goes through `startSid()` in `src/sid-studio.js`. On Edward's iPad (0.196.3, 3 workers) turning threaded render on took 5.3 s, and only a small spinner in the status bar shows it.

- [x] Drawing chosen (owner, 2026-12-27): heat goes round the pins and ends at audio out. Plan: [agents/loading-sheet-plan.md](agents/loading-sheet-plan.md), approved.
- [x] Page load: the sheet is part of `index.html` so it is there before the scripts. It goes when the interface is drawn and the engine is ready.
- [x] Engine starts again: threaded render on or off, workers, render-ahead, audio buffer, sample rate, Restart.
- [x] The warming follows the real startup stages (modules, worklet, workers, chip), not a made-up percentage.
- [x] Short waits show no sheet, so nothing flashes. The other waits, and why they have no sheet, are in the plan.
- [x] It never hides an error, Retry or the button that turns audio on, and it always goes away when a start fails or times out.
- [x] Reduced motion: nothing blinks.
- [ ] A screen reader is told when the engine is ready. Today the sheet only has a name, "Loading the sound engine".
- [x] The drawing costs little: at most about 110 ms on a 2-core computer, and Edward's iPad check found no problem (2026-12-27).

The iPad app's launch screen (a photo of a 6581, chosen 2026-12-24) comes just before this sheet, so the two should follow on from each other.

## Priority 3b: audio output and DAW integration

**Goal:** Choose where the sound goes, control latency and sample rate, follow a DAW's tempo, and route audio and MIDI between Project6581 and a DAW. Planned before desktop packaging (Priority 4); everything here works in the browser and carries over to a desktop app.

- [x] **Output device picker** (#330, v0.96.1; Raiden check open) in **Prefs → Audio engine** (`AudioContext.setSinkId`), remembered per machine, with fallback to the system default when the device is missing. Chrome lists all outputs only after a one-time microphone permission; nothing is recorded.
- [x] **Latency setting** (#331; shipped as Buffer size: Auto, 128–1024 samples; Raiden check open) (low / balanced / safe `latencyHint`), showing the browser-reported base and output latency.
- [x] **Sample-rate setting** (#334, v0.100.0; Raiden check open) (device default, 44.1, 48, 96 kHz) after auditing every timing and DSP path for fixed 48 kHz assumptions; drum fixtures checked at all three rates.
- [x] **MIDI clock sync** (2026-12-11, hardware check open): follow external clock, start, stop, continue and song position from any MIDI input; tempo estimated from a rolling window; clock offset control; drums and arps stay locked to the DAW.
- [x] **DAW routing guide** (2026-12-11; Linux section to be checked on hardware, macOS and Windows untested) (`docs/daw-routing.md`) for Linux (PipeWire), macOS (BlackHole, IAC Driver) and Windows 11 (virtual audio cable, Windows MIDI Services loopback), linked from Prefs.
- [x] **Separate outputs** (#405, #406, v0.131.0; hardware check open): Prefs → Audio engine → Outputs sends the synth to channels 1–2 and the drums to 3–4, each through its own effects. Plan: [agents/separate-outputs-plan.md](agents/separate-outputs-plan.md).
- [x] Separate outputs, meters: while split, each FX section shows two meters (synth, drums) and each reduction readout lists both chains. Nothing is merged or picked between the two. The header meter reads the SID mix, so it already covered both.
- [ ] **Possibility: built-in routing into a DAW.** Make "send audio to my DAW" work without the user installing virtual audio devices. Options, cheapest first: (a) a small companion plugin (VST3/AU/CLAP) on a DAW track that receives the desktop app's audio over a local connection, with no driver (needs the desktop app plus a little native code, and is a first step towards a full plugin); (b) on macOS, offer to install BlackHole from the installer (check its licence first); (c) writing our own virtual audio drivers, not recommended (a separate system-level product per OS; Windows needs driver signing). Linux needs none of this: PipeWire already routes between apps.

**Completion checks:** Defaults sound and time exactly as before. On Raiden, a DAW can send notes and clock to Project6581 and record its audio in time by following only the routing guide.

## Priority 4: package Project6581 as an application

**Goal:** Make the synthesizer feel like an installable music application on iPad and desktop while retaining the browser version. Begins after **Step E** (desktop MIDI) unless packaging is needed earlier solely for iPad MIDI (**Step G**).

- [ ] Begin with a **Progressive Web App**: manifest, app icon, standalone/home-screen display, clear install guidance, responsive safe-area layout, and an update/version indicator.
- [ ] Cache the **app shell, JS, and reSIDfp WASM** for genuine offline use after first successful install. Keep cache invalidation and deployment updates predictable; never serve an incompatible cached JS/WASM pair.
- [ ] Ensure local user presets, imported banks, and saved recordings are easy to find, export and retain. Explain browser storage clearing and backup limitations.
- [ ] Review app-like interaction details: startup/loading feedback, keyboard always accessible, clear unsaved-preset state, consistent navigation, touch targets and transport controls.
- [ ] **Desktop app (Electron).** In place: the staging step, the shell in `apps/desktop/`, Linux, Windows and Mac installers, smoke tests, and the hand-started `apps` workflow that can push to itch.io ([docs/app-builds.md](docs/app-builds.md)). Open: the hands-on Linux check on Raiden, signing, the real icon, and the first release ([docs/release-checklist-apps.md](docs/release-checklist-apps.md)).
- [ ] Evaluate **native wrappers** only where they deliver tangible benefits, especially reliable MIDI access on iPad, file import/export, audio sessions and background handling. Compare an iOS shell with desktop packaging before choosing a framework. Do not replace the existing lightweight web deployment by default.
- [ ] Test offline launch, version upgrades, WAV/M4A sharing, iPad Files import/export and recovery after a suspended/resumed app session.

**Completion checks:** Project6581 can be launched from a home screen or desktop as a focused standalone experience and used offline, while retaining consistent audio, user presets and the existing public web URL.

## Done: a website for Project6581 (live since 31 December 2026)

**Goal:** A public website at **project6581.com** that introduces Project6581 and lets people hear it before they open it. It is a static site hosted on **Cloudflare**, kept in its own repository, and links to the app. The app stays at its current URL.

- [x] **Introduce the app:** what Project6581 is, screenshots of SYNTH, SEQ, DRUMS and FX, what it runs on (iPad Safari, desktop Chrome), and a clear **Open the studio** link.
- [x] **Sounds:** seven listening samples, recorded in the app.
- [ ] **Clip of playing** at the top of the page (site plan, step S10).
- [x] Plan written: [project6581-site-plan.md](https://github.com/meadestreet/project6581-site/blob/main/agents/project6581-site-plan.md) (2026-12-20), now kept in the site repository. It follows the shared [Meade Street marketing sites guide](https://github.com/funkatron/meadestreet-handbook/blob/main/marketing-sites.md), with the product intake answered: the site uses the name Project6581, the web app is free, and paid apps are "coming soon" with no price.

**Completion checks:** project6581.com is live on Cloudflare, links to the live app, and has working sound samples on iPad Safari and desktop browsers.

## Planned investigation: local SID tune playback

**Goal:** Find out whether Project6581 can open a local `.sid` file and play its subtunes reliably on iPad and desktop.

- [ ] **Evaluate a dedicated player.** Read the [HVSC format notes](https://hvsc.c64.org/faq) and prototype [libsidplayfp](https://github.com/libsidplayfp/libsidplayfp) compiled to WASM. A C64 CPU/player environment executes PSID tune code and produces timed SID register writes. reSIDfp consumes those writes and renders PCM audio. RSID needs more complete C64 machine emulation. Check emulator and ROM dependencies, distribution requirements, WASM download size and startup cost.
- [ ] **Prove the smallest useful player.** Open a local file from iPad Files or the desktop picker. Start with single-SID PSID tunes, display title, author and subtune selection, and provide Play and Stop. Validate header, size, offsets and song selection before emulation. Keep player state separate from the synth and load the player on demand.
- [ ] **Compare playback and decide scope.** Check Turrican, Parallax and Commando files where their format matches the prototype, and use test fixtures we can distribute for automated checks. Compare subtune selection, PAL/NTSC tempo and chip model against a reference player. Measure startup, CPU load and dropouts on iPad, and verify return to live synth playback. Report separate results for RSID and multi-SID before promising either format. Give unsupported and malformed files clear error messages.

**Completion checks:** A small prototype and compatibility report establish which files play correctly, what the iPad performance costs are, and whether to proceed with an in-app player. User-selected tunes are read locally.

## Record the SID output (WAV and M4A) — shipped

**Goal:** Let musicians record what they actually hear from the emulated SID and export a useful audio file without a microphone or external software.

- [x] Add Record / Stop & save with a persistent downloadable file link.
- [x] Capture true reSIDfp PCM in bounded AudioWorklet chunks and encode 16-bit WAV using the actual AudioContext sample rate. Stereo since 2026-12-31 (Edward): it was mono, from before pan and stereo effects.
- [x] Offer M4A (native browser AAC in an MP4 container) only where supported; do not mislabel WebM or AAC as MP3.
- [x] Limit recording to ten minutes (three until 2026-12-30), with the time left on the Rec button, and preserve playback and existing LFO/arp behavior.
- [x] Confirm recording and downloading on iPad Safari, including alternate-app return and short captures (owner, verified on iPad 2026-12-04).
- [ ] Consider optional MP3 conversion only after core WAV/M4A operation is validated. Avoid a large encoder dependency for the initial recording feature.
- [ ] Export matched before/after PWM recordings and use their spectra and waveforms to diagnose [the reported weak PWM effect](https://github.com/meadestreet/Project6581/issues/45).

**Completion checks:** A user can record and download a valid WAV, and an M4A where native browser support exists. CI success alone is not an iPad audio verification.

## Slow-CPU playback: threaded SID render (shipped v0.75; polish open)

**Goal:** Real-time playback on older desktops, where six native chips need more than one audio thread can render. On Raiden (Mac Pro 2,1, Xeon X5365, Linux Mint, Chrome 157), six 6581 chips needed about 204% of the 2.67 ms block budget, so the audio clock ran at about 50% and live output was silent. See [live-output-diagnostics.md](docs/live-output-diagnostics.md).

- [x] **Diagnostics:** chip-workload selector, clock and render measurement, visual-workload timing ([#300](https://github.com/meadestreet/Project6581/pull/300)).
- [x] **Opt-in threaded render** (Diagnostics, session-only): render workers each clock part of the six chips; the SID worklet stays the only clock. Render-ahead 21 ms (default) or 11 ms; 3 × 2 or 6 × 1 workers ([#300](https://github.com/meadestreet/Project6581/pull/300)).
- [x] **Prefs → Use threaded SID render**: saved on the device, so a slow computer starts threaded after every reload; Diagnostics controls share the setting ([#303](https://github.com/meadestreet/Project6581/pull/303)).
- [x] **Prefs → Play all SIDs as 8580** (off by default): about 26–31% less render time per chip ([#300](https://github.com/meadestreet/Project6581/pull/300)).
- [x] **Prefs → Silence voices after release** (on by default): clears a voice's waveform once its release ends, removing the leakage drone that effects amplify ([#301](https://github.com/meadestreet/Project6581/pull/301)).
- [x] **Suggest threaded render automatically.** When the dropout watch sees the audio clock under 90% for 4 seconds or more, a notice offers threaded render and names the added delay (21 ms, or 11 ms). Turn on switches it on; Not now hides it for the session. It is never turned on silently, it is not offered while threaded render is on or while recording, and the default single-thread path is unchanged. Each offer and answer is in the activity log (`threaded-suggest`).
- [ ] **Reduce remaining dropouts.** On Raiden with drums and Game Arp, about 0.5% of blocks still miss at 21 ms (more at start-up). Measure 6 × 1 workers in the app, and a short fade-in or mute while workers start.
- [ ] **Explain total silence.** Why an overloaded AudioWorklet produced silence rather than crackle in Chrome on Linux is not established.
- [ ] **iPad Safari regression check** of normal playback and recording after v0.75.2 (owner).

## Current regression hardening

- [x] Startup survives a bad control value: reset controls to markup before startup (#383, Safari restored form state onto the wrong control and stopped the studio on iPad), and read the studio's own controls leniently, falling back to defaults and noting it in the studio trace (#384).
- [x] **Review startup errors.** Done 2026-12-14 (#390, #391, #392 and S4). `startSidStudio()` wraps nearly all of `src/sid-studio.js`, so any throw during startup still stops the whole studio with "SID failed to start". Audit what startup runs and what can throw (checks on stored or page state, DOM lookups, audio and MIDI setup, the module mounts in `studio-bootstrap.js`). Propose a safety net so a failure in one part falls back or disables only that part, logged in the studio trace. Plan first for the owner, then slices with tests and an iPad check. Plan: [agents/startup-errors-plan.md](agents/startup-errors-plan.md).
- [x] Add register-level tests for independent note allocation across three SID chips, deterministic oldest-voice stealing, Unison transitions, and panic/release.
- [x] Correct whole-note synchronized LFO rate conversion; 4/1, 2/1, and 1/1 correspond to 16, 8, and 4 beats per cycle.
- [x] Improve iPad panel-width-responsive LFO controls and suppress duplicate key release after pointer capture ends.
- [x] Run CI on the regression PR: 35 tests passed, zero failures (2026-11-04).
- [x] Complete real iPad Safari audio/layout verification (owner, verified on iPad 2026-12-04).
- [x] Confirm the GitHub Pages deployment of PRs #39 and #40 (commit `ec25e9c`, November 4, 2026).

The [audio-clock investigation](docs/audio-clock-lfo-investigation.md) tracks extending worklet-rate modulation beyond filter/volume/resonance. Spectrum analyzer, oscilloscope, and spectrogram remain separate roadmap items. Triple-SID engines are shipped (see below).

## November 5, 2026: latency report and neutral Game Arp reset

- [x] Inspect the supplied iPad screen recording: visible keyboard presses and captured attacks are about 0.9–1.0 seconds apart in multiple examples. This is **recorded A/V separation**, not proof of device speaker latency; iOS screen recording can affect A/V synchronization.
- [x] Make new/reset Game Arp sequences neutral: 16 zero-offset steps, every gate ON, 75% note length. Preserve explicitly saved user patterns.
- [x] Flush note-on SID register batches immediately in the input handler rather than deferring to a microtask.
- [x] Add opt-in in-app timing diagnostics that compare input-to-worklet acknowledgment, reSIDfp render cost versus audio quantum budget, and browser-reported output latency. Do not mislabel any of these as physical speaker latency.
- [x] Keys and arps feel immediate on iPad (arps on and off, speakers and headphones) (owner, verified on iPad 2026-12-04). Further measurement moved to one item in the next section.

## Keyboard-to-audio latency (good in practice; measure if complaints return)

**Goal:** Minimize the delay between touch/keyboard press and the first audible SID sample on iPad Safari and desktop browsers. Preserve authentic reSIDfp rendering, without falling back to prototype audio.

Distinguish **in-app timing** (footer, Diagnostics Activity log, worklet metrics) from **perceived speaker output** and from **intermittent browser audio-path drift** (meters on time, sound late; fresh tab recovery — see [latency-investigation.md](docs/latency-investigation.md)).

### Investigation

- [x] Complete **Step A:** [desktop-chromium-qa.md](docs/desktop-chromium-qa.md) on current production; file whether lag reproduces on Chromium or is Safari/session-specific. Closed by owner (2026-11-29). Agent CI smoke: [agents/roadmap-step-a-chromium.md](agents/roadmap-step-a-chromium.md). The measurements below stay open.
- [x] Owner reports keys and arps feel immediate on iPad (2026-12-04).
- [ ] **If latency complaints return:** measure touch → register dispatch → worklet receipt → first PCM sample separately on iPad Safari and desktop Chromium (with `baseLatency`/`outputLatency`), compare Game Arp's first note with direct keys, and add regression tests for any fix. Until then the earlier measurement tasks are closed.


## LFO modulation (shipped)

**Goal:** Three independent LFOs modulate continuous parameters per engine without overwriting saved base slider values. See [live-sid-engine.md](docs/live-sid-engine.md) for scheduling split (worklet vs main thread).

**Shipped on `main`:**

- [x] **LFO 1–3** with enable, rate, sync, depth, target, and **engine scope** (`all` or SID 1–3).
- [x] Waveforms: sine, triangle, sawtooth, square, **sample-hold** (`src/lfo-modulation.js`).
- [x] Targets: cutoff, resonance, volume, pulse width, detune, ADSR stages, PWM depth/rate — with pulse-only gating and unison gating for detune.
- [x] **Summation** when multiple LFOs share a target (offset sum + clamp).
- [x] **Stationary-thumb** UI and effective-value readout ([modulation-center](#modulation-center-shipped) below).
- [x] **Filter/volume/resonance** modulation on the audio clock in the worklet (`useAudioClockLfo=true`); presets persist LFO blocks in v5.
- [x] Automated waveform, routing, sync-division, and modulation-track tests.

**Still open:**

- [x] LFOs on the SYNTH page in the redesign (replaces the planned dedicated tab).
- [x] iPad Safari verification for simultaneous LFOs, touch on modulation sliders, and ADSR/PWM paths (owner, verified on iPad 2026-12-04).
- [x] **Bug fixed:** an LFO routed to **Pan** did not change the pan in playback (owner, iPad, 2026-12-04). The 60 fps loop only redrew the slider; it now posts the modulated pan to the chip when the value changes.
- [x] **Bug fixed:** a **drum LFO** on cutoff, resonance or volume did nothing between hits: the worklet skips drum chips and the main thread wrote no drum filter. The frame loop now adds the LFO offset to the drum SID's bus/lane filter and writes when the registers change.
- [ ] Extend audio-clock modulation to remaining targets or reduce stepping ([audio-clock investigation](docs/audio-clock-lfo-investigation.md)).

## Voice allocation controls (shipped)

**Design and implementation:** [Voice allocation layout](docs/voice-allocation-layout.md). The approved compact Voice Assign, Voices and Unison selectors and a full-width Detune slider are implemented in the same PR. Existing styling and keyboard are retained. **Spread remains excluded.**

- [x] Plan a compact **Voice Assign** selector: **Mono, Legato, Duo, Poly**.
- [x] Define **Voices** (1–9 total hardware oscillators) separately from **Unison** (1–Voices stacked layers per note), with **Detune** in cents.
- [x] Specify a compact, wrapping inline group of **content-sized** Voice Assign, Voices and Unison selectors with **Detune on a full-width row**, retaining the current Sound tab, iPad/desktop keyboard visibility, and accessible touch targets.
- [x] Document the desired allocation, note ownership, clipping/voice limits, legato envelope behavior, and preset/LFO interactions without changing the audio engine.
- [x] Voice Assign through PR #50: nine-oscillator budget, per-note Unison stacks, Detune (no stereo Spread).
- [x] Voice ownership, oldest-stack stealing, Mono retrigger, Legato pitch-only transitions; presets **v5**.
- [x] iPad playback and layout verification (owner, verified on iPad 2026-12-04).

**Scope decision:** No stereo **Spread** (detune-as-width) milestone. Per-engine **pan** and triple SID cards are shipped separately.

**Open (Edward, Raiden hardware test 2026-12-11):**

- [x] **Active Voices:** voices that are sounding glow at full brightness; allocated but idle voices are dimmer. Hardware check still open.
- [x] **Aftertouch button:** moved from the LFOs header to **VOICES**, under **Assign**, level with **Velocity**.

## Modulation-center (shipped)

**Goal:** Readable modulation without moving slider thumbs during playback.

- [x] Base value + units always visible; thumb is the editable center; green track shows effective value; worklet posts `modulation-display` for live filter readouts.
- [x] iPad Safari touch and numeric readability (owner, verified on iPad 2026-12-04).

## Three independently configurable SID engines (shipped; polish open)

**Goal:** Use **one, two, or three separate SID sound engines** in a session, each with independent settings, while keeping master keyboard, arpeggiators, and voice allocation understandable.

**Architecture (2026-11):** Three reSIDfp chips still back up to **nine** oscillators (three per chip). The UI exposes **three always-visible engine cards** with per-chip enable, model, waveform/ADSR/PWM, filter, pan, volume, meters, and pitch envelope. **Note routing:** **SID 1**, **All (shared voices)**, or **Layer (per SID)**. LFO targets can scope to **all** or **SID 1–3**. Preset format **v5** stores `sound.engines[]` and `performance.routing`.

### Gate 1: design — done (see [triple-sid-ui-mockup.md](docs/triple-sid-ui-mockup.md))

- [x] Always-visible **SID 1–3** cards (no add/remove; max three).
- [x] **Master** scope: voice assign, Voices/Unison/Detune, keyboard, arps, BPM, Stop all, record.
- [x] **Per-engine** scope: enable, 6581/8580, voice, filter, pan, volume, pitch envelope.
- [x] Routing design: shared pool vs layer vs SID-1-only; wireframe in repo docs.
- [x] LFO allocation: global LFOs with per-engine target (`engines: '1'|'2'|'3'|'all'`).
- [x] Migration: legacy presets upgrade to three engines with settings on SID 1.

**Illustrative information architecture, not a final layout:**

```text
 MASTER: BPM   Keyboard   Arpeggiators   Stop all   Output
 SID DEVICES: [SID 1 ●] [SID 2] [ + Add SID (max 3) ]
 SELECTED:    SID 1  |  MOS 6581  |  Enabled  |  Volume  |  Pan
              Wave/voices  |  ADSR  |  Pulse/PWM  |  Filter
 MODULATION:  LFO 1–3  |  Target: SID 1 · Cutoff
```

### Gate 2: implementation — done

- [x] Explicit three-engine model in `sid-engines.js` / presets v5.
- [x] Route keyboard and arpeggiators per `performance.routing`; layer mode stacks chips (see layer factory presets).
- [x] Independent per-engine 6581/8580 and filters without resetting siblings (live register path).
- [x] Automated tests: engine panels, routing, presets, polyphony; CI deploy on `main`.
- [x] **Layer voice ownership** ([#94](https://github.com/meadestreet/Project6581/pull/94)): `layerStacks` / `noteOnLayer` per chip in Layer mode—muting or disabling one engine does not steal voices on siblings (regression tests in `test/unison-sid-controller.test.js`).
- [x] **iPad:** Layer mode, all routing modes, pan/clip, page switching with held notes (owner, verified on iPad 2026-12-04).
- [ ] Future: optional “single focused SID” compact layout (roadmap UI refinement), not a return to one hidden engine.

**Completion checks:** Layer routing plays predictable stacked notes; muting or disabling one engine does not corrupt others; device QA recorded in [ipad-safari-qa.md](docs/ipad-safari-qa.md).

## Master effects (FX) — shipped

> Since 2026-12-16 the single chain below is two chains (Synth, Drums) and a master stage. See [Planned: separate effect chains and insert effects](#planned-separate-effect-chains-and-insert-effects) and [agents/fx-chains-plan.md](agents/fx-chains-plan.md).

**Goal:** Add a real **Effects** workspace — not decorative mockup buttons — with a focused set of post-SID (or master-bus) processors that musicians can hear while playing and save in presets.

**First processors (owner priority):**

- [x] **Compressor** — threshold, ratio, and makeup on the master bus, bypassed by default (2026-11-29). Phaser is still open. iPad listening is still open.
- [x] **Distortion** — voice, drive, tone, presence, mix, and level on a clip before the compressor, bypassed by default (2026-11-29). Metal, Crunch, and Fuzz share the bus. Presence is the 3 kHz bite and starts at each voice’s own setting. This is the mixed output, separate from chip pulse width. iPad listening is still open.
- [x] **Delay** — tempo-synced echoes after the compressor, following master BPM, with feedback and mix. The dry sound stays full. Bypass closes the send (2026-11-29). iPad listening is still open.
- [x] **Phaser** — swept notches or a flanger, with stereo and feedback that can scream, after distortion and before the delay. The compressor stays last on the bus (2026-11-29). iPad listening is still open.
- [x] **Buses** — Both keeps one insert chain on the whole mix. Split gives SID 1–3 and SID 4–6 their own distortion, phaser, and delay. The compressor stays last on the sum (2026-11-29). Replaced by input routing (2026-12-03): one chain, with Keys (SID 1–3) and Drums (SID 4–6) on or off; a bus that is off skips every effect, both off is Bypass. Old split patches load as the shared chain. iPad listening is still open.
- [x] **Limiter** — last in the chain: input gain (0–12 dB), ceiling (−12–0 dB, default −0.3), release (10–1000 ms). A fast compressor pulls peaks to the ceiling and a hard clip at the ceiling catches overshoot, so the output never exceeds it. Off by default, so older patches sound the same (2026-12-03). iPad listening is still open.
- [x] **FX meters** — stereo peaks after each effect and gain reduction for the compressor and limiter, from a meter worklet with no outputs, posted about 29 times a second (2026-12-03).

**Engineering notes:**

- [x] Implement in the **AudioWorklet / Web Audio graph** after reSIDfp mix, preserving authentic per-note SID rendering (no WASM core change unless a measured defect requires it). The compressor uses a parallel dry path so bypass adds no lookahead. Distortion is a parallel waveshaper ahead of it, so bypass also skips the shaper’s oversample delay. Drive is a clip with a high shelf into it and a mid scoop. Metal scoops deep and clips unevenly, Crunch eases both, and Fuzz clips evenly with the mids left in. Presence is its own 3 kHz shelf. Compensation holds the loudness near the dry signal. Tone opens to 14 kHz by default. The delay follows the sweep and tracks the master tempo while Sync is on. The compressor is last, so it levels the sweep and the echoes. The chain takes the mixed stereo output; with only Keys or only Drums on it takes that stem (SID 1–3 or SID 4–6, each divided by six like the mix) and the other stem goes straight to the output. Bypass is a straight wire. Speakers, WAV, and M4A use the post-compressor output (2026-11-29).
- [x] Persist FX parameters in preset schema (version bump when shipped); factory presets ship sensible off/default states. Schema v6 stores `sound.fx`. A missing block bypasses every effect. A saved preset that predates the delay gains a bypassed delay on load (2026-11-29).
- [x] iPad-safe touch targets, On per effect, Bypass, limiter and meters on the FX page (U8, E5–E7).
- [x] Regression tests for preset round-trip, bypass (bit-exact) and offline render checks.

**Completion checks:** User can enable each effect from a dedicated FX area, hear the change on live play and arps, save/recall with presets, and disable all FX without altering SID register behavior.

## Drum sequencer — shipped

16-step sequencer for kick (SID 4), snare (SID 5), closed and open hat (SID 6), with its own clock synced to master BPM ([agents/roadmap-drum-sequencer-ui.md](agents/roadmap-drum-sequencer-ui.md)).

- [x] DRUMS page: pattern grid, Preview/Stop, Sync and Rate, lane mute/solo and levels, groove import/export.
- [x] Each drum SID: own sound per lane, waveform mixes, pitch envelope (incl. noise), filter, pan, boost, model and drum LFO (E1–E4); drum sound editor and pads.
- [x] Patterns and kits saved in presets and groove files; behavioral tests for the clock, lanes and coexistence with the arps.
- [ ] Sound and kit work continues in [better drum sounds and more drum kits](#planned-better-drum-sounds-and-more-drum-kits).

## Drum level boost — shipped, then removed (0.169.0: the Drums trim carries the level)

- [x] Per-drum-SID **Boost** 0 / +6 / +12 / +18 / +24 dB, default **+18 dB** (`outputBoostDb`, `DRUM_BOOST_DB`), applied before the mix; meters and recording include it.
- [x] iPad listening pass at the default boost (owner, 2026-12-04): **the kick is hard to hear next to a loud PWM lead.** Tracked under better drum sounds below (sound design and EQ, not the boost default).

## Drum SID sections laid out like the synth (built 2026-12-12; iPad pass open)

**Goal:** the DRUMS page's drum SID sections follow the SYNTH page's design, with their main controls on the page (owner, 2026-12-11). Design and plan: [agents/drums-page-design.md](agents/drums-page-design.md), [agents/drums-page-plan.md](agents/drums-page-plan.md).

- [x] Design (#350): one column per drum SID; lane levels in the Pattern lane heads; pulse, pitch envelope and LFO in panels from chips; SID 6 Closed hat | Open hat pill in the header; no On, M/S or meter in the columns (owner's changes during the build).
- [x] Build by adopting the existing drum controls (#351–#355): horizontal fader (S1), lane heads (S2), columns (S3), chip panels (S4), drum sound editor removed (S5).
- [x] Stable layout: no reflow when the hat, wave or pulse state changes (checked in the browser smoke).
- [ ] iPad pass ([ipad-ui2-qa.md](docs/ipad-ui2-qa.md), DRUMS).
- [x] Each drum SID's **On** switch: decided 2026-12-15, drum SIDs are always on (#410).
- [x] Move the drum SIDs' LFO controls into a pop-up panel (owner, 2026-12-16): the pop-up opens beside its SID's column.

**Completion checks:** the owner signs off an iPad pass; each drum SID's main sound controls are reachable without opening anything; existing drum tests and fixtures pass unchanged.

## Drum hits on time (SID envelope delay)

**Found 2026-12-11 while fixing drum clicks.** Most drum hits sound about 33 ms after their step, and now and then one sounds on time. It is the SID's envelope delay ("ADSR bug"): the envelope's rate counter is never reset, so when a gate opens while the counter is past the attack rate's value, the attack waits for the counter to wrap (32,768 cycles, 33 ms). reSIDfp emulates it. Measured in the Node render: closed hat on every other step, delays of 0 and 31.6–33.7 ms.

C64 music drivers avoid it with a **hard restart**: gate off and ADSR `$0000` two frames before the note (GoatTracker's HR/gate timer, Furnace's envelope reset time). A live pad has no two frames of warning, so:

- [x] **Rotate the three voices of each drum SID** (Edward's idea, 2026-12-11; built 2026-12-12 in the worklet, `drumVoices` in `src/residfp-worklet.js`): each hit plays on the next voice. The previous voice is restarted (`SR` and `AD` `$00`) when the next hit arrives, so it is rested two hits later; that is also the choke (one hit at a time per drum SID). Works for pads and the sequencer, page and worklet timing, threaded render on or off.
- [x] **The one-in-ten miss** (found while building): for one cycle after the gate the SID compares the rate counter with the decay rate, so even a rested voice was late one time in ten. The gate is written with decay = attack and sustain 15; the real `AD` and `SR` follow one block later.
- [x] Measured in the Node render (`npm run drum-audio:timing`, in CI at 48, 44.1 and 96 kHz): 112 hits in six patterns, 90 late (31–35 ms) before, 0 after (−2.5…+2.3 ms).
- [x] **Clock offset** advice removed from the DAW routing guide.
- [ ] **By ear on Raiden and iPad.** With every hit on time the envelopes run as set: closed and open hats are shorter and quieter than the late hits were (closed hat peak about −5 dB), the snare a little louder. Adjust the kit's levels and decays if wanted ("better drum sounds" below).
- Limit: hits less than about 20 ms apart on one drum SID can still be late (a restarted voice needs 40 ms).
- [x] **Synth and arp notes on SID 1 to 3** had the same delay (measured 2026-12-31: most arp notes 31 to 34 ms late). The worklet gets an arp's voices ready 37 ms before each step, and rests a voice once its release has ended, so arp notes and live notes after a pause start on time (`npm run synth-notes:timing`, in CI: 1,209 notes, none late). Patches with an attack of 38 ms or more are left as they were. Plan: [agents/synth-notes-on-time-plan.md](agents/synth-notes-on-time-plan.md).
- [ ] **Played notes that follow each other quickly** are still about 33 ms late on patches with one voice (measured 2027-01-01). The plan: the SID's three voices take turns, as the drums do. Waiting for Edward's OK: [agents/played-notes-take-turns-plan.md](agents/played-notes-take-turns-plan.md).

## Planned: better drum sounds and more drum kits

**Goal:** The drums sound good in a mix and there is more than one kit to choose from. Today there is a single factory kit, **Factory 6581** (`defaultDrumKit()` in `src/drum-step-sequencer.js`): kick on SID 4, snare on SID 5, closed and open hat on SID 6. Each lane points at a factory sound (`presetId`) plus level, pitch offset and voice overrides.

**Sound pass (existing kit)**
- [ ] Listening pass on iPad and headphones: kick body and click, snare noise vs tone, hat length; compare against classic C64 game drums and a DR-660-style reference.
- [ ] Retune resonance and filter for snare/clap (carried over from #175's "resonance refresh"), using each drum SID's own filter. Factory 6581 snare and Electro clap retuned by ear from a listening page (Edward, 2026-12-20): the snare is now "Fat" (a square-wave frame, then noise through a 5 kHz low-pass on SID 5), the Electro clap "Snap" (high-pass 1 kHz). The other kits' snares and claps are unchanged.
- [ ] Use what shipped since #175: per-lane waveform mixes, pitch envelopes on noise (E4), the Snare pitch template, per-SID drum LFOs (E1), FX input routing for drums.
- [x] **Kick is hard to hear** next to a loud PWM lead (owner, iPad, 2026-12-04). The Factory 6581 kick was a 4 ms click. It is now "Punch": a noise tick, a falling pulse and a low triangle body, chosen by ear from three on a listening page (Edward, 2026-12-30). The other kits' kicks are unchanged.
  - [ ] Checked on the iPad.

**More kits**
- [x] Define a factory kit list (name, four lanes, SID model per drum chip, boost, optional drum LFOs), validated like `validateDrumKit`. `src/drum-kits.js` (K1, #359).
- [x] Ship several kits with distinct characters: Factory 6581, Clean 8580, Electro (pulse; sync and ring aren't available on drum lanes) and Percussion (toms, rimshot, clap in place of hats) (K2, #361). A lo-fi noise kit is not made yet. The sounds are drafts until the listening pass (K5).
- [x] Kit picker on the DRUMS page (design-system picker), applying the kit to the lanes and drum chips without changing the pattern (K3, #362).
- [x] Kits travel with grooves, and with presets saved with **Include drum kit and pattern**; old grooves keep their saved kit. Groove files now carry SID 4–6 model, boost and filter (`drumSids`, K4b); grooves saved before that still load (SID 4 only, from `drumEngine`).
- [x] Eight game and industrial kits (12 factory kits in all): Arcade Blaster, Boss Fight, Space March, Lo-Fi Noise, Factory Floor, Power Station, Scrapyard and Glitch Bot. Each lane reshapes a factory drum sound (combined SID waves, ADSR, pulse width, stepped or falling pitch envelopes); Factory Floor and Glitch Bot also move a drum filter with an LFO. Drafts until the listening pass (K5).
- [x] Eleven factory grooves, each a pattern with a factory kit, read-only beside My grooves in the Groove library; groove ▲ ▼ step through them first ([plan](agents/factory-grooves-plan.md)). Edward's first listening pass revised eight of them (G2).
- [x] Drum "wave steps": a per-hit table of up to 8 frames (waveform, pitch, pulse width, gate), so drum sounds can switch waveform frame by frame like classic SID drums. See [drum reference notes](agents/drum-reference-notes.md). The Steps segment in each drum SID's wave row opens them; factory kits use them (#443). SID 1–3 got the same steps for synth notes: the **Step** segment under each SID's waves (board "Wave steps on SYNTH", A).
- [x] User kits: save the current lanes as a named kit; import/export. My kits in the Kit picker and the **Kit library** (Kits…) with Save, Save as…, Rename, Delete, Export, Export all and Import… (K8 #367, K9 #368, K10 #369). iPad check open.
- [x] Synth presets leave out the drums unless saved with **Include drum kit and pattern** (remembered); factory sounds no longer change the drums (K6 #365, K7 #366). iPad check open.

**Completion checks:** The owner signs off the reworked default kit on iPad; at least four factory kits are selectable and sound distinct; switching kits keeps the pattern playing in time; kits round-trip through presets and groove files; tests cover kit validation, kit switching and old grooves.

**Related:** [drum level boost](#drum-level-boost--shipped), [factory Drums bank](#priority-1-follow-up-c64-game-inspired-factory-sounds), closed #175 (drum architecture research, kept in the PR for reference).

## Drafts while auditioning sounds — shipped

**Goal (owner, 2026-12-13):** Audition patches, kits and grooves quickly while the drums or a synth sequence keep playing, without losing changes.

Plan: [agents/drafts-plan.md](agents/drafts-plan.md) (slices D1–D7, #373–#379 and this docs slice). A preset loaded while the synth sequence plays keeps the playing phrase; grooves got a Groove library, and kits and grooves got ▲ ▼ to step through them. Still to do: the iPad listening pass in [docs/ipad-ui2-qa.md](docs/ipad-ui2-qa.md).

- [x] When a preset, kit or groove with unsaved changes is replaced by loading another, keep the changed one as a **draft** automatically instead of asking or discarding.
- [x] A **Drafts** section in each load/save dialog (Preset library, Kit library, grooves), most recent first; keep up to **20** drafts, dropping the oldest.
- [x] **Save draft** in one click: it asks for a name (the draft's name, ready to edit) and saves it as a normal preset, kit or groove.
- [x] Loading keeps the drum pattern and the synth sequence playing, so sounds can be switched mid-phrase.

## Planned: advanced mode (full SID control)

**Pinned (owner, 2026-12-18):** a mode for detailed work on everything the SID can do, beyond the everyday pages.

- [ ] A full-sheet designer with tabs, like the pitch designer: wave steps as their own tab (board "Wave steps on SYNTH", option D), beside the pitch envelope and vibrato.
- [ ] Edit each oscillator of a SID on its own (wave, pulse width, ring and sync per voice), not only the SID as a whole.
- [ ] Today's pop-ups stay for quick edits: the SYNTH Step segment and the drum Steps segment open the steps pop-up.

## Planned: separate effect chains and insert effects

**Goal (owner, 2026-12-16):** Synth and drums each get their own effect chain, in an order you choose, with a master stage after them; per-SID insert effects follow. Plan: [agents/fx-chains-plan.md](agents/fx-chains-plan.md).

- [x] Measure what effects cost: Diagnostics → Effects cost (#417).
- [x] Effects that are off cost nothing (#418); safety limiter and its 6 ms removed (#419).
- [ ] iPad and Mac numbers from Effects cost (owner). iPad done (Safari 27, 48 kHz, 2026-12-18): everything on in both chains and the master stage 7.7% load, 26.6 ms; routing alone 4.6%. Mac still to measure.
- [x] Phase 1: Synth chain, Drums chain and master stage (#421–#424), the Drums chain saved with kits and grooves and the FX page with taller faders (#429), effects reordered by dragging the lane buttons (#430). Device checks open: [docs/ipad-ui2-qa.md](docs/ipad-ui2-qa.md), FX.
- [x] Align chains (X6): a preference, off by default (Edward, 2026-12-17).
- [x] Chain EQ: a three-band EQ in the Synth and Drums chains, with curves, a spectrum of both chains, band Listen and Fit (Edward, 2026-12-20; built 2026-12-24 and 2026-12-25): [agents/fx-eq-plan.md](agents/fx-eq-plan.md). Open: tuning Fit by ear, and the device checks in [docs/ipad-ui2-qa.md](docs/ipad-ui2-qa.md), FX.
- [ ] Phase 2: per-SID insert effects. Planned, not scheduled: [agents/fx-sid-inserts-plan.md](agents/fx-sid-inserts-plan.md).
- [x] Pick the effect in a slot (Edward, 2026-12-24). Plan: [agents/fx-slot-picker-plan.md](agents/fx-slot-picker-plan.md), approved and built 2026-12-29 in three steps: each effect its own audio stage, a chain can hold two of an effect, and the list on FX. Device checks open: [docs/ipad-ui2-qa.md](docs/ipad-ui2-qa.md), FX. At most two of each effect in a chain, and a picked effect is always on (Edward, 2026-12-28).
  - Tap and hold an effect button in a lane at the top of the FX page to open a list of effects, and pick a different one for that slot. A short tap still switches the effect on and off, and a drag still reorders.
  - A chevron on each effect button opens the same list, so it is visible that the slot can be changed and there is a way in that needs no tap and hold (keyboard, VoiceOver).
  - Duplicates are allowed: the same effect can sit in two slots of a chain, each with its own settings (two delays, say).
  - Settings are kept: an effect that is replaced keeps its settings with the chain, and picking it again brings them back.

## Planned: load and save Game Arp sequences

**Goal (owner, 2026-12-13):** Keep Game Arp sequences of your own and load them back, as kits and grooves are for the drums.

- [x] Save the current Game Arp sequence (steps, length and rate) as a named sequence, and load it back: Sequences… on the SEQ page (#414, #415).
- [x] Import and export sequences as files (#415).
- [x] Sequence drafts: hand-changed steps are kept when a library load replaces them.
- [ ] iPad check of the Sequence library (owner; see [docs/ipad-ui2-qa.md](docs/ipad-ui2-qa.md), SEQ).
- [x] Decide how saved sequences fit with presets, which already carry a sequence, and with the kept phrase while auditioning ([drafts plan](agents/drafts-plan.md) D1). Plan: [agents/game-sequences-plan.md](agents/game-sequences-plan.md) (approved 2026-12-16; slices G1–G5).

## Planned investigation: audio-clock LFO scheduling

**Goal:** Replace main-thread timer-driven SID modulation with timing derived from the audio engine, without increasing audible latency or undermining future multi-SID operation.

- [ ] **If stepping or jitter becomes audible:** measure the 60 Hz main-thread path against audio-clock scheduling on iPad and desktop (jitter, CPU, artifacts, BPM sync, phase continuity), then move the affected targets to the worklet with deterministic timing tests. Filter, volume and resonance already run on the audio clock; drum LFOs are computed per drum SID.

## Planned: audio visualization instruments

**Goal:** Provide optional, low-overhead visual feedback for authentic SID output, using a recessed hardware-instrument display consistent with the Commodore 64C-inspired interface.

- [ ] Prototype a real-time spectrum analyzer using Web Audio `AnalyserNode` on the existing SID audio output; display frequency versus magnitude, with readable frequency markers and sensible dB scaling.
- [ ] Evaluate a time-domain oscilloscope for examining SID waveforms, pulse-width changes, and envelopes.
- [ ] Explore a scrolling spectrogram for viewing harmonics, filter sweeps, and LFO modulation over time.
- [ ] Keep visualization optional and pause rendering when hidden, backgrounded, or disabled; avoid adding audio latency or disturbing playback.
- [ ] Measure rendering overhead on iPad Safari and desktop, including multi-SID configurations; choose FFT size, refresh rate, and display resolution based on evidence.
- [ ] Consider whether combined output and per-SID views are useful once independent SID chips are supported.
- [ ] Ensure the display is responsive, accessible, and styled as a recessed instrument panel without consuming essential control space.

**Completion checks:** Spectrum visualization accurately follows SID audio, can be disabled without affecting synthesis, and meets device-level performance and usability checks. Oscilloscope and spectrogram are follow-on options, not prerequisites.
