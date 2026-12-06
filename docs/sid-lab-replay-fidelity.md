# SID Instrument Lab replay fidelity

## Offline WAV level

The live synth bridge pans a centered chip at −3.01 dB per channel and divides the mix by six for headroom. The Lab selects one chip and mutes the other five. Reading the master stereo PCM imposed both gains on the solo export. The Lab now uses the float keys stem and reverses both gains before converting to mono PCM. Older WASM builds without the stem and mute exports still return the master PCM. The live synth uses its existing mix policy.

## Controlled PAL comparison

Each row uses the same five-second captured trace for all replay modes. The documented waveform metric is peak centered correlation over ±25 ms against native libsidplayfp v2.14.0 PCM. The independent replay harness used libresidfp v1.1.2 and changed write scheduling first, then changed sampling mode. Its frame-scheduled DECIMATE run matched the corrected WASM to four decimal places of correlation in all five cases. The native comparison uses 48 kHz signed 16-bit PCM and sets the native SID model explicitly.

| Fixture, SID model | Earlier WAV level vs. native | Corrected level vs. native | Corrected WASM correlation | Cycle-timed DECIMATE | Cycle-timed sinc |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original three-voice fixture, 6581 | −18.41 dB | +0.17 dB | 0.6406 | 0.6691 | 0.8919 |
| Original three-voice fixture, 8580 | −19.27 dB | −0.69 dB | 0.7168 | 0.7461 | 0.9466 |
| Commando, 6581 | −16.56 dB | +2.02 dB | 0.6648 | 0.6607 | 0.9280 |
| Parallax, 6581 | −16.42 dB | +2.18 dB | 0.4510 | 0.4883 | 0.8853 |
| Turrican, 6581 | −17.39 dB | +1.19 dB | 0.6159 | 0.6471 | 0.9714 |

Level is centered RMS. The gain correction recovered about 18.6 dB in every case and none of the tested renders hit the PCM rails. Changing to sinc resampling after cycle scheduling had the largest effect on measured agreement across these clips. This comparison does not establish perceptual equivalence, particularly for other subtunes, NTSC, or multi-SID. WASM builds with the dedicated Lab exports now use the cycle-timed sinc path. Older WASM builds use the earlier frame-scheduled path. The numbers above describe the controlled native experiment and the earlier WASM output.

## Verification

- [x] Render real PAL audio at isolated chip level with the existing WASM artifact.
- [x] Exercise the legacy WASM fallback and selected-chip mute behavior.
- [x] Compare the original fixture on both models and three external HVSC subtunes on 6581.
- [ ] Exercise an independent browser worker with cycle-level rendering and sinc resampling.
- [ ] Compare original and solo playback by ear on iPad Safari.

Run `node --test test/sid-instrument-lab-{offline-render,real-wasm,native-capture}.test.js` with the compiled WASM and native 6510 capture binary present. The fixture and its captured trace can be regenerated with `node scripts/sid-lab-listening-samples.mjs`. Keep commercial tune binaries external.
