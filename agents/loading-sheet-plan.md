# Loading sheet: the 6581 warming up

Status: **done, 0.199.0 (2026-12-27).** Built in pull requests 521 and 522, and checked by Edward on the iPad.

Drawing: **A, "Heat goes round the pins"**, chosen by Edward 2026-12-27, on the canvas [SID Studio loading sheet](https://claude.ai/artifact/Uh2Fr93VTtmGu4JLSdJySS).

## Goal

One sheet covers the app while it cannot be used:

1. **At page load**, so the raw interface is never seen.
2. **While the audio engine starts again**, such as turning on threaded render.

The chip shows the engine's real startup stages. When the audio-out pin lights, the app is ready.

## What was measured (2026-12-27)

| Wait | Where | Length |
| --- | --- | --- |
| Raw interface visible at page load | Chrome / WebKit 26.0 here, every file delayed 60 ms | about 0.8 s / 0.7 s |
| Page start until the engine is ready | the same | 2.2 s / 2.9 s |
| Threaded render on | the same | 2.9 s / 4.4 s |
| Threaded render off | the same | 0.7 s / 1.3 s |
| Restart, threaded render off | the same | 0.7 s / 1.2 s |
| Threaded render on | Edward's iPad, 0.196.3 | 5.3 s, 2.6 s of it starting the workers |

## Out of scope

- **Patch loads and SID model changes** (80 to 240 ms, about 1.2 s at worst on 2 cores). A sheet would flash while trying out sounds.
- **Effects cost, recordings, exports.** They show their own progress, and the app stays usable.
- **The blank page before the stylesheets arrive.** Chrome can paint the sheet earlier when the stylesheets come after it in `<body>`; WebKit cannot (checked: first paint 1510 ms with a stylesheet delayed 1500 ms). So the stylesheets stay in `<head>`, and the sheet may use them.
- The iPad app's launch screen (a photo of a 6581). The sheet follows it.
- Any change to the sound or to how the engine starts.

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| 1 | At page load the sheet stays until the interface is mounted **and** the engine is ready (Edward, 2026-12-27) | Keys pressed before that are ignored (`sidEngineBusy()`), so an earlier view would look usable and not be |
| 2 | It is a `<dialog>`. At page load it is in the markup with `open`; for a restart it is opened with `showModal()` | The threaded render switch is inside the Preferences dialog. Only another modal dialog opens above that. Checked in Chrome and WebKit: it covers Preferences, Esc does not close it when `cancel` is prevented, and closing it puts the focus back |
| 3 | A restart shows it after 250 ms | A shorter wait does not flash, and Safari can close the select a change came from |
| 4 | When the engine is ready, the chip finishes in 300 ms, then the sheet goes | The last pins and the audio-out lead must be seen lighting |
| 5 | It gives up after 6 s without a new stage or a newly ready worker | It must never trap anyone. Enable audio, Retry and the status bar are under it |
| 6 | Pins count finished work only. The next pin blinks | No made-up percentage |

## How it works

```
startSid() ──begin──> loading sheet <──stage('workers', 1/3)── createReSidFpAudio onProgress
    │                      │
    └──finish(ok)──────────┘──> pins, number, four labels
```

### Stages

| Stage | Begins | Pins finished when it ends, threaded render on | Off |
| --- | --- | --- | --- |
| `loading` | `begin()` | 9 | 14 |
| `workers` | "Starting SID render workers…" | 21 | not used |
| `chip` | the worklet's first `init-progress` message | 28 | 28 |
| ready | `finish({ok:true})` | 28, then the audio-out lead | the same |

- `workers` has real parts: each worker that answers `ready` finishes a third (or a sixth) of its 12 pins.
- `loading` and `chip` have no parts. Their pins light one by one, 80 ms apart, up to the last but one. That last pin blinks until the stage ends.
- Pin numbers as on the chip: 1 to 14 along the bottom from the left, 15 to 28 along the top from the right. Pin 27 is audio out.

### New file `src/loading-sheet.js`

```js
export const LOADING_SHEET_TIMING=Object.freeze({showAfterMs:250,pinMs:80,blinkMs:500,finishMs:300,giveUpMs:6000});
/** Pure: the last pin each stage finishes, e.g. {loading:9,workers:21,chip:28}. */
export function stagePins(threaded);
/** Pure: {lit, limit} for a stage and its finished part (0..1, or null when it has none). */
export function pinTarget(stage,part,threaded);
/** Pure: the number's colour step, 0 (cold) to 4 (cream), from the pins lit. */
export function heatStep(lit);
export function createLoadingSheet({dialog,trace=()=>{},now,setTimer,clearTimer,reducedMotion=()=>false});
// -> {begin({threaded,reason}), stage(name,part=null), finish({ok}), interfaceReady(), active}
```

- `begin` while it is already active changes only `threaded`. So the restart handler can call it before the old engine closes, and `startSid` may call it again.
- `stage` never goes back to an earlier stage.
- `finish({ok:false})` closes at once: the error is in the status bar and Retry is in the top bar.
- `interfaceReady()` is for page load: the sheet closes when both it and `finish` have come. A restart does not wait for it.
- Opening for a restart: `if(!dialog.open)dialog.showModal()`, and `dialog.addEventListener('cancel',e=>e.preventDefault())`. The page-load dialog is open without being modal: `showModal()` on it throws `InvalidStateError`, so call `close()` first if that is ever needed.
- It writes only: `data-lit`, `data-heat`, `data-ready` and `data-dim` (the blink) on the dialog, `data-state` (`done`, `working` or none) on each pin and label. The stylesheet does the rest.
- Every ending calls `trace('loading-sheet',{reason,shownMs,end})` with `end` one of `ready`, `failed`, `gave-up`, `short` (over before 250 ms).

**Saved keys:** none.

## Step 1. The module (one pull request with step 2, `feat:`)

**Files:** new `src/loading-sheet.js`, new `test/loading-sheet.test.js`.

**Tests**, with a fake clock and a plain object as the dialog (`open`, `show`, `showModal`, `close`, `dataset`, `querySelectorAll`):
- `stagePins` for both cases; the pins never decrease through a start.
- Workers: 0, 1, 2 and 3 of 3 ready give 9, 13, 17 and 21 pins.
- Never more pins than the stage has finished, except the sweep, which stops one short.
- A restart over in 200 ms never opens the dialog. One of 300 ms does, and closes after `finishMs`.
- A failed start closes at once, with no finishing animation.
- No new stage for 6 s closes it; a stage that comes later does not open it again.
- Page load: `finish` alone does not close it, nor `interfaceReady` alone; both do, in either order.
- `begin` twice opens it once.

**Done when:** `npm test` and `npm run lint` pass. Nothing uses the module yet.

## Step 2. Page load (the same pull request)

1. **`index.html`**: the first child of `<body>`, before `<main>`:
   `<dialog id="loadingSheet" class="ss-loading is-boot" open tabindex="-1" aria-label="Loading the sound engine">`, holding the chip as inline SVG (`aria-hidden="true"`) and the four labels: Loading, Workers, Chip, Ready.
   - The chip: `viewBox="40 40 944 536"` and the shapes of the canvas file `project/Main.dc.html`. The two dashed pin rows become 28 `<rect class="ss-loading__pin" data-pin="1…28" width="30" height="74">`. Pins 1 to 14: `x=107+60*(pin-1)`, `y=480`. Pins 15 to 28: `x=107+60*(28-pin)`, `y=106`.
   - The labels stay `visibility:hidden` until `begin()`. Before that the page does not know whether threaded render is on. With it off, Workers is `hidden` and the others share the row.
2. **New `src/ui2/loading-sheet.css`**, linked last in `<head>`, sizes in `--u`, colours from the tokens:

   | Part | Token |
   | --- | --- |
   | Ground, notch | `--case` |
   | Chip body | `--ink` |
   | Pin, cold / lit | `--ink-muted` / `--accent` |
   | Number, cold to hot | `--control-edge`, `--rule`, `--accent`, `--control-ink`, `--panel` |

   - Blinking: opacity, once a second, from a 500 ms timer in the module (`data-dim`). Not a CSS animation: that redraws on every frame and held up the engine's start by about 200 ms in WebKit (measured 2026-12-27). For the same reason the number changes colour without a fade. Under `prefers-reduced-motion: reduce` nothing blinks, and `reducedMotion()` lights pins without the sweep.
   - `.is-boot` fills the window with `position:fixed`, above everything.
   - **If the scripts never run:** `.is-boot{animation:ss-loading-give-up 0s 20s forwards}` hides it with `visibility:hidden`. `begin()` removes the class.
3. **`src/studio-bootstrap.js`**: make the sheet first in `bootSidStudio()`, before `installIpadBackup()`, which may take a moment in the iPad app. Call `begin({reason:'page-load',threaded:readThreadedRender().enabled})`. Pass the sheet to `startSidStudio({studioTrace,guard,$,loadingSheet})`. In its `catch`: `finish({ok:false})`. After `mountInOrder(...)`: `interfaceReady()`, whether or not a part failed.
4. **`src/create-residfp-audio.js`**: `onProgress(message,stage,part)`. Existing callers ignore the new arguments.
   - "Starting SID render workers…": `'workers',0`.
   - In each worker's `ready` branch: count it, then `onProgress(null,'workers',done/ranges.length)`.
   - `init-progress`: `onProgress(data.message,'chip')`.
5. **`src/sid-studio.js`**, in `startSid`'s `load()`:
   - at the start: `loadingSheet.begin({threaded:threadedRenderRequested,reason:'engine-start'})`;
   - in `progress(message,stage,part)`: skip the trace and status line for a null message, and call `loadingSheet.stage(stage,part)` when there is a stage. Keep the `current()` check, so an old attempt cannot move it;
   - in `finally`: `loadingSheet.finish({ok:Boolean(sidAudio)})`.
   - A click on the sheet calls `armSidResume()`. A first tap that lands on it then turns the audio on. It is not lost.

**Tests**
- `test/sid-startup.test.js`: add `loadingSheet` to its stand-in scope. A start that works, one that fails and one that times out each end with exactly one `finish`, with the right `ok`.
- `test/ui-version.test.js`: the new stylesheet in its list.
- `scripts/browser-smoke.mjs`: at `domcontentloaded` the dialog is open and covers the window. When the engine is ready and the interface mounted, it is closed, and a key plays.
- `scripts/startup-guard-smoke.mjs`: with the studio broken on purpose, the sheet is gone and Preferences opens.

**Done when**
- The tests pass, and both smoke scripts pass in Chromium and WebKit.
- With every file delayed 60 ms, screenshots 50 ms apart from first paint show the sheet or the finished interface, never the raw page.
- With `src/studio-bootstrap.js` answering 404, the sheet is gone after 20 s.
- The time until the engine is ready is within 100 ms of before (median of 5 loads, same machine). The finishing 300 ms comes on top.

## Step 3. Engine restarts (one pull request, `feat:`)

1. **`src/sid-studio.js`**, the `outputDiagnosticRestart` click handler: after its busy check and before `retireSidAudio()`, `loadingSheet.begin({threaded:threadedRenderRequested,reason:'restart'})`. In its `catch`: `finish({ok:false})`, because `retireSidAudio()` can fail before `startSid()` runs. (Built in its `finally`, when there is no engine: `startSid()` can also refuse to start.)
2. Nothing else calls the sheet. Threaded render, its workers and render-ahead, Buffer size and Sample rate all restart through that handler. Retry goes through `startSid()`.
3. **`docs/live-output-diagnostics.md`**: the `loading-sheet` line in the trace.

**Tests**
- A restart whose close fails ends the sheet.
- `scripts/browser-smoke.mjs`: open Preferences, turn threaded render on. The sheet covers Preferences. After it goes, Preferences is still open, the switch is on and has the focus, and a note plays. Pressing Esc while it shows closes neither dialog.

**Done when:** the tests pass, and the smoke passes in Chromium and WebKit.

## Step 4. Check on the iPad (Edward), then docs

- [x] Load app.project6581.com three times: the chip, then the finished interface. Nothing raw in between.
- [x] Preferences → Audio engine → Multithreaded SID rendering, on and off: pins move while the workers start, then audio out lights, and Preferences is still there.
- [x] The first tap after a load turns the audio on.
- [x] Copy bundle: `loading-sheet` lines with `end: ready`, and none with `gave-up`.
- [x] iPad Settings → Accessibility → Motion → Reduce Motion on: no blinking.
- [x] `ROADMAP.md` ticked. The sheet is a component in the design system SID Studio v2.

## Risks

| Risk | First check | Way out |
| --- | --- | --- |
| In Safari the engine is not ready until the first tap, so the sheet waits for it | Step 4, first load. `gave-up` in the trace | The sheet closes after 6 s, and a tap on it starts the audio. If it happens, make page load end at `interfaceReady()` |
| Drawing takes processor time while the workers warm up | Step 2's timing check, then the iPad's "Threaded render on" time against 5.3 s | Drop the sweep: light a stage's pins together |
| A browser script or test clicks through the sheet | The full smoke scripts, all of them | Wait for the dialog to close in the script |
| Something else opens a dialog during a start | Search for `showModal(` in `src/` | The sheet closes by itself; no change |

## Size

Two pull requests: steps 1 and 2 together, then step 3. Most of the work is in step 2. No native or WASM change.
