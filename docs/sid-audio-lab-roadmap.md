# SID Audio Lab roadmap

SID Audio Lab is the **Lab** tab after **FX** in Project6581. It is alpha: off until **Lab (alpha)** is turned on in System preferences, Experimental (Edward, 2026-12-30). Its instrument workflow uses authentic C64 and SID emulation. Digital audio comparison is a separate milestone.

## Where we are

| Area | Demonstrated | Still open |
| --- | --- | --- |
| Digital audio | PAL VICE playback of the corrected drum and speech programs, three native SAM recordings, reSIDfp comparisons on 6581 and 8580 | Physical C64, NTSC digital playback, and ROM-backed Magic Voice |
| SID capture | Native 6510 capture, bounded execution, and a Chromium worker that matches all 493 writes of the three-voice fixture and passes cancellation and restart | Wider tune coverage and iPad Safari verification |
| SID replay | Isolated WAV level correction and cycle-timed sinc replay verified in WASM | Listening checks on iPad |
| Instrument tools | CLI metadata, register analysis, and note candidates. The Lab auditions single-chip PAL PSID files, exports WAVs and register sequences, and loads selected sounds into Synth as editable patches. | Physical iPad audition and patch handoff checks |

The [replay measurements](sid-lab-replay-fidelity.md) separate output-level correction from write timing and resampling. The instrument foundation merged in [PR #186](https://github.com/meadestreet/Project6581/pull/186).

## Shared architecture

```mermaid
flowchart TD
    SID["SID tune and subtune"] --> CPU["Bounded C64 execution"]
    PRG["Digital audio PRG"] --> CPU
    CPU --> Trace["Cycle-timestamped SID writes"]
    Trace --> CPUAudio["reSIDfp cycle replay and PCM"]
    Trace --> Analysis["Note and instrument analysis"]
    CPUAudio --> Audition["Full-chip and voice audition"]
    Audition --> Export["WAV exports"]
    Analysis --> Data["Register and instrument exports"]
```

The CLI and dedicated browser worker use the same instrumented libsidplayfp capture code. VICE provides the independent full-system reference for digital audio PRGs and SAM. The Lab owns its transport, cancellation, file handling, and audio lifecycle. The main synth keeps its existing live audio path.

## Milestones

```mermaid
flowchart TD
    Replay["Cycle-timed replay verification"] --> Worker["C64 worker and cancellation"]
    Worker --> Audition["Local SID audition on iPad"]
    Audition --> Extraction["Instrument extraction and export"]
    Fixtures["Digital audio reference captures"] --> Playback["Digital sample audition and comparison"]
    Fixtures --> Hardware["Hardware and Magic Voice validation"]
```

| Milestone | Completion checks |
| --- | --- |
| 1. Verify replay | Build and exercise real WASM in CI. Compare the original fixture on both models with native PCM, and retain the traces and WAVs. |
| 2. Run a SID tune in the browser | Verified in Chromium with the original fixture. The worker matches the native trace for the same subtune and cycle budget, terminates on cancellation, and can capture again afterward. |
| 3. Audition on iPad | Open a local SID file, choose a subtune, play and stop, and audition individual voices. [iPad Safari checklist](sid-audio-lab-ipad-qa.md). |
| 4. Extract instruments | Find recurring candidates, audition them against the source voice, and export WAVs and register sequences. Compare reconstructed audio with the original. |

Digital sample audition can use known-good traces first. Hardware verification and Magic Voice ROM capture can proceed alongside browser work. Check concurrent music, model differences, and NTSC timing as distinct experiments. Keep ROMs and commercial tune binaries external.

## User stories

| As a… | I want to… | I can tell it works when… |
| --- | --- | --- |
| C64 musician | Open a local SID file on my iPad and audition a subtune | I can choose the subtune, hear it, and stop playback. Opening another tune stops the previous one. |
| Sound designer | Solo the bass, melody, or percussion voice | The transport stays in place when I switch voices. I hear the same passage and can see when shared chip circuitry may affect the solo. |
| Sample producer | Compare how a drum or speech sample sounds on 6581 and 8580 | Both versions use the same input and playback method. I can switch between raw and level-matched audio and see the model and write rate. |
| Preset designer | Extract a recurring SID sound and reuse it | I can select a note, review matching candidates, audition the reconstructed sound, and download its WAV and register sequence. |
| Emulator developer | Reproduce a playback difference from a trace | The export includes the clock, SID model, cycle horizon, and capture status. I can identify a partial capture before comparing results. |
