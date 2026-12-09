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
| Other CCs, aftertouch, velocity on drum pads | Ignored (mapping is planned) |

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
