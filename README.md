# Project6581

Play the sound of the **Commodore 64** in your browser. Project6581 emulates both models of its SID sound chip, the **6581** and **8580**, and puts a keyboard, two sequencers, and effects under your fingertips.

**[▶ Play Project6581](https://app.project6581.com/)** · [Website](https://project6581.com/) · [Quick start](#quick-start) · [Workspace](#workspace) · [Docs](docs/README.md)

[![Project6581 Synth page with three SID channels, waveform displays, and the on-screen keyboard](docs/images/synth-page.webp)](https://app.project6581.com/)

## Quick start

1. [Open the synth](https://app.project6581.com/) and tap a key to start audio. On iPad, use landscape for the full workspace.
2. **Tap the preset name** in the top bar and pick a factory sound, from bass and leads to drum hits and sound effects.
3. **Hold a key** to play. If you hear a repeating phrase, turn off **Game** and **Root** above the keyboard to play individual notes.

## Workspace

| Page | What you can do |
| --- | --- |
| **Synth** | Shape three keyboard SID chips with waveforms, envelopes, filters, and LFOs. Share up to nine oscillators across the chips or layer the chips for each note. |
| **Seq** | Build a 4-, 8-, or 16-step Game Arp phrase with pitch, gate, and note length. Use Root Arp to cycle through the notes you play. |
| **Drums** | Program a 16-step pattern for kick, snare, closed hat, and open hat. Shape the sounds on three dedicated SID chips. |
| **FX** | Give the synth and the drums each their own chain of distortion, phaser or flanger, delay, EQ, compressor, and limiter, in the order you choose, with a master compressor and limiter after both. |

## Common tasks

| To… | Do this |
| --- | --- |
| **Play a chord with one finger** | Turn **Game** and **Root** off, set voice assignment to **Poly** and unison to **1**, then turn on **Chord** above the keyboard. Use the arrow beside **Chord** to change the shape or inversion. |
| **Keep a phrase running** | With **Game** or **Root** on, tap **Latch**, then play and release a key. Use **Panic** in the top bar to silence stuck notes or stop the arpeggiators. |
| **Save or back up a sound** | Open the preset library and choose **Save as…**. User presets live in the current browser. Use **Export bank** to back them up or move them to another device. |
| **Record your performance** | Choose **WAV** or, where available, **M4A** under **Prefs → Recording**. Tap **Rec**, play, then tap the recording button again to stop and save. |
| **Find a control’s purpose** | Tap its section’s **?** for in-app help. |

**No sound?** Open **Prefs → Engine** to check the status. Once the engine is ready, close Prefs and tap a key again. If the app reports that SID initialization failed, reload the page and try again.

## Development

- **Audio engine** uses [libresidfp](https://github.com/libsidplayfp/libresidfp) compiled to WebAssembly and rendered in an AudioWorklet. See the [engine and routing notes](docs/live-sid-engine.md).
- **Tests** run with `npm test`. Run `npm run lint` for lint checks.
- **WASM build** uses Emscripten. See the [build script](scripts/build-residfp.sh) and [GitHub Actions](https://github.com/meadestreet/Project6581/actions) for toolchain and CI details.
- **More about the project** in the [documentation index](docs/README.md), [roadmap](ROADMAP.md), and [software notices](docs/software-notices.md).

## License

Project6581's own source code is licensed under the GNU General Public License,
version 2 or, at your option, any later version (`GPL-2.0-or-later`). See [LICENSE](LICENSE).

Third-party components retain their respective licenses. See the
[third-party license texts](src/licenses/).
