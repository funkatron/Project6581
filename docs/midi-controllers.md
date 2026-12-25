# MIDI controllers

Prefs → **MIDI controller**. In a browser: desktop Chrome or Edge only (iPad Safari has no Web MIDI). The iPad app has MIDI of its own; see [App builds](app-builds.md).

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
| Launchkey pads ▲ ▼ | In the Session layout with DAW mode on: previous / next drum lane for the pad sequencer. Otherwise nothing: the Launchkey never changes the patch. |
| Launchkey pads ▶ | Next page: SYNTH → SEQ → DRUMS → FX → SYNTH |
| Other CCs | Whatever you map in **MIDI map mode** (below); otherwise ignored |
| Aftertouch, velocity on drum pads | Ignored |

## Launchkey DAW mode (pad lights)

Prefs → MIDI controller → Novation Launchkey MK3 → **Control the Launchkey’s pads and display (DAW mode)** (Launchkey profile only; saved per controller). It opens the Launchkey's second USB interface (DAW In/Out) and puts the keyboard in DAW mode:

- Sends `9F 0C 7F` (DAW mode), `BF 09 00` (pots in Custom Mode 0) and `BF 03 01` (pads in the Drum layout).
- In DAW mode the buttons report on DAW In; they are read there with the same mapping, and map mode learns them too.
- Measured on Raiden (2026-12-10): in DAW mode the knobs send CC 21–28 on **channel 16** and the Drum-layout pads send notes on channel 10, both on **DAW In**. The profile maps the channel-16 knobs and plays those pads as drums. Pads ▲ ▼ also send CC 104 / 105 on channel 16, which are ignored (they used to switch the editor tab too); pads ▶ sends CC 104 on channel 1.
- On Linux the output ports have the same names as the inputs, so the DAW output shows as `… DAW In`.
- Leaves DAW mode (`9F 0C 00`) when the switch is turned off, MIDI turns off, the port changes or the page closes. If the browser crashes, the Launchkey stays in DAW mode until it is unplugged.
- The pad mode the device reports (Shift + pads) shows in Prefs.

### Parameter readout on the Launchkey display

Prefs → MIDI controller → **Parameter readout on the Launchkey display** (needs DAW mode; Chrome asks for SysEx permission once, then the ports reconnect). When a knob moves a slider, the screen shows its name and the value the fader shows, e.g. `SID1 cutoff` / `2.1k`:

- Knobs 1–8 use the screen's per-knob parameter name/value (pot indices 38h–3Fh); sliders moved through map mode use the default display rows.
- One update per frame at most; unchanged text is not resent. Text is ASCII, 16 characters (`±` → `+-`, accents dropped, "SID 1 filter cutoff" → "SID1 cutoff").
- The screen is cleared when DAW mode ends. If SysEx is refused, the option turns itself off and DAW mode stays on.
- Which messages the Launchkey shows over its own knob display in Custom Mode is to be confirmed on hardware (check page, section 4).

### Pad step sequencer (Session pad layout)

With DAW mode on, choose **Session** on the Launchkey (Shift + pads). The 16 pads become the 16 steps of one drum lane:

- Top row = steps 1–8, bottom row = steps 9–16. Press a pad to toggle its step (as tapping the grid cell; the patch shows unsaved changes).
- Lit: step on, in the lane colour (Kick red, Snare yellow, Closed hat cyan, Open hat blue). Dim: step off. White: the playhead while the drums run. A muted lane is dark with its steps dim.
- **Pads ▲ ▼** change lane (Kick → Snare → Closed hat → Open hat). In the Drum layout they do nothing. The lane being edited is outlined on the DRUMS page; Prefs names it.
- The pads follow everything else too: on-screen edits, patch loads, mute and solo.

## Launchkey check page

`src/tools/launchkey-check.html` (on the site: `…/src/tools/launchkey-check.html`) is a standalone page for checking a Launchkey's MIDI on a new computer, without the synth. It lists every MIDI port, logs messages from all inputs (port, hex, decoded), sends the DAW-mode messages the app uses, sweeps the colour palette across the Session pads (8 pages of 16), tests the drum-pad light channel, and copies the log for a bug report. It leaves DAW mode when closed.

## Messages in the status footer

The bar under the keyboard shows MIDI events for 6 seconds:

| Event | Example |
|---|---|
| Controller connected / disconnected, MIDI off | MIDI: Launchkey MK3 37 LKMK3 MIDI In connected (Novation Launchkey MK3 profile) |
| Track ◀ ▶ | Knobs 1–8 → SID 2 |
| A knob not picked up yet (once per wait; again if the slider moved) | SID 2 filter resonance: turn the knob down to 44% to take over |
| Play / Stop / Loop | Playing: pattern and drums · Stopped · Latch on |
| DAW mode, pad layout, lane, problems | Launchkey pads: step sequencer (Kick; ▲ ▼ change lane) · Pads edit: Snare · No DAW port found… |
| Map mode | Mapped: Latch ← ch 10 note E2 · Unmapped: Latch |

Patch messages (loaded, saved, deleted, errors) show there too; routine refreshes such as the unsaved-changes marker do not.

## MIDI map mode

Map any knob, fader or button on the controller to an on-screen control, Ableton Live style.

1. Turn MIDI input on (Prefs), then press **MAP** in the top bar (shown only where the browser has Web MIDI). Every mappable control turns blue; a banner explains the next step.
2. Tap a control: it gets a white ring and does not change. Switch pages with the page tabs as usual.
3. Move or press a control on the controller: it is assigned, and the tag shows it (`1/74` = channel 1, CC 74; a profile name such as `K3` or `Loop` when it is one of the controller's known controls). Tap the next control and repeat.
4. **Clear** (or Delete) removes the selected control's mapping. **Done** or Esc leaves map mode; mappings work only outside it.

- **Tags:** solid blue = your mapping; white = the controller's built-in mapping (the Launchkey knobs on the focused SID, Record, Loop).
- **What can be mapped:** every visible slider (with pickup and smoothing, as the knobs), LED toggles (On, Sync, FX on…), SID on/off, mute and solo, the DRUM / ROOT / GAME / LATCH pills, Rec, Stop all, patch ▲ ▼, SEQ and drum Preview / Stop, Clear latch, FX, octave ▲ ▼ and Chord. Page tabs, Prefs and Help stay usable instead.
- One controller control drives one on-screen control; mapping it again moves it. Your mappings override the controller profile's (map Loop elsewhere and it stops toggling Latch).
- Buttons act once per press (value rising through 64), so a knob mapped to a button does not repeat.
- Saved per controller with the other MIDI settings. Prefs → MIDI controller shows how many there are and has **Clear all mappings**.
- **Notes can be mapped too:** a key, a drum pad or a button set to send notes (for example in a Novation Components custom mode). The tag shows channel and note (`10/E2`). A mapped note presses a button on note-on, and sets a slider to its velocity. Mapped notes no longer play the keyboard or drums; while map mode is on, notes do not play at all.
- Sustain (CC64) is never learned.
- If you change what a Launchkey control sends (Novation Components), map it here: map mode records the channel and CC that actually arrive.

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
| Pads ▲ ▼, pads ▶ | CC106, 107, CC104, channel 16 (DAW mode: ▶ is CC104 on channel 1) |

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
12. Pads ▼ / ▲ in Standalone: nothing happens (the patch stays). Record: REC starts; Record again stops and offers the download.
13. MAP: controls turn blue, the knobs on the focused SID show K1–K8, Rec and Loop show their buttons. Tap LFO 1 Depth (it must not move), turn an unmapped control (if none is free, assign one in Novation Components or reuse a knob): the tag appears. Tap Mute SID 2 and press Loop: Loop's tag moves to M.
14. Esc: LFO 1 Depth follows the control after pickup; Loop mutes SID 2 and no longer toggles Latch. Reload: the mappings are still there. Prefs → Clear all mappings restores Loop → Latch.
15. Prefs → MIDI controller → Control the Launchkey’s pads and display (DAW mode) on: status says "Pad lights on (… DAW In / DAW Out). Pads: drum." Drum pads still play; knobs 1–8, mod wheel, Track ◀ ▶, Play/Stop/Record/Loop and pads ▶ still work (▶ switches the editor tab SYNTH → SEQ → DRUMS → FX); ▲ ▼ change neither the patch nor the editor tab.
16. Shift + pads → Session: Prefs shows "Pads: session". Switch off: the Launchkey returns to its normal mode. Reload with it on: DAW mode comes back. Close the tab: the Launchkey leaves DAW mode.
17. Session: the pads show Kick in red/dim red; press pad 4: step 4 toggles on screen and on the pad. ▼: Snare in yellow, the Snare row is outlined on DRUMS. Play: a white light runs along the pads. Tap a cell on screen and mute the lane: the pads follow. Shift + pads → Drum: drums play again and ▲ ▼ do nothing.
