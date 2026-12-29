# Project specifics

This file holds what is particular to this project. `AGENTS.md` holds the practices that are the same in every project. Where the two differ, this file wins.

If any line in the next section still holds a bracketed placeholder, run the project intake in `AGENTS.md` before starting other work.

- **Purpose:** Play the sound of the Commodore 64 in the browser. Project6581 emulates the 6581 and 8580 SID chips and adds a keyboard, two sequencers, and effects. *Found: `README.md`.*
- **Users:** C64 music fans, chiptune makers and musicians who want to play, sequence and record SID sounds in the browser. *Confirmed by Edward, 29 Dec 2026.*
- **Stack and runtime targets:** Plain JavaScript ES modules in `src/` with `index.html`; no bundler and no build step for JavaScript or UI. reSIDfp is compiled to WASM under `native/` and is rebuilt only for native changes. Live at https://app.project6581.com/ on a Cloudflare Worker with static assets. GitHub Pages serves the page for the old address and the pull request previews. *Found: `package.json`, `.github/workflows/`, [cloudflare-app-hosting.md](../docs/cloudflare-app-hosting.md).*
- **Test environments:** GitHub Actions (`.github/workflows/test.yml`, `browser-smoke.yml`, and the audio and latency workflows). iPad Safari, including real audio verification. Raiden (Linux Mint, Chrome). *Found: `.github/workflows/`, [ipad-ui2-qa.md](../docs/ipad-ui2-qa.md). Raiden: stated by Edward.*
- **Commands:** test `npm test` (`node --test`); lint `npm run lint`; MIDI smoke checks `npm run test:launchkey-mock` and `npm run test:midi-clock`; version sync `node scripts/sync-package-version.mjs`; WASM build `npm run build:wasm`. *Found: `package.json`.*
- **Supported locales:** English only for now. *Assumed, 29 Dec 2026: the repository has no localization files. Edward to confirm.*
- **Branch and merge policy:** Feature branch and PR. Inspect CI and all Copilot reviews. Publish previews only when requested. Merge and production deployment need Edward's explicit authorization. PR titles follow [versioning-policy.md](versioning-policy.md). *Found: the rules below.*

## Project rules

- Preserve authentic reSIDfp playback and immediate note-on register flushing.
- Read [ROADMAP.md](../ROADMAP.md) and the relevant device checklist before changing behavior.
- Keep fixes focused; use behavioral regression tests for asynchronous lifecycle changes.
- **Don't test wording:** no assertions on exact labels, help text or status sentences (Edward, 2026-12-10). Test that controls exist (IDs, type, checked/disabled), states (`/^On/`, `/^Off/`) and values that carry meaning (port names, numbers), not prose.
- Do not rebuild native WASM for JavaScript or UI-only changes.
- Inspect CI and all Copilot reviews. Merge and production deployment require explicit authorization; publish previews only when requested.
- Put additional agent documentation in `agents/`. User-facing verification belongs in `docs/`.
- For multi-surface UI flags, use the slice pattern in [ui-reactive-state.md](ui-reactive-state.md) (`ui-control.js` + subscribe), not raw `.checked =` / `.value =` on slice-bound controls.
- Include a scannable completion checklist in PR descriptions. Distinguish automated checks from actual iPad audio verification.
- **Stable tool layout:** toggling visibility must not reflow sibling controls. See [ui-stable-layout.md](ui-stable-layout.md) and `setLayoutInert()` in `src/ui-layout.js`.
- **Slider UX:** horizontal vs vertical vs pop-up faders. See [ui-slider-patterns.md](ui-slider-patterns.md) (drum grid uses compact horizontal lane strips; vertical/pop-over where row height is insufficient).
- **Hard-to-tap controls:** first enlarge the touch area invisibly over the space around the control (its label, the full row height). For a value in a labelled row too short for a vertical fader, use the level bar (`mountFader` with `orientation:'bar'`, as the drum lane levels do). The rules are in the SID Studio v2 design system's README, under Touch targets.
- **UI redesign (v2):** built behind `?ui=2` by adopting existing controls into new layouts, without sound changes. See [ui2-architecture.md](ui2-architecture.md), the control list in [ui2-control-inventory.md](ui2-control-inventory.md), and the device checklist [ipad-ui2-qa.md](../docs/ipad-ui2-qa.md).
- **Versioning:** `package.json` must match `node scripts/resolve-version.mjs`. Run `node scripts/sync-package-version.mjs` when code changes bump semver; **feat/behavior → minor**, other changes → **patch**. See [versioning-policy.md](versioning-policy.md).
- **Lint:** `npm run lint` must pass (CI enforces it). `eslint.config.mjs` has bug-finding rules only, no style rules; do not add Prettier or reformat files while tests still match exact source text.

## Overrides

Record here any rule or file that differs from the template, with the reason.

- **`agents/engineering-judgment.md` is not copied into this repository.** Read it in the private template repository, `meadestreet/project-template`. Reason: this repository is public, and that guide has diagrams adapted from an early-access book.
