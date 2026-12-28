# Threaded render through shared memory

Status: **step 0 done, 2026-12-26: the plan is worth building** (results under Step 0). Steps 1 to 3 are built. Open: the iPad checks in step 4, and step 5. Edward chose "Plan a real fix" over a warning on Safari.

## Goal

Threaded render keeps playing while the page is busy, in Safari on the iPad too.

## Why it fails today

```
now:      worklet --message--> [page's main thread] --> worker
          worklet <--message-- [page's main thread] <-- worker
planned:  worklet <==== shared memory ====> worker
```

- Safari hands `MessagePort` messages between a worker and an AudioWorklet to the page's main thread (`WorkerMessagePortChannelProvider.cpp` calls `callOnMainThread`). When the page is busy for longer than the render-ahead (11 or 21 ms), every worker's result is late and all chips go silent together.
- Edward's iPad, 0.193.0, 6 workers, 21 ms: 15,123 of 240,000 blocks missed, 5.2 of 6 workers late each time. About 40 s of silence in 11 minutes.
- WebKit changed this on 2026-12-22 ([83555](https://github.com/WebKit/WebKit/pull/83555), 331305@main). Which Safari will have it is not known. Safari 27.0.1 is older.

## Out of scope

- **The GitHub Pages address.** It cannot send the headers, and this plan no longer adds a service worker to fake them (decided 2026-12-26, with the choice to host the studio at https://app.project6581.com as well: [docs/cloudflare-app-hosting.md](../docs/cloudflare-app-hosting.md)). There, threaded render keeps using messages, as now.
- Moving saved sounds from one address to the other. Export and import do it by hand today.
- The iPad app (Capacitor) **until step 5 says how**. Its pages come from `capacitor://localhost`, where these headers are not set, so it keeps messages for now.
- Any change to the sound, the WASM, or single-thread render.

## Facts and assumptions

| # | Fact or assumption | Source |
| --- | --- | --- |
| 1 | `SharedArrayBuffer` needs `crossOriginIsolated`: headers COOP `same-origin` and COEP `require-corp` on the page | [web.dev](https://web.dev/articles/coop-coep) |
| 2 | GitHub Pages cannot send them. Cloudflare can: `workers/app/_headers` sends both for every file at `app.project6581.com` | [Cloudflare `_headers`](https://developers.cloudflare.com/workers/static-assets/headers/) |
| 3 | **Safari trap 1:** a `SharedArrayBuffer` sent to an AudioWorklet with `postMessage` arrived as a copy. Only `processorOptions` was fixed, in 2022. So the memory must exist before the node is made | [WebKit 237144](https://bugs.webkit.org/show_bug.cgi?id=237144) |
| 4 | Safari trap 2 (module workers failing to load together under a service worker that adds COEP, [WebKit 322883](https://bugs.webkit.org/show_bug.cgi?id=322883)) does **not** apply: there is no service worker. Step 0 still counts the workers that load |  |
| 5 | The app loads nothing from another address. The one cross-origin call, to `diagnostics.project6581.com`, uses CORS, which COEP allows | Searched `index.html` and `src/` |
| 6 | Assumed: `Atomics.notify` works inside an AudioWorklet, and `Atomics.wait` inside a worker, in Safari | Step 0 checks it |

## Step 0. Probe page: is it needed, and does it work? (one pull request, `chore:`)

**Built 2026-12-26** (`lab/shared-memory-probe/`). In headless Chrome, isolated: messages 5 ms, shared memory 4 ms, 6 of 6 workers. Waits are wall-clock time taken when the answer arrives, not counted blocks: blocks come in bursts. Not isolated, the page runs the Messages test only, so that half can be run on the iPad at the GitHub Pages address today. 
**Results at https://app.project6581.com, 2026-12-26 (Edward):**

| Device | Isolated | Messages, longest wait | Shared memory, longest wait | Workers |
| --- | --- | --- | --- | --- |
| iPad, Safari 27.0.1 | true | **170 ms** (822 answers) | **6 ms** (2446 answers) | 6 of 6 |
| Mac (sigint), Chrome 159 | true | 0 ms (1885) | 0 ms (1900) | 6 of 6 |

**Decision by the table below: build steps 1 to 4.** In Safari a message waits for the page (170 ms against a 100 ms block); shared memory does not (6 ms, under the 11 ms render-ahead). The headers arrive, the memory is shared in the worklet (trap 1 is avoided by `processorOptions`), and `Atomics.wait` and `notify` work (assumption 6 holds). Chrome does not have the problem.

**Files, all new:** `lab/shared-memory-probe/index.html`, `probe.js`, `probe-worklet.js`, `probe-worker.js`. No app file changes. `scripts/sid-lab-stage-preview.mjs` already copies `lab/`, so it deploys with the app. **It must be opened at `https://app.project6581.com/lab/shared-memory-probe/`**, so this step waits for that address to be live; a PR preview on GitHub Pages is not isolated. Remove the folder when this plan ends.

**The page has one button, Run, and a table of results.** Run does this:

1. Reads `crossOriginIsolated`. When it is false the page says so, names the address above, and runs only the Messages test.
2. **Messages:** a worker answers numbered `MessagePort` messages from the worklet. The page blocks itself for 100 ms, twice a second, for 10 s (`while(performance.now()<end);`). The worklet posts the longest wait for an answer, in ms.
3. **Shared memory:** the same 10 s, with an `Int32Array` on a `SharedArrayBuffer` passed in `processorOptions`: the worklet does `Atomics.store` and `Atomics.notify`, the worker `Atomics.wait` and `Atomics.store`.
4. **Six module workers**, started together: how many loaded.

**Results shown:** Safari version, `crossOriginIsolated`, longest wait for each way, workers loaded.

**Done when:** in headless Chrome the page shows `crossOriginIsolated: true` and a shared-memory wait under 10 ms, and Edward has run it on the iPad at the address above.

| Result on the iPad | Then |
| --- | --- |
| Messages under 20 ms | Safari has the fix. **Stop: this plan is not needed** |
| Messages near 100 ms, shared under 10 ms | Build steps 1 to 4 |
| Shared memory fails | Stop. Wait for Safari |
| The page is not isolated | Check `curl -sI https://app.project6581.com/` for the two headers (`workers/app/_headers`) |

## Step 1. The ring (one pull request, `chore:`; nothing uses it yet)

**New `src/sid-shared-ring.js`**, loaded like `sid-thread-mix.js` (worklet: `addModule`, sets `globalThis.project6581SharedRing`; worker and tests: import).

```js
export const RING_SLOTS=64;          // blocks; must be more than 2 x the longest lead (8)
export const OPS_PER_SLOT=4096;      // numbers, not ops
export function sharedRingBytes(ranges);
export function createSharedRing(ranges);         // -> {buffer, ranges}; page
export function ringForWorklet({buffer,ranges});  // -> {request(b,ops), result(worker,b), full(b), close()}
export function ringForWorker({buffer,ranges},index); // -> {next(), finish(b,acc,peaks), fail()}
```

**Memory**, one `SharedArrayBuffer`, in this order:

| Part | Type | Size |
| --- | --- | --- |
| `requested`: blocks requested so far | Int32 | 1 |
| `state`: 0 running, 1 closed | Int32 | 1 |
| `done[worker]`: blocks finished so far | Int32 | workers |
| `failed[worker]` | Int32 | workers |
| `opCount[slot]` | Int32 | 64 |
| `ops[slot]` (gain in dB is not a whole number) | Float64 | 64 x 4096 |
| `acc[worker][slot]` | Int32 | workers x 64 x 512 |
| `peaks[worker][slot]` | Float32 | workers x 64 x 6 |

Start each part on an 8-byte boundary. The slot of block `b` is `b % RING_SLOTS`.

**Rules**
- `request(b,ops)`: write the ops and `opCount`, then `Atomics.store(requested,b+1)`, then `Atomics.notify(requested)`. The order matters: the store publishes the slot.
- More than `OPS_PER_SLOT` numbers: write whole ops up to the limit and return the rest, which the caller keeps for the next block. Never cut an op in two, never drop one.
- `next()` in the worker: while `requested <= done[me]`, `Atomics.wait(requested, seen, 1000)`; returns `{b,ops}`, or null when closed.
- `finish(b,…)`: write the result, then `Atomics.store(done[me],b+1)`.
- `result(worker,b)`: null while `Atomics.load(done[worker])<=b`, else views on the slot. No copy, no new arrays per block.
- `full(b)`: true when some worker has not finished block `b-RING_SLOTS`. Writing `b` would overwrite what that worker still needs. A worker that called `fail()` is skipped, so its chips go silent and the others keep playing.

**As built:** the ring imports `sid-thread-mix.js`, which gained `wholeOpsLength(ops,limit)` (where an op stream may be cut). The page closes the ring with `ringForWorklet(ring).close()`.

**Tests, `test/sid-shared-ring.test.js`** (Node has `SharedArrayBuffer`): ops and results come back unchanged over 200 blocks, so the slots wrap; a result is null until finished; ops with a fraction (gain -3.5) survive; too many ops spill to the next block in order, with no op split; `full()` with a stopped worker; `close()` ends a waiting `next()`, with a real `worker_threads` worker.

**Done when:** `npm test` and `npm run lint` pass.

## Step 2. Workers and engine use it (one pull request, `feat:`)

1. **`src/sid-thread-mix.js`, `createThreadedExports`**: takes `ring` in place of `ports`. Mixing, chip ranges and statistics stay as they are.
   - Start: `ring.request(b,[])` for `b < lead`.
   - `sid_render`: when `ring.full(next+lead)`, output silence, count the block in `missingBlocks` and `silentBlocks`, keep the ops, and **do not advance `next`**. Both sides then pause together and the render-ahead stays the same.
   - Otherwise: request `next+lead`, mix `ring.result(worker,next)`, a missing one is silent as today.
2. **`src/sid-render-worker.js`**: the `init` message may hold `{ring,index}` in place of `port`. After `ready`, loop: `next()`, `applyThreadOps`, `sid_render_range`, `finish`. The loop blocks this worker's event loop; that is fine, it gets no more messages. An error: `fail()`, then `self.postMessage({type:'error',…})`.
3. **`src/create-residfp-audio.js`**
   - `const shared=threadedRender&&globalThis.crossOriginIsolated===true`. Make the ring **before** `new AudioWorkletNode(context,'residfp-processor',…)` and pass it as `processorOptions:{ring}` (trap 1).
   - Workers start together, as now. The `deadline()` around them stays.
   - Not isolated: `MessagePort`s, exactly as now.
   - `threadInfo` gets `transport:'shared'|'messages'`. It is already in the bundle and in `missedBlocks`.
   - On close: `ring.close()`, then `terminate()` as today.
4. **`src/residfp-worklet.js`**: the constructor keeps `options.processorOptions?.ring`; `threaded-render` with `shared:true` uses it.

**Data flow:** note, `sid_write` in the worklet, `ops[slot]`, worker applies them, `sid_render_range`, `acc[worker][slot]`, `mixBusAccumulators`, output.

**Saved keys:** none new. `project6581.threaded-render` is unchanged.

**Tests**
- `test/sid-threaded-render-parity.test.js`: run its cases for both ways. The bounds stay.
- `test/sid-thread-mix.test.js`: a full ring outputs silence, keeps the ops, and carries on in step afterwards.
- The bundled engine tests must still pass without `SharedArrayBuffer`.

**Done when:** tests pass, and in Chrome, served with the two headers (`serve()` in `scripts/level-survey-lib.mjs` sends them), `threadInfo.transport` is `shared` and a page blocked for 100 ms twice a second for 20 s misses no block after the first 5 s. With the headers off, transport is `messages` and sound plays.

**As built, 2026-12-26**
- `createThreadedExports` takes `ring` or `ports`. The ports are wrapped in the same methods as the ring (`messageLink`), so there is one `sid_render`.
- After `ready` the page keeps listening to a worker that uses the ring, because its errors come by `self.postMessage`.
- `scripts/serve-isolated.mjs` serves the repository with the two headers; the smoke workflow uses it.

Chrome on 2 cores, 3 workers, 21 ms, drums playing, blocks missed per 5 s:

| Page | Transport | First 5 s | The next 20 s |
| --- | --- | --- | --- |
| Quiet | shared | 207 of 1792 | 0 of 6912 |
| Blocked 100 ms twice a second | shared | 207 | 0 |
| Quiet | messages | 232 | 0 |
| Blocked 100 ms twice a second | messages | 238 | 1 |

WebKit 26.0 (Playwright, Linux), the same machine and settings:

| Page | Transport | First 5 s | The next 25 s |
| --- | --- | --- | --- |
| Quiet | shared | 545 of 1920 | 28 of 8576 |
| Blocked 100 ms twice a second | shared | 582 | 66 of 8448, all in one 5 s stretch |
| Quiet | messages | 753 | 161 of 8704 |
| Blocked 100 ms twice a second | messages | 1015 | **2573 of 8576 (30%)** |

The first seconds missed blocks on both transports; see "Start-up misses" below.

**Found on the way, fixed in 0.196.1:** drum Run pressed in the first moment after a load was sometimes silent until Stop and Run, with threaded render off too. The page sent a new engine the sequence only with its next modulation update; a Run before that was dropped.

### Start-up misses (looked into 2026-12-26, changed in 0.196.2 and 0.196.3)

- **Main cause: late blocks were skipped.** After one stall the workers still had to render every skipped block, so they stayed late. The worklet now waits: it plays silence and mixes the late block on its next call. `full()` is gone from the ring, which can no longer fill.
- **Second cause: WebKit starts WebAssembly slowly.** A worker's first 10 blocks took 7 to 23 ms each, against about 0.5 ms after 50 to 200 blocks. A second engine of the same module is fast from its first block, so each worker first runs a throwaway one (`src/sid-engine-warmup.js`: 200 blocks, or 1 s on a slow computer). On 2 cores with 6 workers this adds about 1.1 s (WebKit) or 0.4 s (Chrome) to the load, with threaded render on only. Edward chose it over waiting for the iPad check (2026-12-27).
- When audio starts without a tap, the browser asks for the first 200 to 300 blocks two to three times faster than real time. On a tap it does not.

Audio started by a tap, WebKit 26.0, 2 cores, blocks missed in the first 2 s or so (mean):

| Workers | Skipping (0.196.1) | Waiting | Waiting and warm-up |
| --- | --- | --- | --- |
| 3 | 227 | 119 | 88 |
| 6 | 866 | 370 | 223 |

Playing on with the page blocked 100 ms twice a second, 3 workers, after the first 5 s: shared memory 66 of 8448 before, 0 of 8704 now; messages 2573 of 8576 (30%) before, 1747 of 8576 (20%) now.

## Step 3. The app says which way it runs (in step 2's pull request)

The page is isolated by its address, so there is nothing to load or register.

- **Settings row for threaded render** (`threadedRenderStatus` in `src/threaded-render-pref.js`): when it is on and `crossOriginIsolated` is false in Safari, one line of help says the shared way is at app.project6581.com. No reload.
- `apps/desktop/main.cjs`: **tried and taken out (2026-12-26).** With the two headers added in `protocol.handle`, the desktop smoke tests passed on Linux and Mac, but on Windows the window's first load hung on and off (`page.waitForURL` timed out, 4 runs of 4). The desktop app is Chromium, where messages do not wait for the page, so it keeps messages.
- `scripts/browser-smoke.mjs`: its server sends the two headers; with threaded render saved as on, `threadInfo.transport` is `shared` and a note plays.

**Done when:** the smoke test passes in Chromium and WebKit (workflow "Optional browser smoke"), and the iPad shows `transport: shared` in the bundle at app.project6581.com.

## Step 4. Check on the iPad, and docs (in step 2's pull request)

- [ ] Threaded render on, drums and Game Arp, 5 minutes on FX, dragging EQ dots for the last one: `missedBlocks.share` under 0.001 after the first 10 s, and no pops. The bundle's own `share` includes the start-up misses (about 200 blocks in Chrome here), so over 5 minutes compare two bundles, or read `recent`.
- [ ] Send to support, exports and WAV recording work.
- [ ] At the GitHub Pages address: `transport: messages`, and sound plays as before.
- `docs/live-output-diagnostics.md`: the Safari note and `transport`. `ROADMAP.md`: tick the entry.

## Step 5. The iPad app: can its page be isolated? (added 2026-12-26; a test first, then one pull request)

The iPad app uses WebKit, so with threaded render on it very likely pops as Safari did. It was not measured. Steps 1 and 2 are the same code for it; only the headers are missing.

**5a. Measure, with no code change.** The probe page is already in the app's files (`scripts/stage-app.mjs` copies `lab/`).

1. On the Mac: `cd apps/ipad && npm run sync`, open `ios/App/App.xcworkspace` in Xcode, run on the iPad.
2. In Safari on the Mac: Develop → the iPad → the app's page. In the console: `location.href='./lab/shared-memory-probe/index.html'`.
3. Tap Run. Write the rows into this file.

| Result in the app | Then |
| --- | --- |
| Messages under 20 ms | The app does not have the problem. Stop |
| Messages near 100 ms, `crossOriginIsolated` false (expected) | Go to 5b |

**5b. Try the headers inside the app.** Not verified: whether WKWebView treats a `capacitor://` page as isolated when the two headers are on its answers. This step finds out.

- Where: Capacitor 8.7.1 answers the app's file requests in its `WebViewAssetHandler` (a `WKURLSchemeHandler`). Read `node_modules/@capacitor/ios/Capacitor/Capacitor/WebViewAssetHandler.swift` first and note here how it builds its response headers. Edward prefers not to patch vendor libraries, so look for a supported way first: a config key in `capacitor.config.json` (`server` section), or a subclass set from `apps/ipad/ios/App/App/MainViewController.swift` (`CAPBridgeViewController` lets a subclass supply the web view configuration). Only if neither exists, write the option up and ask before patching.
- Headers to add on every answer: `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, `Cross-Origin-Resource-Policy: same-origin`.
- Run the probe again as in 5a.

| Result | Then |
| --- | --- |
| `crossOriginIsolated` true and shared memory under 10 ms | Keep the change; the app uses the shared route from step 2. Add the iPad app rows to step 4's checks |
| Still false | Revert. The app keeps messages; in the app, threaded render stays off by default (`readThreadedRender` with `Capacitor.isNativePlatform()`), with one line of help. Wait for iPadOS |

**Not chosen:** loading the app's pages from https://app.project6581.com. It gives the headers for certain, but the app would need a connection to start and its saved sounds would change address.

**Done when:** this file holds the probe's rows from inside the app, before and after, and one of the two outcomes above is in `main`.

## Risks

| Risk | First check | Way out |
| --- | --- | --- |
| Safari gets its own fix first | Step 0's "messages" row, on each Safari update | Stop; keep step 0's result in this file |
| Shared memory is still a copy in the AudioWorklet | Step 0 | Cloudflare hosting would not help; wait for Safari |
| The headers break something at the new address | Step 0, and the checks in `docs/cloudflare-app-hosting.md` | Remove `workers/app/_headers` and deploy; the app runs as on GitHub Pages |
| Waking six workers each block costs too much on 4 cores | `missedBlocks` with 3 and 6 workers | Make 3 workers the only choice on 4 cores |

## Size

Three pull requests for the web (app.project6581.com is live), and one more for step 5 if 5b works. Step 0 is small and decides the rest. Steps 1 and 2 are the main work; steps 3 and 4 ride with step 2.
