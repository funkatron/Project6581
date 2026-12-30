# Live output diagnostics (Mint / Chromium)
 
Observed on v0.73.2: YouTube and a separate Web Audio oscillator are audible; SID reports running, meters move, and exported WAV plays, but live synth output is silent. The final safety limiter is a hypothesis, not a confirmed cause. WAV can fall back to raw worklet capture; moving meters and valid WAV do not prove speaker output.

## Preview test (☰ Studio → Diagnostics → Live output diagnostics)

- Lower physical volume; start the synth and test output tone. This uses the existing synth context directly.
- Start a latched phrase or drums; measure for five seconds. Save the pre/post-route peaks, audio/wall clock ratio and render times. Clock ratio is approximate; it is not an underrun counter.
- (Removed 2026-12-16: the safety-limiter bypass. The output no longer has a safety limiter; the output guard, a soft clip with no delay, protects it. The measurement shows the peak before and after the guard.)
- Restart audio engine (not while recording); tap a key to resume after asynchronous restart. Repeat with a simple factory sound, both SID models, and Firefox if available.
- Compare with iPad Safari: normal playback, recording, preset/model switch, default protected route.

No change to SID emulation or stored presets. The measurement taps stereo channels independently and samples peaks rather than claiming a continuous peak or physical DAC measurement.

## Workload sweep

Measure at six, three, two and one rendered chip, using the same simple SID 1 sound or no notes for the idle comparison. The selector stops all notes and disables native `chip->clock()` calls for excluded chips, rather than muting their outputs. Re-play the note after selecting each count. The six-chip mix divisor is unchanged so levels do not jump. Excluded chip clocks freeze, so this is not a production mode or faithful full-workstation playback. Restore six or restart the engine afterward; this setting is never saved. The output clock ratio is a wall-clock comparison, not a native CPU profile. A near-100% ratio at lower counts supports a load-dependent failure but does not prove which component is limiting it.

## Visual workload comparison

Measure identical chip count and sound with Pause meter and modulation visuals off and on. This pauses regular SID/FX meter dispatch and the modulation-only UI animation loop, not audio processing, the full audio graph or all DOM activity. The five-second report logs sampled audio-clock and output timestamps, recent worklet frame progression, frame gaps, and timed JS meter/animation functions. JS timings exclude deferred browser layout and paint; use Chrome DevTools for those. Download the existing diagnostic bundle; its timing.liveOutputHistory contains the last 64 measurement/control entries, independently of the short-lived note trace. Nothing is transmitted automatically.

## Chrome DevTools Protocol (local Linux)

Chrome 136+ requires a separate profile for the remote-debugging-port switch. Launch a disposable profile (do not expose port 9222 on the network):

```sh
google-chrome --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 --user-data-dir="$HOME/.cache/project6581-debug-chrome" https://meadestreet.github.io/Project6581/pr-300/
```

In another terminal, from this branch, with Node 24:

```sh
node scripts/collect-chrome-audio.mjs 30
```

Play the synth during collection. If contexts are absent, reload and start audio again. The local JSON includes audio graph lifecycle events, Chrome's real-time render capacity/callback interval/current time, and page performance counters (including layout and script durations). Optionally repeat with `--profile` to save the page JavaScript CPU profile. Profiling can change performance; establish a baseline without it first. This collector does not capture a full Chrome trace or guarantee audio-thread CPU attribution. For painting and audio-thread tracing, record a separate Chrome DevTools Performance trace. Close the debug browser afterward. Do not forward the port publicly. Upload results manually; the collector transmits nothing outside the local Chrome connection.

## Root cause on Raiden (confirmed 2026-12-09)

Raiden: Mac Pro 2,1, dual Xeon X5365 (8 cores), Linux Mint, Chrome 157.

- Native render time per 128-frame block, measured in the page (median of 5 × 150 blocks): six 6581 chips 5.43 ms, three 2.80 ms, two 1.92 ms, one 0.95 ms; six 8580 chips 4.04 ms. The real-time budget at 48 kHz is 2.67 ms, so six 6581 chips need about 204% of one audio thread.
- The AudioWorklet clock ratio matched: about 50% at six chips, about 99% at three, 100% at one. With one chip the live output was audible and in time; at six it was silent.
- `-O3` instead of `-O2` gained about 3% and was reverted.
- Separate threads run in parallel on this machine: six chips split 3 × 2 or 2 × 3 across separate contexts or workers kept real time.

Moving meters, a valid WAV and a running context are consistent with this: they come from the render side, while the output device gets no block on time. Why the result is total silence rather than crackle is not yet established.

## Threaded SID render (opt-in, saved on this device)

**Prefs → Audio engine → Multithreaded SID rendering**, or Diagnostics → Live output diagnostics → **Threaded SID render** (the two checkboxes are the same setting). Turning it on or off restarts the audio engine if it is running (tap a key afterward). Off by default; saved on this device (localStorage key `project6581.threaded-render`) and used whenever audio starts, never saved in patches.

- Three render workers each clock two of the six native chips (`sid_render_range`) and return int32 bus accumulators for a numbered 128-frame block. The SID AudioWorklet remains the only clock: it mixes block *n* from every worker when it renders block *n*, with the same divisor, clamp and stem scale as `sid_render`. All note, drum, generator and FX code is unchanged.
- Register writes made during block *n* are applied by the workers before block *n* + lead. Cost: a fixed latency of the render-ahead time (8 blocks, 21.3 ms at 48 kHz, by default). When a worker is late the worklet plays silence, counts the block as missed, and plays the late block on its next call. Notes keep the same latency after a wait. The five-second measurement reports missing blocks for its own window and since engine start.
- Output differs from single-thread output only by dither. libresidfp gives all chips of one model a single shared dither-noise index, so chips rendered in separate instances draw different dither values: about −86 dBFS RMS (6581) and −91 dBFS (8580) in the parity test. Timing and level match. The vendor library is not patched.
- **Transport:** where the page is cross-origin isolated (https://app.project6581.com) the worklet and the workers share memory (`src/sid-shared-ring.js`), and the page takes no part. Elsewhere (the GitHub Pages address, the desktop and iPad apps) they send messages. The bundle's `threadedRender.transport` says which: `shared` or `messages`. The sound is the same.
- Before its first block, each worker runs a throwaway engine for 200 blocks (at most 1 s), so the browser has optimized the code by the first tap. The studio loads a little slower for it.
- Until 0.196.1 a late block was skipped instead. The workers still had to render every skipped block, so a short stall became a long gap. A worker that fails stops the engine with an error, on both transports.
- Chip limits are unavailable while it is on.
- **Workers** (Diagnostics, saved with the setting): 3 × 2 chips (default) or 6 × 1 chip, which halves each worker's load; changing it while threaded render is on restarts the engine.
- **Render-ahead** (Diagnostics, saved with the setting): 21 ms (8 blocks, default) or 11 ms (4 blocks). The shorter setting halves the added latency with more risk of dropouts on a slow CPU. Changing it while threaded render is on restarts the engine.

Measured on Raiden before integration (6581, workers feeding one worklet): 8-block lead, 0 missing blocks for 3 × 2 and 6 × 1; 4-block lead, 1–2.5% missing for 3 × 2.


First run in the app on Raiden (v0.74.0, six chips, FX and visuals on): clock ratio 100.0%, audible and in time. Missing blocks: 7.4% in the first ~37 s after enabling, 0.29% over the next ~61 s, 0 over 5.5 s of steady state. The worker's first 1,200 blocks render at a constant 1.78 ms back to back, so start-up misses are not WASM tier-up; an earlier paced figure of 2.37 ms per block did not reproduce with the app engine idle (1.83 ms; the CPU clock is fixed near 2,992 MHz and only C1 sleep exists), so it was likely contention from the running engine.

8580 versus 6581 in the threaded probe (3 workers × 2 chips, app engine idle, one 5 s run each): worker render 1.35 ms versus 1.83 ms per block (about 51% versus 69% of the budget); worst block 3.2 ms versus 5.9 ms. At a 4-block lead (10.7 ms), steady-state misses were 0–1 per worker for the 8580 and 0–4 for the 6581; at 8 blocks both were 0. Start-up misses at 8 blocks: 3 per worker (8580) versus 9–15 (6581).

## Prefs → Audio engine → Force 8580 chip model

Off by default; a device setting, never saved in patches. Every chip plays as an 8580 (about 26–31% less render time per chip on Raiden), which changes the sound. The worklet keeps each patch's requested model and reports it unchanged, so presets, model controls and model checks are unaffected; turning the pref off restores the requested models. Toggling re-initializes the chips like a model switch: notes stop, and the page re-sends pans, gains and mutes. With threaded render, the workers start with the forced model.

On Raiden with drums and an arp: at 11 ms, a lot more popping than at 21 ms with the 6581 (12 of 1,792 blocks missing in one measurement); with all chips as 8580, 7 of 1,792, heard as pops when melodic notes start that then settle. In a local test, active filtered voices cost up to 1.4× idle (8580) and 1.1× (6581), so note starts reduce the margin; the 6 × 1 layout is the next test.

## Open items

- Listening test on Raiden with drums (SID 4–6) and an arp running, at 21 ms and 11 ms, with and without the 8580 pref.
- iPad Safari regression check of normal playback and recording (threaded render and the 8580 pref are off by default).
- Polish: detect a sustained clock shortfall and suggest threaded render, showing the added latency.
- Why overload produces total silence rather than crackle in Chrome on Linux is not established.

## The studio trace

The bundle's `studioTrace.trace.entries` holds the newest 1024 events and the newest 512 note lines (note on, off and skipped, and each drum hit), in the order they happened. They are kept apart, so playing does not push events out. `overwritten` counts every line dropped and `overwrittenEvents` those that were events. The Activity view shows the newest 256 lines.

A `loading-sheet` line is written each time the sheet with the 6581 chip had a reason to show:

- `reason`: `page-load`, `restart` (threaded render, its workers and render-ahead, Buffer size, Sample rate, Restart) or `engine-start` (Retry).
- `shownMs`: how long it was on screen. 0 means it never showed.
- `end`: `ready`; `short` (over in under 250 ms, so not shown); `failed` (the engine did not start); `gave-up` (6 seconds without progress, so the sheet went while the engine was still starting).

## Missed blocks (threaded render)

With threaded render on, a 2.7 ms block whose chips do not arrive in time is played without them. One is a pop; many in a row are a gap. The dropout watch does not see them, because the audio clock keeps running. The bundle has them under `missedBlocks`:

- `share`: missed blocks as a part of all blocks (0.06 = 6%). `missed` counts blocks played as silence while a worker was late (`silent` is the same number since 0.196.2; before, a block could lack only some chips), `lostMs` the time in missed blocks.
- `byPage`: the same for each page (voice = SYNTH, play = SEQ, drum = DRUMS, fx = FX, diag = Diagnostics).
- `recent`: the newest 20 runs, each with its time, length, pages, page stalls, moved controls, and whether visuals were paused. A run ends after about a second without a miss, or after about 10 seconds. The activity log has a `missed-blocks` line for each. Since 0.197.1 each run also says what was late:

| Field | What it is |
| --- | --- |
| `lateBlocks` | for each render worker, the missed blocks it had not finished |
| `slowestMs` | for each render worker, the longest it took over one block; a block must take under 2.7 ms on average |
| `callGapMaxMs` | the longest time between two calls from the browser's audio thread, in whole ms; up to about 13 is normal where the browser asks for several blocks at once |

| What you see | What it means |
| --- | --- |
| One worker late, and its `slowestMs` is long | that worker was held up in the middle of a block |
| Workers late, `slowestMs` short, `callGapMaxMs` normal | the workers were not given the processor in time |
| `callGapMaxMs` about as long as the gap | the audio thread itself was held up, then asked for its blocks in a rush |

The first seconds after the engine starts always miss some blocks, on both transports, so judge a session by its later part or by `recent`.

**Safari, with `transport: messages`:** messages between a worker and an AudioWorklet go through the page's main thread, so a page busy for longer than the render-ahead (11 or 21 ms) silences every chip at once. WebKit changed this on 2026-12-22 ([83555](https://github.com/WebKit/WebKit/pull/83555)); Safari 27.0.1 is older. Many `silent` blocks together with page stalls are this. At https://app.project6581.com the transport is `shared`, which does not wait for the page.

## Dropouts while playing

Diagnostics watches the audio clock against real time once a second. When the audio falls behind by more than 3% it logs an `audio-dropout` line, and Copy bundle keeps the last 20 under `dropouts.recent`. Each one has:

- `seconds`, `lostMs`, `worstRatio`: how long it lasted, how much audio was lost, and the worst second (0.9 = 10% short).
- `pageLateMs`: how late the page's own once-a-second check ran. A large value means the page itself was busy at the same time (a redraw, a preset load); near 0 means the audio fell behind on its own.
- `stalls`: whether the whole page was held up during the same seconds. `frameGapMaxMs` is the longest time between two animation frames (null when none went over 50 ms), `framesOver50ms` how many did. `longTasks` lists script that ran over 50 ms (`{count, maxMs, totalMs}`), or null where the browser does not report it (Safari). A frame gap about as long as `lostMs` means the tab as a whole stopped, usually the system or browser rather than the studio; a gap with long tasks means the studio's own script was busy; no gap means the audio fell behind on its own.
- `controlEdits`: controls changed during the same seconds, by hand or from MIDI: `count` edits in all, and `controls` with the count for each control's name. `count` 0 means nothing was being changed. Names only, never values. A control shown twice (Gain in the EQ's ADV pop-up) counts under both. The activity log also has one `control-edit` line each time a control starts to move. Buttons that fire no change event are not in it.
- `page`: the page that was open (voice = SYNTH, play = SEQ, drum = DRUMS, fx = FX, diag = Diagnostics).
- `playing`: whether drums, the arp or a phrase were playing.
- `fx`: how many effects were on in each chain, and their delay.
- `measuringEffects`: true when Diagnostics → Effects cost was measuring. Its offline rendering competes with playback for the processor, so a dropout then is expected; `before` also lists `effects-cost` start and done.
- `before`: up to 8 things the studio did in the 5 s before it started (page changes, preset and kit loads, settings), with how many seconds before.
- `chips`, `threaded`, `visualsPaused`: the engine settings at the time.

## Saving a recording

About 6 seconds after a recording is saved, the trace gets a `recording-saved` line:

| Field | What it is |
| --- | --- |
| `steps.fileMs` | from pressing Stop until the file is made, including the last samples from the engine |
| `steps.downloadMs` | handing the file to the browser |
| `codeGapMaxMs` | the longest time in which none of the page's code ran; this is what can cost blocks in threaded render over messages |
| `frameGapMaxMs` | the longest time without a drawn frame |

A long `frameGapMaxMs` with a short `codeGapMaxMs` means that only the drawing stood still, as behind a prompt of the browser's. With `hidden: true` the page was not showing, and the frame gap says nothing.
