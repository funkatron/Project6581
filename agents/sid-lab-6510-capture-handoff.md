# Native 6510 capture handoff

**Branch:** `feature/sid-instrument-lab-foundation`
**Pull request:** [Project6581 #186](https://github.com/funkatron/Project6581/pull/186)

The native libsidplayfp v2.14.0 harness executes the tune and records SID writes at PHI2. The independent WASM renderer replays those events for WAV export. Keep the eventual Lab at `/Project6581/lab/` with its own transport and audio lifecycle. See [implementation notes](sid-instrument-lab.md), [tools](sid-lab-tools.md) and [upstream integration](sid-lab-upstream.md).

## Verified

- [x] The [December 4 listening workflow](https://github.com/funkatron/Project6581/actions/runs/47372208942) executed the tone fixture, rendered both SID models and uploaded the WAVs and trace.
- [x] The recurring three-voice fixture exercises bass pitch and pulse width, triangle/pulse melody, noise gates and shared filter changes. The listening script exports a full-chip take and three isolated-voice takes for each model.
- [x] Native tests exercise silent tunes, exact requested horizons and early event limits, NTSC clock reporting, Base64 validation, and three installed SID addresses.
- [ ] Cycle-exact WASM replay, NTSC WAV export, RSID ROM support, browser 6510 playback, iPad playback/export testing.

Capture JSON carries the requested budget in `maxCycles`. Use `completion.elapsedCycles` as the observed horizon and check `completion.truncated` before interpreting partial traces. Older trace files are still accepted. The browser renderer supports the existing PAL bridge and will reject an NTSC trace.

## Run locally

```sh
bash scripts/build-sid-lab-capture.sh
npm run build:wasm
node --test test/sid-instrument-lab-*.test.js
node scripts/sid-lab-listening-samples.mjs
node scripts/sid-lab.mjs capture path/to/tune.sid --subtune 1 --max-cycles 985248 --json
```

Keep copyrighted tunes and ROMs outside the repo. PR #186 remains a draft. Verify CI and available reviews before requesting any release authorization.
