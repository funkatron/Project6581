# SID Instrument Lab: implementation notes

Status: CLI-first foundation with exercised native capture and WASM WAV exports. The standalone browser Lab is a later milestone.

## Tooling

Build and dependency checklist: [sid-lab-tools.md](sid-lab-tools.md). Upstream versions and patches: [sid-lab-upstream.md](sid-lab-upstream.md).

## CLI-first workflow

Run `node scripts/sid-lab.mjs inspect path/to/tune.sid` to inspect a SID header; add `--json` for machine-readable metadata. Run `node scripts/sid-lab.mjs analyze path/to/events.json` to summarize timestamped register writes, or add `--json` for structured output. The analyzer accepts an array of `{cycle, chip, register, value}` objects, with zero-based chip and register indices. The optional native backend now produces these traces; build it with `bash scripts/build-sid-lab-capture.sh`. The `notes` command also segments gate-on/off intervals. All commands reuse browser-independent modules, which the eventual GUI can import directly.

## External playback protocol (Node CLI)

`node scripts/sid-lab.mjs capture tune.sid --backend /absolute/path/to/trusted-player --json > trace.json` delegates to a separately installed executable. The CLI sends one JSON object on stdin with `schemaVersion`, `subtune`, `maxCycles`, `maxEvents`, `timeoutMs`, and `sidBase64`. The executable must return `{ "events": [{ "cycle": 0, "chip": 0, "register": 4, "value": 33 }] }` on stdout. The native backend also returns `completion` with `reason`, `elapsedCycles`, `clock`, `clockHz`, and `truncated`. The elapsed horizon starts after machine boot and before tune init. `cycle-budget` is complete for the requested horizon. `event-limit` and `timeout` mark partial traces. Legacy backends can return just `events`. The CLI validates both forms. `analyze` and `notes` accept the resulting envelope. The process adapter has a wall-clock timeout and output-size limit. This protocol is **not itself a SID emulator**, and the instrumented native libsidplayfp executable has passed native fixture execution and trace-to-WAV replay in CI ([run 47372208942](https://github.com/funkatron/Project6581/actions/runs/47372208942)). Only point it at a trusted binary; subprocess isolation does not make arbitrary native executables safe.

## Reusing the existing reSIDfp engine

The new pure module `src/features/sid-instrument-lab/render-residfp-offline.js` instantiates the existing `dist/residfp.wasm` independently of the live AudioWorklet. It replays captured register events using `sid_write` and `sid_render`, reads interleaved stereo PCM via `sid_pcm_ptr`, and returns mono Int16 samples for the existing WAV encoder. This is a **headless renderer**, not a 6510 tune player. It currently supports PAL clock only, matching the bridge's hardcoded 985248 Hz clock. Write scheduling is quantized to audio frames, not cycle-exact. Voice filtering retains chip-wide filter writes but cannot guarantee a perfect isolated stem because SID voices share circuitry and may use sync/ring modulation. A conditional real-WASM audio smoke test runs when `dist/residfp.wasm` is present; otherwise it skips. Tone and original three-voice fixtures have been verified through native capture and WASM replay. Listen to full-chip and isolated-voice examples from `node scripts/sid-lab-listening-samples.mjs`. The resulting recordings still share filter circuitry and are sample-quantized.

## CLI WAV export

`node scripts/sid-lab.mjs wav trace.json --out voice.wav --chip 0 --voice 1` uses the existing `dist/residfp.wasm` and WAV encoder to render a captured register trace. `--wasm path` selects a different compiled bridge. Voice isolation is approximate and the renderer currently outputs mono PCM. To run the real-WASM smoke test, make sure `dist/residfp.wasm` exists before running `node --test test/sid-instrument-lab-real-wasm.test.js`. If the artifact is absent, the test is skipped, not passed.

## libsidplayfp playback feasibility probe

`scripts/sid-lab-playback-probe.mjs` exercises a separately installed `libsidplayfp-wasm` package using its documented `SidAudioEngine({ engine: 'residfp' })` API. After installing the package locally without committing dependency changes, run `node scripts/sid-lab-playback-probe.mjs /path/to/Commando.sid --subtune 1 --seconds 2`. The probe loads the tune, renders interleaved PCM, measures peak amplitude, reads final register snapshots, and disposes the engine. It does **not** produce the cycle-timestamped trace required by Instrument Lab. That requires instrumenting the native SID write path. A successful unit test with an injected fake engine is not proof of real SID playback; record actual probe results separately. RSID tunes may require legally obtained C64 ROMs. Do not commit ROMs or copyrighted tunes. The library is GPL-2.0-or-later.

## Goal

Provide an independent, touch-first Project6581 workspace to inspect .sid music, isolate SID voices, capture timed register activity, and export audio and reusable instrument definitions. This is a standalone sub-application in the same repository and distribution, approved by the owner on 2026-12-04.

## Sub-application boundaries

- Target a dedicated `/Project6581/lab/` entry point, with independent UI, state, playback transport and audio lifecycle.
- Share pure SID utilities, reSIDfp and WAV encoding where practical; do not import the synthesizer application bootstrap or live audio state.
- Defer direct preset transfer and deep synthesizer integration. File-based interchange can be designed later.
- Complete the native capture-to-WAV proof before browser playback and UI work. A browser-compatible isolated playback backend remains a separate milestone.

## Architectural boundaries

- Keep arbitrary SID 6510 program execution in a dedicated, sandboxed playback/emulation layer. **Never** execute SID music data in the live synth worklet.
- The header parser is pure and synchronous. It reads PSID/RSID metadata, including subtunes, addresses and flags, but does not interpret machine code or produce audio.
- Playback should run outside the main live-performance audio lifecycle. Prefer a worker or isolated process with bounded CPU/time/memory budgets and explicit stop/cancel. The existing Node process supervisor enforces wall-clock and output-size limits. Native capture additionally stops before scheduler events beyond the cycle horizon.
- Capture register writes with timestamps and chip identity. Model multi-SID tunes and global filter registers explicitly.
- Voice isolation is not instrument extraction: a voice can change instruments throughout a subtune, and the chip filter is shared.
- Preserve exact event traces when exporting simplified Project6581 presets, noting any fidelity loss.
- Reuse the existing WAV encoder only after producing isolated, validated PCM samples.
- Keep control locations stable when expanding panels or switching voices; follow agents/ui-stable-layout.md.

## Milestones

### M1: File loading and voice isolation
- [x] Add standalone PSID/RSID metadata reader with tests
- [x] Add CLI for metadata inspection and supplied register traces
- [x] Add pure register-event voice analysis with tests
- [x] Add note-candidate segmentation and CLI command
- [x] Define a bounded, abort-aware backend capture contract
- [x] Add external process capture protocol and CLI wiring with tests
- [x] Add headless reSIDfp WASM trace renderer with mocked-WASM tests
- [x] Run CLI WAV export against actual native fixture events and reSIDfp WASM
- [x] Verify recurring bass, melody, percussion and shared filter writes with an original music fixture
- [x] Compare native PCM against replay on the original fixture and three PAL HVSC subtunes ([measurements](../docs/sid-lab-replay-fidelity.md))
- [ ] Provide cycle-level writes and sinc resampling in the isolated browser playback backend
- [ ] Add an Instrument Lab entry point and local .sid file picker
- [ ] Display metadata, subtune list, and playback status
- [ ] Implement isolated SID playback, stop, and voice solo
- [ ] Capture timed SID register events and export solo WAV
- [ ] Automated tests for malformed files, subtunes, isolation, and cancellation
- [ ] Verify Safari on iPad with audible solo playback and file export

### M2: Instrument discovery
- [ ] Detect note-on boundaries and recurring register-event patterns
- [ ] Cluster candidate instruments and offer human review
- [ ] Export exact event sequences and approximate Project6581 presets
- [ ] Compare extracted audio with the original playback

## Safety and accuracy

SID files contain executable machine code. Treat all uploaded files as untrusted; parsing the header alone is not playback validation. RSID compatibility and multi-SID support need separate tests. Do not claim a voice stem is a distinct instrument. Avoid embedding copyrighted tune binaries in repository tests.

## Release policy

Do not merge, tag, deploy, or bump semantic version merely for individual commits. Verify CI and obtain explicit authorization before release. Check Copilot reviews before release. PR #186 has a quota notice instead of review findings.
