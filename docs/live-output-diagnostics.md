# Live output diagnostics (Mint / Chromium)
 
Observed on v0.73.2: YouTube and a separate Web Audio oscillator are audible; SID reports running, meters move, and exported WAV plays, but live synth output is silent. The final safety limiter is a hypothesis, not a confirmed cause. WAV can fall back to raw worklet capture; moving meters and valid WAV do not prove speaker output.

## Preview test (Prefs → About and diagnostics → Diagnostics → Live output diagnostics)

- Lower physical volume; start the synth and test output tone. This uses the existing synth context directly.
- Start a latched phrase or drums; measure for five seconds. Save the pre/post-route peaks, audio/wall clock ratio and render times. Clock ratio is approximate; it is not an underrun counter.
- Bypass safety limiter (fixed 0.125 gain, approximately −18 dB); repeat measurement and note audible output. Restore limiter immediately after the test.
- Restart audio engine (not while recording); tap a key to resume after asynchronous restart. Repeat with a simple factory sound, both SID models, and Firefox if available.
- Compare with iPad Safari: normal playback, recording, preset/model switch, default protected route.

No change to SID emulation or stored presets. Diagnostic bypass is session-only and resets on engine restart. The measurement taps stereo channels independently and samples peaks rather than claiming a continuous peak or physical DAC measurement.

## Workload sweep

With the safety limiter restored, measure at six, three, two and one rendered chip, using the same simple SID 1 sound or no notes for the idle comparison. The selector stops all notes and disables native `chip->clock()` calls for excluded chips, rather than muting their outputs. Re-play the note after selecting each count. The six-chip mix divisor is unchanged so levels do not jump. Excluded chip clocks freeze, so this is not a production mode or faithful full-workstation playback. Restore six or restart the engine afterward; this setting is never saved. The output clock ratio is a wall-clock comparison, not a native CPU profile. A near-100% ratio at lower counts supports a load-dependent failure but does not prove which component is limiting it.

## Visual workload comparison

Measure identical chip count and sound with Pause meter and modulation visuals off and on. This pauses regular SID/FX meter dispatch and the modulation-only UI animation loop, not audio processing, the full audio graph or all DOM activity. The five-second report logs sampled audio-clock and output timestamps, recent worklet frame progression, frame gaps, and timed JS meter/animation functions. JS timings exclude deferred browser layout and paint; use Chrome DevTools for those. Download the existing diagnostic bundle; its timing.liveOutputHistory contains the last 64 measurement/control entries, independently of the short-lived note trace. Nothing is transmitted automatically.

## Chrome DevTools Protocol (local Linux)

Chrome 136+ requires a separate profile for the remote-debugging-port switch. Launch a disposable profile (do not expose port 9222 on the network):

```sh
google-chrome --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 --user-data-dir="$HOME/.cache/project6581-debug-chrome" https://funkatron.github.io/Project6581/pr-300/
```

In another terminal, from this branch, with Node 24:

```sh
node scripts/collect-chrome-audio.mjs 30
```

Play the synth during collection. If contexts are absent, reload and start audio again. The local JSON includes audio graph lifecycle events, Chrome's real-time render capacity/callback interval/current time, and page performance counters (including layout and script durations). Optionally repeat with `--profile` to save the page JavaScript CPU profile. Profiling can change performance; establish a baseline without it first. This collector does not capture a full Chrome trace or guarantee audio-thread CPU attribution. For painting and audio-thread tracing, record a separate Chrome DevTools Performance trace. Close the debug browser afterward. Do not forward the port publicly. Upload results manually; the collector transmits nothing outside the local Chrome connection.
