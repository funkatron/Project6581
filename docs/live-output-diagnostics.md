# Live output diagnostics (Mint / Chromium)
 
Observed on v0.73.2: YouTube and a separate Web Audio oscillator are audible; SID reports running, meters move, and exported WAV plays, but live synth output is silent. The final safety limiter is a hypothesis, not a confirmed cause. WAV can fall back to raw worklet capture; moving meters and valid WAV do not prove speaker output.

## Preview test (Prefs → Engine → Live output diagnostics)

- Lower physical volume; start the synth and test output tone. This uses the existing synth context directly.
- Start a latched phrase or drums; measure for five seconds. Save the pre/post-route peaks, audio/wall clock ratio and render times. Clock ratio is approximate; it is not an underrun counter.
- Bypass safety limiter (fixed 0.125 gain, approximately −18 dB); repeat measurement and note audible output. Restore limiter immediately after the test.
- Restart audio engine (not while recording); tap a key to resume after asynchronous restart. Repeat with a simple factory sound, both SID models, and Firefox if available.
- Compare with iPad Safari: normal playback, recording, preset/model switch, default protected route.

No change to SID emulation or stored presets. Diagnostic bypass is session-only and resets on engine restart. The measurement taps stereo channels independently and samples peaks rather than claiming a continuous peak or physical DAC measurement.
