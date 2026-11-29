# Roadmap Step A — agent Chromium smoke (2026-11-16)

**Environment:** Cloud agent VM, static `python3 -m http.server` from repo root, `curl` + `node --test` (no physical USB audio).

## Automated

- [x] Full `node --test` suite on `main` after roadmap merge (#121).
- [x] `index.html` and module graph load without syntax errors (CI).

## Manual (owner)

- [x] Run [desktop-chromium-qa.md](../docs/desktop-chromium-qa.md) on **GitHub Pages** in Chrome or Edge. Closed by owner (2026-11-29).
- [x] Note whether intermittent output lag (meters on time, sound late) reproduces on desktop or stays iPad/Safari-specific. Closed with Step **A** (owner, 2026-11-29). Broader latency measurements stay on the roadmap.

Step **A** and Step **B** are **closed** (owner, 2026-11-29). Step **B** code shipped in [#122](https://github.com/funkatron/Project6581/pull/122).