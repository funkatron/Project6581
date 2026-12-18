# Using Project6581 with a DAW

How to record Project6581 in a DAW, play it from the DAW's MIDI tracks, and keep its drums and arps in time with the DAW's clock. Desktop Chrome or Edge (Web MIDI and output selection; iPad Safari has neither).

| Section | Status |
| --- | --- |
| Linux (PipeWire) | Written from the plan; **not yet checked on hardware** |
| macOS | **Untested** (no hardware yet) |
| Windows 11 | **Untested** (no hardware yet) |

Each connection is independent. Set up only what you need:

| You want | Connection | Project6581 setting |
| --- | --- | --- |
| Record its sound in the DAW | A virtual **audio** device: Project6581 plays into it, the DAW records from it | Prefs → Audio engine → **Output device** |
| Play it from a DAW track | A virtual **MIDI** port: the DAW sends notes to it | Prefs → MIDI controller → **MIDI input port** |
| Drums and arps in time with the DAW | The DAW sends **MIDI clock** on a MIDI port | Prefs → MIDI controller → Tempo → **Tempo source: MIDI clock**, **Clock port** |

All settings are saved on this computer, not in patches.

## In Project6581

1. **Output device:** Prefs → Audio engine → **Output device**. If the virtual device isn't listed, press **Show all outputs** and allow the microphone prompt once (Chrome lists only the system default until then; the microphone is never used).
2. **MIDI:** Prefs → MIDI controller → **Enable MIDI input**, then choose the port the DAW sends on as **MIDI input port**. A hardware controller and a DAW can't both be the input port; to play from both, send the controller through the DAW.
3. **Clock:** Tempo → **Tempo source** → *MIDI clock*. **Clock port** → *Auto* follows the first input that sends clock, and the status line names it. Choose a port by hand if a second device also sends clock. The clock port can differ from the MIDI input port.
4. In the DAW, turn on **MIDI clock out** (often called Sync or Clock) for that port, and send **Start/Stop** as well if you want the DAW's Play to start the drums.

What follows the clock: drums and arps with **Sync** on, tempo-synced LFOs and the delay. The header's BPM shows the clock's tempo and can't be moved while following.

| Setting | Use |
| --- | --- |
| **Clock offset** (−50…50 ms) | Moves every step earlier (−) or later (+). Use it when Project6581 is steadily ahead of or behind the DAW's click in the recording |
| **Follow start and stop** | Off: only the tempo is followed; start and stop the drums yourself |
| **Buffer size** | Smaller is quicker to respond; larger avoids crackles. Its latency is the same for every note, so the DAW's recording offset or Clock offset can cancel it |
| **Sample rate** | Match the DAW's project rate to avoid a conversion |

Drum hits start on their step (within one render block, about 3 ms), so the drums need no fixed Clock offset.

## Linux (PipeWire)

**Audio into the DAW**

1. Make a virtual output: `pactl load-module module-null-sink sink_name=p6581_to_daw sink_properties=device.description=Project6581-to-DAW`
2. In Project6581: Output device → **Project6581-to-DAW**.
3. In the DAW: record from **Monitor of Project6581-to-DAW**. If the DAW uses JACK (PipeWire's JACK), connect the monitor's ports to the DAW's input in `qpwgraph` or Helvum.
4. To hear it while recording, turn on input monitoring on the DAW track.

The sink lasts until logout. To remove it: `pactl unload-module module-null-sink`

**MIDI and clock from the DAW**

1. Check that the ALSA loop port exists: `aconnect -l | grep -i through`. If nothing is listed: `sudo modprobe snd-seq-dummy`
2. In the DAW: send the track's MIDI, and MIDI clock, to **Midi Through Port-0**.
3. In Project6581: MIDI input port → **Midi Through Port-0**; Clock port → *Auto*.

If the DAW shows only JACK MIDI ports, connect its MIDI output to **Midi Through** in `qpwgraph`.

## macOS (untested)

**Audio:** install [BlackHole](https://github.com/ExistentialAudio/BlackHole) (2ch). Project6581: Output device → **BlackHole 2ch**. DAW: record from BlackHole 2ch. To hear it too, monitor the track in the DAW, or make a Multi-Output Device in Audio MIDI Setup.

**MIDI and clock:** Audio MIDI Setup → Window → Show MIDI Studio → **IAC Driver** → tick *Device is online*. DAW: send notes and clock to **IAC Driver Bus 1**. Project6581: MIDI input port → **IAC Driver Bus 1**.

## Windows 11 (untested)

**Audio:** install a virtual audio cable (for example [VB-CABLE](https://vb-audio.com/Cable/)). Project6581: Output device → **CABLE Input**. DAW: record from **CABLE Output**. With an ASIO-only DAW, add the cable as an input in the driver's panel or use a WASAPI device.

**MIDI and clock:** with Windows MIDI Services (Windows 11, 2026), make a **loopback** port pair in the MIDI settings app; the DAW sends to one end and Project6581 listens on the other. On older systems, use [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html).

On older Windows MIDI drivers only one app can open a port at a time. Project6581 opens other inputs for clock only while Tempo source is *MIDI clock*.

## Check it works

1. DAW: a kick on every beat and a MIDI clip of a few notes, at 120 BPM.
2. Project6581: a kick on steps 1, 5, 9 and 13, Sync on. Tempo source → MIDI clock: the status line reads *following* with 120.
3. Press Play in the DAW: the drums start on beat 1, the notes play, and the DAW's meter for the recording track moves.
4. Record 8 bars. In the recording, compare the two kicks: a steady gap is fixed with **Clock offset**; a gap that grows means the clock isn't being followed (check Clock port).

If something is off, open **Audio timing** (Prefs → About in UI v2; the page footer in v1): the **Tempo source** line has the BPM, jitter, lost count and port. Copy it into the report.

## Separate outputs for synth and drums

With an audio interface (or virtual device) that has 4 or more channels, Prefs → Audio engine → **Outputs** → **Synth 1–2, drums 3–4** sends the synth to channels 1–2 and the drums to channels 3–4, so the DAW can record them on two tracks.

- Choose the device in **Output device** first. The setting can be picked only when that device reports 4 or more channels.
- Each side runs through its own effect chain (the Synth and Drums lanes on the FX page). The master stage is not used, so the drums do not duck the synth.
- If the device is unplugged or has fewer channels, the stereo mix plays; the choice is kept and used again when the device returns.
- Recordings made in Project6581 stay stereo (both sides summed).
- Not checked on hardware yet. Some browsers report only 2 channels for a multichannel device; the status line under the setting shows the count the browser reports.
