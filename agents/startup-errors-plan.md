# Startup errors: one broken part must not stop the studio

Status: done (S1–S4, 2026-12-14). ROADMAP item "Review startup errors".

## What happens today

- `bootSidStudio()` (`src/studio-bootstrap.js`) calls `startSidStudio()` inside one `try`. If anything throws, the status line reads "SID failed to start: …" and nothing else runs.
- `startSidStudio()` (`src/sid-studio.js`) is one function of about 3,100 lines. It wires state, about 30 panels and prefs, MIDI and the preset library, then calls `startSid()` (the audio engine) **on its last line**. Any throw earlier stops the audio engine from starting at all, even when the broken part is a help button or a meter.
- About 175 places call `$('someId').something` with no check that the element exists; one renamed or missing element is a fatal error.
- The UI v2 page mounts are one promise chain: shell → SYNTH → SEQ → DRUMS → pads → FX. If SYNTH throws, SEQ, DRUMS, pads and FX are never mounted, and the rejection is never caught or logged.
- Nothing listens for `error` or `unhandledrejection`, so failures after startup leave no trace in Diagnostics.

Already safe (no change needed): stored drum kits, grooves, presets, drafts and keyboard velocity are read inside `try` and fall back to empty or the default; page state is repaired with defaults (#384); form controls are reset to markup before startup (#383).

## Core and optional parts

**Core** (failure is still fatal, because the studio cannot make sound without it): the engines and voice state, transport, keyboard, sequencers, master FX publication, `startSid()`.

**Optional** (failure turns off that part only): every panel, meter and pref listed below. Each has a stub with the same methods doing nothing, so later code keeps working.

| Part | Mount | Stub methods |
| --- | --- | --- |
| Diagnostics | `mountDiagnosticsPanel` | `afterNoteEvent`, `isVisible`→false, `refresh` |
| Master meter | `mountMasterLoudnessMeter` | `update` |
| Help | `mountHelpDialog`, `mountHelpTriggers` | `openHelp` |
| Editor tabs | `mountEditorTabs` | none |
| Chord UI | `mountKeyboardChordUi` | a function that does nothing |
| Drum kit library | `mountDrumKitLibrary` | none |
| Drum voice panels | `mountDrumSlotVoicePanels` | `render` |
| Drum bus meters | `mountDrumBusMeters` | `update` |
| Generator LEDs | `mountGeneratorLeds` | none |
| Groove library | `mountDrumGrooveLibrary` | none |
| Prefs dialog and audio prefs | `mountPreferencesDialog`, `mountAudioOutputPref`, `mountAudioBufferPref`, `mountAudioSampleRatePref`, `mountFxDcBlockPref`, `mountReleaseSilencePref`, `mountWorkletDrumTimingPref`, `mountWorkletGameArpTimingPref` | each pref returns its default (for example `latencyHint`→'interactive', `enabled`→the markup default) |
| MIDI | `mountMidiInput`, clock prefs | `profile`→null, `settings`→defaults, `releaseAll`, `syncClockListeners` |
| Preset library | `mountPresetLibrary` | `refreshDirty`, `selectedKind`→null, `userCount`→0, `selectFactoryPreset`, `loadLabDraft` |
| UI v2 pages | `mountSynthPage`, `mountSeqPage`, `mountDrumsPage`, `mountDrumPads`, `mountFxPage` | none (the v1 controls underneath still work) |

## Slices

Each slice is its own PR, with tests, lint, the smokes and an iPad check. All are `fix:` (patch).

**S1. Safety net and UI v2 pages** (done)
- New `src/startup-guard.js`: `createStartupGuard({trace})` returns `part(name, fn, stub)`. `part` runs `fn`; on a throw it records `{part,message}`, traces `startup-part-failed`, and returns `stub`. It also returns `failed()`, the list of failed parts.
- `bootSidStudio` creates the guard and the studio trace before `startSidStudio`, and passes both in.
- Mount each UI v2 page on its own (`Promise.allSettled`, in the same order) through the guard, so one page failing leaves the others.
- Add `error` and `unhandledrejection` listeners that trace `uncaught-error` with the message and source. They only log.
- Tests: guard returns the stub and records the part; a failing page module doesn't stop later pages.

**S2. Optional parts in `startSidStudio`** (done; the audio prefs, MIDI clock prefs and SID engine panels stay unguarded because they are on the audio start path, so a stub could change how the engine starts)
- Wrap each mount in the table above in `part(...)` with its stub.
- When any part failed, light the Prefs button the way an engine problem does and show one line in Prefs → Engine status: "Some parts didn't start: Help, MIDI. Copy diagnostics and send them to Edward." The studio keeps playing.
- Fault injection for tests only: with test hooks on, `?failStartupPart=help` makes that part throw. A browser smoke (new `scripts/startup-guard-smoke.mjs`, in the optional browser smoke workflow) breaks each optional part in turn and checks that audio starts, a key plays and the Prefs alert is lit.

**S3. Clearer fatal failure** (done; the boot also wires the Prefs dialog on a fatal failure, because in UI v2 the status line lives in Prefs and Prefs could not open)
- If a core part still throws, keep "SID failed to start", but add a **Copy diagnostics** button (the existing diagnostics bundle, including the trace) so the report can be sent from the iPad.
- No automatic reset of saved settings: that would delete user data.

**S4. Missing elements** (done; `createElementLookup` remembers the last id it did not find, and a fatal null read names it, for example "(last missing element: #masterBpm)". A normal start misses only #tabLab and #labPanel, both on purpose)
- Replace `$('id').x` in core code with a lookup that names the missing id in the error, so a fatal message says which element is missing. No behaviour change otherwise.

## Out of scope

- Splitting `sid-studio.js` into modules. The guard works without it.
- Retrying a failed part. A reload is the retry.

## iPad check (each slice)

- The studio starts, plays and shows no alert in normal use.
- S2: with `?testHooks=1&failStartupPart=help`, the studio still plays, Help does nothing, the Prefs button is lit and Prefs names Help.
- S3: with a forced core failure, Copy diagnostics puts the report on the clipboard.
