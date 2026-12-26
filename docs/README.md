# Project6581 documentation

Start with the [playable synth](https://funkatron.github.io/Project6581/) or the [three-step quick start](../README.md#quick-start).

## Product and releases

| Doc | Purpose |
| --- | --- |
| [versioning.md](versioning.md) | App version, browser build identifier, and preset compatibility |
| [app-builds.md](app-builds.md) | Desktop app: staging, running, installers, the `apps` workflow, hands-on checks |
| [release-checklist-apps.md](release-checklist-apps.md) | Steps to release the desktop app |
| [../ROADMAP.md](../ROADMAP.md) | Priorities, milestones, completion checklists |

## Audio engine and behavior

| Doc | Purpose |
| --- | --- |
| [live-sid-engine.md](live-sid-engine.md) | WASM + AudioWorklet, routing, layer mode, LFO split |
| [daw-routing.md](daw-routing.md) | Recording into a DAW, playing from its MIDI tracks, following its clock (Linux, macOS, Windows) |
| [pitch-envelope.md](pitch-envelope.md) | Per-note pitch sweeps (worklet path, presets) |
| [cloudflare-app-hosting.md](cloudflare-app-hosting.md) | The studio at app.project6581.com: setup, deploy, what does not carry over |
| [latency-investigation.md](latency-investigation.md) | Input-to-buffer diagnostics (not speaker latency) |
| [audio-clock-lfo-investigation.md](audio-clock-lfo-investigation.md) | Future LFO scheduling research |
| [sid-startup-investigation.md](sid-startup-investigation.md) | Startup lifecycle evidence and limits |

## UI, presets, and verification

| Doc | Purpose |
| --- | --- |
| [ipad-safari-qa.md](ipad-safari-qa.md) | Manual device checklist (required for audio claims) |
| [drum-sequencer-ipad-qa.md](drum-sequencer-ipad-qa.md) | Drum sequencer device checks |
| [desktop-chromium-qa.md](desktop-chromium-qa.md) | Desktop Chrome/Edge baseline before MIDI and cross-browser latency claims |
| [ipad-safari-automation-map.md](ipad-safari-automation-map.md) | Automated coverage and checks that require an iPad |
| [c64-factory-bank.md](c64-factory-bank.md) | Factory sound bank notes and audition status |
| [triple-sid-ui-mockup.md](triple-sid-ui-mockup.md) | Triple-SID design reference (implementation status) |
| [interface-refinement-plan.md](interface-refinement-plan.md) | Control-width and LFO-tab layout plan |
| [voice-allocation-layout.md](voice-allocation-layout.md) | Voice Assign / Unison UI spec |

## Additional guides

- [Landscape interface checklist](ipad-ui2-qa.md)
- [Sound effects bank](sfx-factory-bank.md)
- [Software notices](software-notices.md)

## Agent notes

Implementation handoffs live under [`../agents/`](../agents/). They are not user-facing release docs.
