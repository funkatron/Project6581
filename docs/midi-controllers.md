# MIDI controllers

Prefs → **MIDI controller**. Desktop Chrome or Edge only (iPad Safari has no Web MIDI).

## Saved settings

Saved on this device (`localStorage` key `project6581.midi`), never in patches:

- **Enable MIDI input**: after a reload, MIDI turns back on by itself only if the browser already allows MIDI for the site, so the page never shows a permission prompt without a click.
- **Input port** (remembered by id and name), **Channel** filter, and per-controller settings: **Drum pads channel** and **Pitch bend range**.

## Controller profiles

`src/midi-controller-profiles.js` matches the input port's name to a profile. Unknown controllers use the generic profile. A profile can say which of a controller's ports carries playing data, and sets defaults such as pitch-bend range (±12 semitones unless changed). Per-profile settings are saved separately, so each controller keeps its own.

To add a controller: add an entry with `id`, `name`, `matches(portName)` and, if it has more than one port, `isPerformancePort(portName)`; then add tests in `test/midi-controller-profiles.test.js`.

## What is mapped today

| Control | Effect |
| --- | --- |
| Keys (note on/off) | Play like the on-screen keyboard (arps, latch and Stop All apply) |
| Sustain (CC64) | Holds notes |
| Notes on the drum pads channel (default 10, per controller; Off sends them to the keyboard) | Play drum lanes like the on-screen pads, using the controller profile's pad map if it has one (Launchkey: four pads, below), else General MIDI notes: 35–36 kick; 37–40 snare; 42, 44 closed hat; 46 open hat. Other drum notes (toms, cymbals) are ignored. Never play the keyboard, whatever the channel filter. |
| Pitch wheel | Bends the melodic SIDs the **Keyboard** route plays (SID 1 by default; all three for All or Layer). Drum SIDs never bend. Range per controller, default ±12. |
| Mod wheel (CC1) | Adds vibrato to the same SIDs: 0–100 cents on top of each patch's Vibrato depth, at its Vibrato rate. Live only, never saved in the patch. Once the wheel has moved, notes already held follow it too. Returns to zero when the port changes or MIDI turns off. Generic controllers: CC1 on channels the Channel filter allows. |
| Launchkey knobs 1–8 | Move the **focused SID**'s Cutoff, Resonance, Pulse width, Attack, Decay, Sustain, Release and Volume faders, exactly as dragging them does (the patch shows as unsaved). See *Knobs* below. |
| Launchkey Track ◀ ▶ | Choose the focused SID: SID 1 → 2 → 3 → All (stops at either end). The focused SID's groups on the Synth page have an outline in its colour; Prefs names it. |
| Launchkey Play / Stop | Play starts the SEQ pattern (as ▶ Preview, which selects the Custom style) and the drum sequencer; whatever already runs keeps running. Stop stops both; a Game Arp played from the keys stays on. |
| Launchkey Record | REC, as the top-bar button (does nothing until the SID engine has started) |
| Launchkey Loop | Arp Latch on/off, as the LATCH pill |
| Launchkey pads ▲ ▼ | Previous / next patch, as the top-bar ▲ ▼ (asks first if the patch has unsaved changes, including knob moves) |
| Launchkey pads ▶ | Next page: SYNTH → SEQ → DRUMS → FX → SYNTH |
| Other CCs, aftertouch, velocity on drum pads | Ignored (MIDI Learn is planned) |

## Knobs

- **Pickup (soft takeover):** a knob does nothing until it reaches the fader's position (within 1.5 steps) or turns past it. After a patch change, a drag, or a change of focused SID, each fader waits to be picked up again, so the sound never jumps.
- **Smoothing:** a knob sends 128 steps; the fader glides to each new position over a few frames, so a cutoff sweep has no stairs.
- Positions follow each fader's own travel: Cutoff is logarithmic (the knob's middle is about 700 Hz), the rest are linear.
- With **All** focused, each SID's fader is picked up separately as the knob passes it, then all three move together.
- Mappings live in the controller profile (`controls` in `src/midi-controller-profiles.js`); a fixed channel there works whatever the Channel filter, as the drum pads do.

## Novation Launchkey 37 MK3 (measured 2026-12-09, Raiden, Chrome on Linux)

Ports: `Launchkey MK3 37 LKMK3 MIDI In` (playing data, chosen by default) and `… DAW In` (DAW control; nothing arrives there in normal use).

| Control | Message |
| --- | --- |
| Keys | Notes, channel 1 |
| Pads (Drum mode) | Notes 36–51, channel 10, plus polyphonic aftertouch. The profile maps four pads: note 40 kick, 41 snare, 42 closed hat, 43 open hat; the other twelve are silent. |
| Pitch wheel / mod wheel | Pitch bend / CC1, channel 1 |
| Knobs 1–8 | CC21–28, channel 1 (in pickup mode a knob sends nothing until it reaches its stored value) |
| Play, Stop, Record, Loop | CC115, 116, 117, 118, channel 16 |
| Track ◀ ▶ | CC102, 103, channel 16 |
| Pads ▲ ▼, pads ▶ | CC106, 107, CC104, channel 16 |

## Device check

1. Prefs → MIDI controller → Enable. The port shows the Launchkey **MIDI** port and the status names the Launchkey profile.
2. Play keys; move the pitch wheel while holding a note: the pitch bends up to an octave each way and returns at centre.
3. Change Keyboard route to Layer: the bend moves all three melodic SIDs.
4. Switch the pads to Drum mode and tap them: the four mapped pads play kick, snare, closed and open hat; the rest are silent; no keyboard notes sound.
5. Reload: MIDI is back on, same port and channel, without a prompt.
6. Synth page: SID 1's groups have a red outline and Prefs says "Knobs 1–8 move SID 1". Press Track ▶ three times: the outline moves to SID 2, SID 3, then all three; Track ◀ steps back.
7. Focus SID 1. Turn knob 1 (Cutoff) slowly towards the fader's position: nothing changes until the knob reaches it, then the fader and the sound follow the knob smoothly, with no stepping on a held note.
8. Load another patch, then turn a knob: the fader waits for the knob to reach its new position.
9. Hold a note and push the mod wheel: vibrato grows to about a semitone at the top; at zero it stops. With Keyboard route Layer, all three SIDs wobble.
10. Buttons act on press only (holding or releasing does nothing more). Play: the SEQ pattern and drums start together; Play again changes nothing; Stop: both stop.
11. Loop: the LATCH pill toggles. Pads ▶: the page steps SYNTH → SEQ → DRUMS → FX → SYNTH.
12. Pads ▼ / ▲: next / previous patch (confirm first if unsaved). Record: REC starts; Record again stops and offers the download.
