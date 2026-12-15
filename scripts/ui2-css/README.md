# v2 CSS clean-up tools (U11b)

Find and remove classic-layout CSS that no longer affects anything, and prove it with screenshots.
All need the repo served on :8765 (or `UI2_URL=...`) and Playwright (`npx playwright install chromium`).

1. `node scripts/ui2-css/shots.mjs /tmp/before` — one screenshot per app state (`states.mjs`: 4 pages, each drum SID's P.Env, Pulse and LFO panels and the open hat, the Studio menu, Prefs, help, presets, pads, hidden keyboard, a picker, the KEY and BPM popovers, portrait).
2. `node scripts/ui2-css/deadcss.mjs /tmp/rules.json` — classifies every rule in `src/v1-base.css` (the classic rules UI v2 still relies on; cleanup C5 trimmed `studio-core.css` and `seq-ui.css` into it) and writes `/tmp/rules-remove.json`: rules that only match retired elements, or match nothing and name a class/id gone from the code. Rules for states the walk does not reach (held keys, focus, recording) stay.
3. `node scripts/ui2-css/prune.mjs /tmp/rules-remove.json` — deletes those rules.
4. `node scripts/ui2-css/shots.mjs /tmp/after` then `node scripts/ui2-css/diff.mjs /tmp/before /tmp/after` — must report identical. Known run-to-run noise: the diagnostics timing text in `prefs-details`, and the top bar engine status if the first screenshot races the engine start; re-run before suspecting a CSS change.
5. `npm test`: drop assertions on removed rules, keep each test's intent.

When the UI gains a new state (a new modal, drawer or mode), add it to `states.mjs` first.

`node scripts/ui2-css/needed.mjs /tmp/needed.json` lists the declarations of that sheet that still change a computed style, across the same states plus the dialogs, the diagnostics panel, MIDI map mode and the status-bar states, at nine window sizes (`MAIN_ONLY=1` for one size). Two limits to know before trimming with it: `min-width`/`min-height` can read as unchanged when the parent's layout changes too, and it only sees states it walks, so keep rules for things that appear briefly (recording, export links, the custom pitch editor).
