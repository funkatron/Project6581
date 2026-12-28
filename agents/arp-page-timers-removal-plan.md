# Remove the page's arp timers (G5c)

Status: **approved by Edward, 2026-12-28. Steps 1 and 2 are in 0.200.4; steps 3 and 4 in 0.201.0. Done: he checked both on the iPad, 2026-12-28.** Read against 0.200.2, 2026-12-28. The timing design was tried in a throwaway prototype; figures are under "Measured".

## Goal

One player for the arps: the audio thread. Today the page still holds a second player for the Root Arp and the Game Arp, plus two timers that tick silently only to correct the audio thread. Both go.

What the player gets:

- **Steadier arps on a busy device.** Alone, they are no longer pulled back to the page's clock after an audio dropout. They carry on from where they were.
- **One less way to a stuck note.** The page's `stop()` picks its owner keys from the current play target, so a target change could leave a note sounding. Only the page's player had that fault.

## Out of scope

- **The drums' page timer.** It moves the step light, corrects the drums on the audio thread, and is their fallback. It stays.
- The worklet. No file that it loads changes, so `ARPS_VERSION` stays 11.
- The product rule: with Root Arp and Game Arp both on, Root Arp makes no sound (Edward, 2026-11-26).
- Patterns, rates, presets, saved keys. None are added, read or removed.

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| 1 | When the sequencer modules do not load, the arps do not play, and the app says so and how to fix it. Keys with both arps off, and the drums, still play (Edward, 2026-12-28) | See "When the modules do not load" |
| 2 | While the drums run in step with the arps, each drum step corrects the drums **and** the arps, in the same task | Corrected at separate moments they drift apart. Measured |
| 3 | At the MIDI clock's tempo without drums, each step report from the worklet triggers one correction | The outside clock leads, and the reports already arrive once per step |
| 4 | Otherwise the audio thread runs free, and the page's grid follows its reports | Nothing else has to be matched. The page only needs to know where the arps are, for drums started later |
| 5 | The page keeps a grid it can ask, not a timer that ticks | The MIDI clock and the drum phase lock only ask "when is the next step?" |

## The three questions from the handoff

| Question | Answer |
| --- | --- |
| The page's grid timers keep the worklet in step (`sync`). What replaces that? | Decisions 2 to 4. The `sync` message itself does not change |
| They are the fallback when the modules do not load. What then? | Decision 1 |
| Drums and arps read each other's page grid for the phase lock. What then? | `drumGrid()` does not change. `generatorGrid()` returns the new step grid, which has the same `delayToGrid()` |

### When the modules do not load

Three ways to handle it. Edward chose A, 2026-12-28.

| Choice | Arps on such a device | Cost |
| --- | --- | --- |
| **A. Say so (chosen)** | Silent, with a message and the way to fix it | Small. The second player goes |
| B. Keep the page's player as fallback | As today | All its code and tests stay. G5c then removes only the two silent timers |
| C. Play held keys directly, as if the arps were off | A held chord sounds, no arpeggio | The arp buttons say on while nothing arpeggiates |

Why A: the modules come from the same server as the SID engine, seconds after it, and no device we tested has failed to load them. The project already treats the SID engine this way: no silent stand-in, an error and a way to retry (`docs/live-sid-engine.md`).

One cause is likely in practice: a slow connection. The modules may take 5 s, the SID engine 15 s. Step 1 gives both 15 s.

## How it works

```
                 internal tempo, no drums        drums in step            MIDI clock, no drums
who leads        audio thread                    page grid                MIDI clock (page grid)
correction       none                            every drum step,         every step report
                                                 drums and arps together
page's grid      follows the step reports        stays as started         retimed by the MIDI clock
```

"Drums in step" means that `drumGrid()` in `performance-play.js` is not null: the drums run, and drums and arps both follow the master BPM (`phaseLocked()`). Drums or arps on their own BPM count as "no drums".

### New module: `src/step-grid.js`

Pure: no timer, no audio, no page. Times are milliseconds on the `now()` clock.

```js
/** Where a running clock's steps fall: step n is due at firstAt + n × ms. */
export function createStepGrid({now=()=>performance.now()}={}) → {
 start({ms,delayMs=0}),   // step 0 is delayMs from now; RangeError unless ms>0 and delayMs>=0
 stop(),
 peek(),                  // {n, at}: the first step not yet passed, n>=0; null when stopped
 retime({ms,firstAt}),    // step 0 at firstAt, steps ms apart; false when stopped
 delayToGrid(minDelayMs=0), // ms to the first step at least that far away; null when stopped
 get ms(), get running()
}
```

`peek`, `retime`, `delayToGrid`, `ms` and `running` match `grid-timer.js`, because `midi-clock-follow.js` and `drum-performance.js` call them on either. `n=Math.max(0,Math.ceil((now()-firstAt)/ms-1e-9))`. Export that calculation as `nextStepAt({anchor,ms,first=0},time)` and use it in `grid-timer.js` `delayToGrid()` too, so that the two cannot disagree.

### Data flow

1. `restartGenerators()` → `startRun()`: sends `run` as today, then starts `grids.root` and `grids.game` with the same `delayMs`, and hands each to `tempoClock.follow()`.
2. The worklet plays, and reports each step: `{run, clock, n, frame, …}`.
3. `applyWorkletReport()` → `followReport(step)`:
   - the drums lead: nothing
   - the MIDI clock sets the tempo: `syncClock(step.clock)`
   - else: `grid.retime({ms:grid.ms, firstAt:pageTimeOf(step.frame)-step.n*grid.ms})`
4. A drum step on the page → drum `sync`, then `onGridSync()` → `syncToDrums()` → `syncClock()` for each running grid. The messages leave in one task, so the worklet confirms and moves both in the same block.

`syncClock(clock)` sends `{clock, n, delayMs:at-now(), stepMs?}` with `{n,at}=grid.peek()`. `stepMs` goes along only at the MIDI clock's tempo, as today. The worklet uses only the distance between `n` and `at`, so any `n` on the grid will do.

## Measured

Chrome on a 2-core cloud computer that cannot render the SID in real time, so audio drops out all the time. This is much harsher than the iPad. "Busy" also blocks the page for 200 ms every 700 ms.

**Distance from each Game Arp note to the nearest drum hit**, 1/16, the last 40 steps, median. Four cases per round: internal tempo, busy, MIDI clock going from 120 to 131 BPM, MIDI clock and busy.

| Version | Runs | Within 0.2 ms | The others |
| --- | --- | --- | --- |
| `main` | 12 | 10 | 13 ms, 26 ms |
| First idea: correct the arps from their own step reports, also with drums | 16 | 0 | 4 to 36 ms |
| **This plan** | 12 | 11 | 2.3 ms |

The first idea is what one would build first. **Do not simplify decision 2 back to it.**

**Game Arp alone**, steps more than 3 ms off the beat, out of 39:

| Version | Page idle | Page busy |
| --- | --- | --- |
| `main` | 11, 15 | 5, 37 |
| **This plan** | 0, 0 | 0, 0 |

**Drums started 4 s after the arp**, same distance as above: `main` 13.9 and 0.3 ms, this plan 0.3 and 5.9 ms. Two runs each are too few to rank them. Step 4 measures again.

Not measured: WebKit, and the iPad.

**Built (steps 1 and 2)**, with `scripts/arp-drum-lock-smoke.mjs` on the same kind of computer, three rounds each, alternating with `main`:

| | `main` | Built |
| --- | --- | --- |
| Arp to drums, both started together, 12 runs | 10 within 0.2 ms; 2.6 and 9.7 ms | 11 within 0.2 ms; 3.8 ms |
| Arp to drums, drums 4 s later | 24.7, 31.9, 0.2 ms | 0.3, 0.3, 0.2 ms |
| Arp alone, off the beat, out of 39 | 18, 10, 9 | 0, 0, 0 |
| Arp alone, busy page, out of 39 | 14, 7, 9 | 0, 0, 0 |

## Step 1. The loader waits as long as for the SID engine

**`src/create-residfp-audio.js`**: in the `addModule()` call for `sequencer-worklet-modules.js`, drop the `5` from `deadline(…,'Sequencer module loading',5)`, so that the default of 15 s applies. `fx-tap-worklet.js` keeps 5.

**Test**, `test/sid-startup.test.js` or where `createReSidFpAudio` is already tested with stand-ins: a sequencer module that loads after 10 s on a fake clock is used, and startup reports no `loadError`. One that never loads still lets the engine start after 15 s.

**Done when:** the new tests fail before the change and pass after it, and `npm test` passes.

## Step 2. The page asks a grid, and nothing ticks

The page's player still exists after this step and still plays when the modules do not load. Only the audio thread's side changes.

1. **New `src/step-grid.js`**, as above. **`src/grid-timer.js`**: `delayToGrid()` uses `nextStepAt()`.
2. **`src/performance-play.js`**
   - `const grids={root:createStepGrid({now}),game:createStepGrid({now})}`.
   - Rename `startWorkletGenerators` to `startRun`. After `workletRun=run`, for each arp that is on: `grids[clock].start({ms,delayMs})`, then `followClock('arp'|'game',grids[clock],rate)`. Remove its inner `sync()` and both `…Timer.start()` calls.
   - Add `outsideTempo(clock)`, `syncClock(clock)`, `syncToDrums()` and `followReport(step)` as under "Data flow". `outsideTempo` is `clockStepMs(rate)!==null` for that arp's rate.
   - `applyWorkletReport()`: after the run check, for `root` and `game` steps without `stop`, call `followReport(step)`. It also calls `tempoClock?.poll?.(now())`, as the timers did.
   - A `game` report with `stop:true` stops `grids.game`, as it stops `gameTimer` today.
   - `gameStop()` stops `grids.game`; `stopArpClock()` stops `grids.root`.
   - `generatorGrid()`: the running step grid, Game Arp first, else the running timer, else null.
   - New `generatorsRunning()`: true when a grid or a timer runs. Return it and `syncToDrums`.
3. **`src/keyboard-input.js`**: `createKeyGesture` takes `generatorsRunning=()=>false`. In `beginKey()`: `const restart=!hadNotes||!generatorsRunning()`, in place of `game.timer` and `arp.timer`.
4. **`src/drum-performance.js`**: new option `onGridSync=()=>{}`. `onGridStep()` calls it right after `shadow?.sync?.(…)`, inside the same `if`.
5. **`src/sid-studio.js`**
   - `workletGenerators.pageTimeOf(frame)`: `performance.now()-(sidAudio.context.currentTime-frame/sidAudio.context.sampleRate)*1000`, or null without `sidAudio`.
   - `let syncToDrums=()=>{},generatorsRunning=()=>false;` beside `workletRunning`, both assigned from `mountPerformance()`. `mountDrumPerformance({…,onGridSync:()=>syncToDrums()})` and `mountKeyboard({…,generatorsRunning:()=>generatorsRunning()})`.

**Tests** (fake clock)
- New `test/step-grid.test.js`: `peek` before, on and after a step; `retime`; `delayToGrid` with the cases of `test/phase-lock.test.js`; stopped; bad values. One test runs a grid and a grid timer side by side for 20 steps and compares `peek()` and `delayToGrid()`.
- `test/worklet-generators.test.js`, `mountWorkletMode`: add `pageTimeOf` (the fake clock plus a set offset) and a helper `report(clock,n,at)`.
  - Internal tempo, no drums: reports send **no** `sync`. After a report 300 ms late, `generatorGrid().delayToGrid()` gives the reported position.
  - With a drum grid: a report sends nothing and does not move the grid. `syncToDrums()` sends one `sync` for each arp that is on.
  - After `gameStop()`: neither sends anything.
  - The two tests that count timer syncs ("only page-clock syncs", "only Root syncs") become these.
- `test/midi-clock-sequencers.test.js`: at the MIDI clock's tempo, a report sends one `sync` with `stepMs`. The two worklet-mode tests there use reports in place of `clock.advance()`.
- `test/phase-lock.test.js`, with the real drum module: a drum step posts the drum `sync` and the arp `sync` in one task, at the same time.
- **Regression for decision 2**, `test/worklet-generators.test.js`: the real `createDrumShadow` and `createWorkletGenerators` on one frame counter, page time running 300 ms ahead after a stall. With the syncs from drum steps, both shift in the same block by the same number of frames.
- `test/arp-four-modes.test.js`: pass `generatorsRunning` in place of setting `timer`.

**Done when:** `npm test` and `npm run lint` pass. In Chrome with Game Arp alone, `audioTiming().workletGameArp.syncs` stays 0 for 10 s. `arp-drum-lock-smoke.mjs` meets its done-when line in step 4.

## Step 3. The page's player goes

1. **First, keep what it proves.** Two test files use the page's player as the reference: `runPage()` in `test/worklet-generators.test.js` and in `test/worklet-game-arp.test.js`. **Before deleting anything**, replace each `assertParity(options)` by `assertPlays(options,expected)`, where `expected` is the list that the page plays today.
   - Print the lists once with the existing `runPage()`, as `[kind,note,chips,layerChip,ms]` for the first file and `[kind,note,source,ms]` for the second.
   - Shorten each case to at most 16 calls, but keep every change (key, scale, stop) that the case is about.
   - Check them while both still exist: page and worklet must both match the list. Then remove `runPage()`.
2. **`src/performance-play.js`**: remove `arpTimer`, `gameTimer`, `gameTick()`, `arpTick()`, the gate timer, the page half of `restartGenerators()`, `arpStopVoice()`'s and `gameStop()`'s use of `arp.last` and `game.last`, and the imports of `sequencer-steps.js` and `grid-timer.js`. Remove the options `setTimer`, `clearTimer`, `chordNotes`. `applyStep()` keeps only its highlight half, as `showHighlight(highlight)`. `resolveGameRoot` and `gameRoot()` go.
   - `arpStopVoice()` now only clears the Root Arp's key highlight. Rename it `clearRootHighlight()`, here and in `sid-studio.js` (`panic()`, `resetPerformanceGenerators()`).
3. **`src/sid-studio.js`**: `arp` becomes `{step:0}` and `game` becomes `{step:0}`. Remove each `arp.root=null`. Fields `step` stay: a load carries on from them (`capturePlayback()`).
4. **`src/keyboard-input.js`**: in `keyUp()`, the Root Arp branch is only `if(arpEnabled()&&!latchOn()&&workletRunning())releaseWorkletRoot?.(note)`. Remove the page's re-pick, the import of `selectRoot`, and the options `arp`, `game`, `arpStopVoice`, `arpNotes`, `chordNotes` and `gameRestart`, each only if nothing else in the file uses it.
5. **`src/grid-timer.js`**: remove `runDue()`, which only the arps used, and its test.
6. **When the audio thread cannot play.** `workletGenerators.active()` becomes `unavailable()`: null, or the reason from `arpsPageClockReason()`, or `'starting'` without `sidAudio` or before the worklet writes the notes.
   - `restartGenerators()`, after releasing the direct notes: with a reason, start nothing, set `$('arpStatus').dataset.unavailable=reason`, call the new option `onUnavailable(reason)` and return. A run that starts removes the attribute.
   - **`'starting'`**: no message. In the `sequencer-support` handler of `src/sid-studio.js`, after `selectNoteController()`: `if(arpsPlaying()&&!workletRunning())restartGenerators({keepStep:true})`. So a key held, or Preview pressed, before the engine is ready starts then.
   - **Any other reason**: `announceStatus()`, not again while it still shows (10 s). Built so in place of "once per engine start": after the message has gone, the next silent key would have no explanation. `#arpStatus` is hidden in the current interface, so the status bar has to say it. Suggested text: "Arps can't play: part of the audio engine did not load. Open Diagnostics and press Restart engine." Keep it beside the other strings of the module.
   - Rename in `src/worklet-clock.js`: `arpsPageClockReason` → `arpsUnavailableReason`. `drumsPageClockReason` keeps its name; the drums still have a page clock.
   - Trace: `traceStudio('page-clock-fallback',{reason})` becomes `traceStudio('sequencer-modules-unavailable',{reason})`.
7. **`src/audio-timing-panel.js`** `formatWorkletGameArp()`: without the audio clock, "Arp timing: not available" and the reason, not "page timer".
8. Correct the comments that describe the page's arps: the headers of `worklet-generators.js`, `worklet-game-arp.js`, `grid-timer.js`, `worklet-clock.js` and `test/fixtures/block-sequencer-modules.js`. Comments only. The first two are worklet files; their code does not change.

**Tests**
- `test/performance-transport.test.js` tests the page's player in many places. For each test, in this order: if it is about the transport or the interface (latch, step editor, Preview, direct notes, status), keep it and give the harness a stand-in `workletGenerators`. If it is about which note sounds when, look for the same case in the two worklet test files, and move it there if it is missing. Cases to check by name: gates at high rates, a rest, a gate that is out of date, Phrase start, a stall that skips steps, scale lock on a short step. List in the pull request where each went.
- `test/phase-lock.test.js`: the "page timers" tests with arps use a stand-in worklet. The drums' own timer tests stay.
- New: modules not loaded. A key with an arp on plays nothing, posts nothing, sets `data-unavailable`, and calls `onUnavailable`. With both arps off, the key plays.
- New: a key held while `'starting'` starts one run, once, when the support report arrives. One pressed and let go before that starts nothing.
- No test on the message's wording.

**Done when**
- `npm test` and `npm run lint` pass.
- `grep -nE "arpTick|gameTick|gateTimer|runDue|setTimeout" src/performance-play.js src/grid-timer.js src/keyboard-input.js src/sid-studio.js` finds only the default timer in `grid-timer.js` and the uses in `sid-studio.js` that have nothing to do with the arps.

## Step 4. Browser tests and documents

- **`scripts/browser-smoke.mjs`**, the page with `block-sequencer-modules.js`: the drums still give at least 4 note-ons. The Game Arp and the Root Arp give none, `#arpStatus` has `data-unavailable="not-loaded"`, a key with both arps off gives a note-on, and there are no page errors.
- **`scripts/drafts-smoke.mjs`**: remove section 2's second run, "page timers".
- **`scripts/midi-clock-smoke.mjs`**: the "page-timer drums" scenario stays; it is about the drums.
- **New `scripts/arp-drum-lock-smoke.mjs`** (written with step 2, see Delivery) with the measurements above: Game Arp and drums at 1/16, internal and MIDI clock (120, then 131 BPM), with and without a busy page; then the arp alone. Note-on frames come from `exportStudioTrace()`. It prints the figures. It fails when an arp alone has a step more than 3 ms off the beat, or when the median distance to the drums is above 20 ms. The second limit is loose on purpose: `main` itself gave 26 ms once on the cloud computer.
- **`docs/drum-sequencer-ipad-qa.md`**: correct the paragraph about the page's own timers, and add the iPad check below.
- **`docs/live-sid-engine.md`**: one row for the arps' message.
- **`ROADMAP.md`**: tick G5c, with a link to this plan.

**Done when**
- `browser-smoke.mjs` passes in Chrome and WebKit. `drafts-smoke.mjs`, `midi-clock-smoke.mjs`, `launchkey-mock-smoke.mjs` and `preset-drums-smoke.mjs` pass in Chrome.
- `arp-drum-lock-smoke.mjs`, three rounds on the branch and three on `main`, alternating: the branch is no worse on the drum distance, also with drums started later, and has 0 uneven steps with the arp alone. Put the table in the pull request.

## Step 5. Edward's iPad check

At app.project6581.com, after the merge.

1. **Game Arp and drums**, one minute, while changing pages: they stay together.
2. **Arp first, drums a few seconds later:** the drums land on the arp's beat.
3. **Root Arp alone**, a held chord, 1/16: even, also while changing pages.
4. **Right after a reload**, press Preview on the SEQ page at once: it starts, without a second press.
5. **While it plays:** Game Arp on and off, a new play target, a new scale. No note stays.
6. **With a MIDI clock**, if at hand: arps alone follow a tempo change.

## Risks

| Risk | First thing to look at |
| --- | --- |
| Arps and drums drift apart after a dropout | Whether `syncToDrums()` runs in the same task as the drum `sync`. Then `workletGameArp.syncs` beside the drums' count |
| Drums started later land beside the arp | `pageTimeOf()`. `currentTime` moves in steps of one audio block or more, so a single report can be a few ms off. If the iPad shows it, use the median of the last five reports |
| Arps silent after an engine start | `#arpStatus` `data-unavailable`, then `workletGameArp.error`. `'starting'` that never ends means that the support report did not lead to `restartGenerators()` |
| Arps ignore the MIDI clock's tempo | `followReport()` must reach `syncClock()` before the free-running branch |
| At a slow drum rate (1/1) with a MIDI clock, the arps take a new tempo only at each drum step | Accept it, or let `followReport()` also sync when the drum step is longer than 500 ms. Measure first |
| iPad and desktop apps | They use the same files. No native change |

## Delivery

Two pull requests, each merged on Edward's word:

1. Steps 1 and 2, `fix:`. The arps' timing changes, and the fallback still exists. The new `arp-drum-lock-smoke.mjs` comes with this one, as it is the proof.
2. Steps 3 and 4, `feat:`, after Edward's iPad check of the first (points 1 to 3 and 5 above). If the timing is wrong, only the small first one has to be undone.
