# Root Arp on the audio clock (G5b)

Status: **plan, waiting for Edward's OK (2026-12-27).** No code yet. Read against 0.199.0.

## Goal

With only Root Arp on, the audio thread plays its notes, as it already does for the Game Arp and the drums. A busy page can then no longer delay or bunch them.

The switches that choose a clock go away in the same pull request: the audio clock always runs all three (Edward, 2026-12-27).

## Out of scope

- **G5c**, removing the page's arp timers. They still keep the worklet in step with the page and the MIDI clock, and they are the fallback.
- The product rule: with Root Arp and Game Arp both on, Root Arp makes no sound (Edward, 2026-11-26).
- Chord with Game Arp on: it stays paused.
- Any change to patterns, rates, saved presets or the SID code.

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| 1 | **For Edward.** Without drums, the first note plays as soon as the run reaches the worklet, for both arps. With drums running, the first step still waits for a drum step at least 50 ms away | See "First note" |
| 2 | The worklet works out the chord itself, from mirrored keys and scale plus the chord settings sent with the run | It can never lag behind the keys, and G5c needs no page for it |
| 3 | "A worklet run is on" is held in one place, `performance-play.js`, not on `game` | A Root-only run has no Game Arp |
| 4 | A note is released by who owns it, not by the route or scale at that moment | Fixes two stuck-note faults, see "Found while planning" |
| 5 | The page's way of playing stays as an automatic fallback, used only when the sequencer modules do not load or fail their self-test | Without it, such a browser would have no arps |
| 6 | Saved clock choices are not read any more. They are not deleted | A saved `off` stops counting. Deleting gains nothing |

### First note

Measured 2026-12-27 with the Game Arp's worklet run, 15 starts each. The figure is how long after the run message arrives the first note starts. A minus sign means it was already due, so it starts in that audio block.

| Start lead | Chrome, median (range) | WebKit 26.0, median (range) |
| --- | --- | --- |
| 50 ms (Game Arp since 0.197.0) | 44 ms (33 to 50) | 38 ms (15 to 47) |
| 0 ms | 0 ms (−20 to 0) | −6 ms (−12 to 0) |

- Root Arp today starts at once. A 50 ms lead would make a key press feel about 40 ms slower. It has not been measured on the iPad.
- With no lead, a late message shortens only the first gap, by the same few ms as today. The next step is on the grid.
- The lead does matter with drums on: it lets the first note land exactly with a drum hit. So it stays there.
- With drums on, a key pressed less than 50 ms before a drum step waits for the next one. Root Arp catches that step today; the Game Arp already waits.
- Without a lead, dragging BPM restarts the Game Arp audibly on each move, as Root Arp does today.

**If Edward prefers 50 ms:** in step 2, use `?? leadMs` in place of `?? 0`. Nothing else changes.

## How it works

```
key, setting ─> performance-play.js restartGenerators()
                   │ audio clock available?
        yes ───────┴─────── no (modules did not load)
         │                   └─> page timers play, as today
         ├─ run {rootOn, gameOn, routes, chord, first step} ─> worklet-generators.js
         │                                                       │ rootStep / gameStep
         └─ silent page timers ─ sync {root | game} ───────────> │
                                                                 ├─> note controller ─> SID
   highlight, status line <── step reports ──────────────────────┘
```

### Messages to the worklet (`type:'sequencer-generators'`)

| Action | Fields | Change |
| --- | --- | --- |
| `run` | `run, firstAt, rootOn, gameOn, seqPreview, previewRootMidi, route, voiceEnabled, rootStep, gameStep, rootStepMs?, gameStepMs?` | `gameOn` is now the real value. New: `arpRoute`, `chord:{enabled,shape,inversion}`. `rootStepMs` may come without `gameStepMs` |
| `config` | the same settings, without the start | New: `arpRoute`, `chord` |
| `sync`, `stop` | | none |
| `release-root` | `note` | With `gameOn:false` it also stops the sounding note |

`route` stays the Game Arp's route.

### Step reports to the page

- `clock:'root'` and `clock:'game'`: unchanged.
- New `{run, clock:'root-off', frame}`: the Root Arp's note stopped between steps. The page clears its key highlight. (`clock:'gate'` stays the Game Arp's.)

**Saved keys:** none added. No longer read: `project6581.worklet-drum-timing`, `project6581.worklet-game-arp-timing`, `project6581.worklet-note-controller`, and the address parameter `?workletNotes`.

## The handoff's questions

| Question | Answer |
| --- | --- |
| Chords | Decision 2. `chordNotes()` on the page is `keyboardChord(activeNotes().at(-1),chordSettings,scale).notes`. That function is pure. Changing a chord setting already restarts the arps when Game Arp is off, so the run always has the current settings |
| Letting go of the last key | Latch off: `keyUp()` calls `stopGenerators()`, so `stop` releases the note at once. Latch on: the latched keys play on. Both are the page's behavior today |
| Letting go of the current root, others held | The page picks a new root and stops the note at once (`arpStopVoice()`). `release-root` must do both when `gameOn` is false. With Chord on the page does neither, so the worklet ignores the message |
| Owners and routing | Keys `arp`, or `arp@0` to `arp@2` when `dispatchUsesLayer(arpRoute,'arp',chips)`. `layerGroup` only for route `layer`, as `play()` does |
| Ending a Root-only run | `gameStop()` and `stopArpClock()` both end it. Stop, preset load, Panic and engine restart all call them |
| Switching while playing | Game Arp, Latch, rate, pattern and BPM call `restartGenerators()`: `stop`, then a new `run`. Keys, scale and pattern come from the mirrored transport at each step. `keepStep` sends `rootStep` |
| MIDI clock | `followClock('arp',…)` retimes the silent page timer; `sync` with `clock:'root'` and `stepMs` passes it on, as with Game Arp on |
| Drum phase lock | `generatorGrid()` and `drumGrid()` read the page's grid timers, which keep running. No change |
| Testing the fallback without a switch | The test makes `AudioWorklet.prototype.addModule` reject for `sequencer-worklet-modules`. Checked in Chrome and WebKit 26.0: the app starts, reports the modules as unavailable, and the page plays drums and Root Arp. Playwright's `route().abort()` is **not** enough: Chrome does not pass worklet modules through it |

## Found while planning

Both are in the Game Arp's worklet player today, reproduced against `createWorkletGenerators`. Decision 4 fixes them in step 1.

1. **Scale changed while a note sounds.** `stop()` in `src/worklet-generators.js` resolves the note again with the new scale, finds no owner, and the note sounds past its gate-off, until the next note.
2. **Route changed while a note sounds**, for example SID 1 to All. The old owner `game` is never looked up again, so its note sounds until the arps stop. The page's `stop()` in `src/sid-studio.js` chooses its owner keys from the current route too, so expect the same in the fallback. That stays as it is; G5c removes it.

`play()` also resolves twice. For a chord that would be wrong: it would move chord tones that lie outside a locked scale. The page does not do that (`resolved:true`).

## Step 1. The worklet plays Root Arp alone

Nothing asks for it yet, so apart from the two fixes nothing changes for the player.

**`src/worklet-game-arp.js`**
- `rootStep({frame,notes,pattern,phraseLength,gameTrigger,resolve,gameOn=true})`: pass `gameOn` to `arpStep()`. Return `events` too, each with `frame`. With `gameOn:true` that is `[]`.
- `releaseRoot(note,{notes,pattern,gameOn=true,frame})`: return `[]` when `root.root!==note`. Otherwise pick the root as today. With `gameOn:false` and `root.last!==null`, also set `last` to null and return `[{type:'off',note:last,source:'arp',frame}]`. Else `[]`.
- `stop(frame)`: the Game Arp's note-off as today, then a note-off for `root.last` when there is one. `gameStep()` with no root keeps calling the inner `stopGame()`, so it does not touch Root Arp.

**`src/worklet-generators.js`**
- Import `keyboardChord` from `./keyboard-chords.js?v=__BUILD_ID__`. That file imports only `western-scales.js` and `sid-engines.js`.
- `run` defaults: add `arpRoute:'all'`, `chord:null`. `configure()` takes `arpRoute` when it is a string and `chord` when it is an object.
- `owners`: key → `{note,token,source}`.
- `playOne(note,{key,source,route,chipMask,layer,frame})`: as today, with `route` in place of `run.route`.
- `play(source,note,frame)`: `route` is `run.arpRoute` for `'arp'`, else `run.route`. Keys `source` or `source+'@'+chip`. **No** `resolveNote()`: the events are resolved.
- `stop(source,note,frame)`: release every owner with that `source` and `note`. No route, no `resolveNote()`.
- `apply(list)`: use `event.source`.
- New `chordNotes()`: null when `run.gameOn` or not `run.chord?.enabled`. Else `const root=activeNotes(transport).at(-1)`, and `root===undefined?[]:keyboardChord(root,run.chord,transport.scale).notes`.
- Root step in `block()`: `const chord=chordNotes()`, then `arp.rootStep({frame:step.frame,notes:chord??arpNotes(transport),resolve:chord?note=>note:resolve,gameOn:run.gameOn,…})`, `apply(result.events)`, and the report as today.
- `release-root`: return when `chordNotes()!==null`. Else apply the events of `arp.releaseRoot(…)`; if there are any, report `{run:run.id,clock:'root-off',frame}`.
- `run`: each clock takes its own `rootStepMs` or `gameStepMs`, else `arpStepMs(transport)` or `gameStepMs(transport)`. `run.clockTempo`, used for the Game Arp's gate, becomes `message.gameStepMs>0`.
- **A run that arrives late:** move the "skip steps more than one step behind" loop of `sync()` into `skipPassed(currentFrame)` on the step clock, returning the number skipped. `run` calls it after each `start()` and passes the result to `arp.skip()`. Without it, a late start at a fast rate would play several steps in one block.

**`src/sequencer-worklet-modules.js`**: `version:11`. Self-test: a run with `rootOn:true, gameOn:false, arpRoute:'sid1'` and key 60 held reports `[['on',60,'arp',0]]`.

**Tests** (fake clock, no wall-clock waits)
- `test/worklet-generators.test.js`: give `runPage`, `runWorklet` and `assertParity` options `game` (default true), `arpRoute` and `chord`, and pass the real `play(note,source,options)` through. Same notes, chips and releases from page and worklet, within one block, for:
  - Up, Down and Up/Down, at 1/4 and 1/16. Not Random, which draws its own numbers.
  - Arp routes SID 2, All with SID 2 off, and Layer.
  - Scale lock on, with keys outside the scale.
  - Chord major with first inversion, in C major locked, on D: F sharp stays F sharp.
  - Keys added and released mid-run, with and without Chord.
  - A start from step 5.
- `release-root`, Root Arp alone: the note stops at once, no extra note sounds, the next step plays a key still held. With Chord on, nothing stops.
- `stop` in a Root-only run releases the note and leaves no owners.
- Regression, each failing before the change: scale changed before a gate-off; route changed from SID 1 to All. In both, no old note is left.
- A run 200 ms late at 1/32 plays one step in its first block, and its counter has moved past the others.
- `rootStepMs` without `gameStepMs` sets the Root clock.
- `test/worklet-game-arp.test.js`: `rootStep` with `gameOn:true` returns no events.
- `test/sequencer-worklet-modules.test.js` and the processor test: version 11.

**Done when:** `npm test` and `npm run lint` pass.

## Step 2. The page asks for it

**`src/performance-play.js`**
- `let workletRun=null`, and `endWorkletRun()`: if a run is on, set it to null and call `workletGenerators.stop()`. Call it first in `gameStop()` and in `stopArpClock()`. Remove `game.worklet` and `game.workletRun`.
- `restartGenerators()`: `if(workletGenerators?.active()){startWorkletGenerators(…);return}`, without `gameEnabled()`.
- `startWorkletGenerators()`:
  - `delayMs=forcedDelayMs??drumGrid()?.delayToGrid(leadMs)??0` (decision 1)
  - `run({rootOn:arpEnabled(),gameOn:gameEnabled(),seqPreview,delayMs})`, plus `rootStepMs` and `gameStepMs`, each only when its `clockStepMs()` is not null
  - start `gameTimer` and `followClock('game',…)` only when `gameEnabled()`
- `applyWorkletReport()`: compare `step.run` with `workletRun`. For `clock:'root-off'`, `getArpKeyVisual().clear('root')`.
- Return `workletRunning:()=>workletRun!==null` as well.

**`src/sid-studio.js`**
- `workletGenerators.run({rootOn,gameOn,seqPreview,delayMs,rootStepMs,gameStepMs})`: send `gameOn` as given, and each step length when it is above 0.
- `generatorConfig()`: add `arpRoute:performanceRouting.getState().arp` and `chord:{...chordSettings}`.
- `syncGeneratorConfig()`, `syncWorkletGameArpReport()`, `receiveGeneratorReport()` and `getPlayback()`: `workletRunning()` in place of `game.worklet`. Declare it with the other late-bound functions: `let workletRunning=()=>false`.
- `mountKeyboard({…,workletRunning})`.

**`src/keyboard-input.js`**: `workletRunning=()=>false` in `createKeyGesture`; `keyUp()` tests it in place of `game.worklet`.

**Tests**
- `test/worklet-generators.test.js`, `mountWorkletMode`: add `gameOn`. Root Arp alone sends one `run` with `gameOn:false`, then only `root` syncs, and the page plays nothing.
- Each of `gameStop()`, `stopArpClock()` and `stopGenerators()` ends that run with exactly one `stop`.
- Game Arp turned on, then off, mid-run: `stop` and `run` each time, with the right `gameOn`.
- First step: `delayMs` 0 without drums. With a drum grid, a drum step at least 50 ms away.
- Not available: the page plays Root Arp as before.
- `test/midi-clock-sequencers.test.js`: Root Arp alone sends `rootStepMs` and `stepMs`.
- `test/phase-lock.test.js`: drums started during a Root-only run land on its grid.
- Move the existing uses of `game.worklet` to `workletRunning`.

**Done when:** the tests pass. In Chrome and WebKit, with Root Arp alone, the activity log's `arp` note-ons have `player:'worklet'`.

## Step 3. The settings go

1. **`index.html`**: remove the whole section `timingPrefsTitle`, "Timing (advanced)". It holds only the two switches.
2. **New `src/worklet-clock.js`**:
   ```js
   /** Bundle v6+, self-test passed. Moved from studio-preferences-ui.js. */
   export function workletDrumsSupported(support);
   /** Bundle v11+, self-test passed. */
   export function workletGeneratorsSupported(support);
   /** null when the audio clock can play; else 'starting' | 'not-loaded' | 'self-test' | 'old-version'. */
   export function pageClockReason(support,minimumVersion);
   ```
3. **`src/studio-preferences-ui.js`**: remove `WORKLET_NOTES_KEY`, `workletNotesRequested`, `WORKLET_DRUM_TIMING_KEY`, `workletDrumTimingStatus`, `mountWorkletDrumTimingPref`, `WORKLET_GAME_ARP_TIMING_KEY`, `workletGameArpTimingStatus`, `mountWorkletGameArpTimingPref` and the two `…Supported` functions.
4. **`src/sid-studio.js`**:
   - Remove both mounts and their `refresh()` calls.
   - Drums: `workletDrumsSupported(audioTiming.sequencerModules)` where `workletDrumTiming.active()` stood (`auditionDrumLane`, `workletDrums`).
   - Arps: `active()` tests `workletGeneratorsSupported(audioTiming.sequencerModules)`.
   - `selectNoteController()`: the worklet writes the notes whenever `noteControllers.supported(…)`.
   - `audioTiming.workletDrumTiming` and `.workletGameArp`: replace `enabled` with `reason`. Keep both names, which the test hooks give out. Drop `requested` from `audioTiming.noteController`.
   - On `sequencer-support` with a reason: `traceStudio('page-clock-fallback',{reason})`.
5. **`src/audio-timing-panel.js`**: "Drum timing" and "Arp timing" each say the audio clock, or the page timer with its reason. `formatNoteController` loses its `requested` branch.
6. **`src/studio-test-hooks.js`**: update the comment on `audioTiming`. No code change.

**Tests**
- New `test/worklet-clock.test.js`: the four reasons, null, and the version limits.
- Remove the tests of the two settings and of `?workletNotes` from `studio-preferences-ui`, `worklet-generators` and `worklet-note-controller`.
- Drop the removed names from the stand-ins in `note-controller-switch` and `sid-startup`. Add: modules not supported keeps the page's note controller.
- Check the diagnostics lines for the clock's state and the counts, not the sentence.

**Done when**
- This finds nothing: `grep -rnE "workletNotesRequested|TimingPref|worklet-(drum|game-arp)-timing|worklet-note-controller'" src index.html`, apart from imports of the module file `worklet-note-controller.js`.
- With all three keys saved as `off`, the audio clock plays drums and both arps.

## Step 4. Browser tests and documents

- **New `test/fixtures/block-sequencer-modules.js`**, for `addInitScript({path})`:
  ```js
  const addModule=AudioWorklet.prototype.addModule;
  AudioWorklet.prototype.addModule=function(url,options){
   if(String(url).includes('sequencer-worklet-modules'))return Promise.reject(new Error('blocked by the test'));
   return addModule.call(this,url,options);
  };
  ```
- **`scripts/browser-smoke.mjs`**
  - Remove `setWorkletDrums` and both `isChecked` checks.
  - `drumShadow.compared>=16` and `hitsMatch===compared` move onto the run the worklet plays. Checked: 28 of 28 there, in both browsers.
  - New: Root Arp alone with a key held. At least 8 steps, no error, note-ons from `arp` with `player:'worklet'`. After release, as many note-offs as note-ons.
  - New: a second page with the fixture. `sequencerModules.available` is false; drums, Game Arp and Root Arp each give note-ons without `player`; `playback().worklet` is false.
- **`scripts/drafts-smoke.mjs`**: drop the saved key. Section 2 runs on the audio clock, and its second run on a page with the fixture.
- **`scripts/midi-clock-smoke.mjs`**: the "page-timer drums" scenario uses the fixture in place of the saved key.
- **`docs/drum-sequencer-ipad-qa.md`**: remove the steps that change the settings. Add the iPad check below.
- **`agents/ui2-control-inventory.md`**: remove the two rows. **`ROADMAP.md`**: tick G5b.

**Done when**
- `npm test` and `npm run lint` pass.
- `browser-smoke.mjs` passes in Chrome and WebKit; `drafts-smoke.mjs` and `midi-clock-smoke.mjs` pass in Chrome.
- **Busy page**, in Chrome: Root Arp alone at 1/16 and 120 BPM for 10 s, while a script blocks the page for 200 ms every 700 ms. Every gap between `arp` note-on frames is within 3 ms of 125 ms. Run it on `main` too and put both results in the pull request.

## Step 5. Edward's iPad check

At app.project6581.com, after the merge. There is no switch to go back, so this comes before G5c.

1. **Root Arp alone**, a chord held, 1/16, one minute, while changing pages: even, no stuck note.
2. **A key press** starts it as quickly as before.
3. **Let go** of one key, then all. Then the same with Latch on.
4. **Chord on**, Root Arp on: it steps through the chord, and follows a new key.
5. **While it plays:** Game Arp on and off, a new scale, a new play target for Root Arp. No note stays.
6. **Drums on**, then Root Arp: they land together.

If it goes wrong: undo the pull request as a whole. The settings come back with it, and saved choices count again.

## Risks

| Risk | First thing to look at |
| --- | --- |
| A stuck note | Diagnostics → activity log: a note-on from `arp` without its note-off. Then the owners in `stop(source,note)` |
| No sound from Root Arp | `workletGameArp.error` in the bundle ("note controller not ready", "no transport mirrored") and `reason` |
| A choked first step on the iPad | `workletGameArp.leadMs`, now at or below 0 without drums. Far below −20 means that messages arrive late |
| Wrong chord tones | `resolve` in the root step, and any `resolveNote()` left in `play()` |
| iPad or desktop app | They use the same files. No native change |

## Delivery

One pull request, `feat:`, one commit per step, then the `chore: version` commit. Merge on Edward's word.
