# SID Audio Lab on iPad Safari

The audition build accepts single-chip PAL PSID files. It renders the first 20 seconds of the chosen subtune and keeps the WAV available after stopping.

1. Download and unzip the **sid-lab-ipad-preview** artifact on a computer on the same trusted network as the iPad. Run `python3 -m http.server 8765` from the extracted directory. On the iPad, open `http://COMPUTER-LAN-IP:8765/lab/` in Safari.
2. Download `fixtures/original-music.sid` from that server. Open it in the Lab and tap **Play**. Confirm sound starts after capture and the elapsed timer advances. Tap **Voice 2** and check that the melody continues from approximately the same position and the controls stay in place.
3. Tap **Save WAV** and open the download from Files. Tap **Stop** during playback and during capture on a fresh file. Confirm playback or capture stops and **Play** becomes available again. Try another file or subtune to check the previous audio does not resume.

Record the iPadOS version, audio output device, which checks passed, and the exact status text for any failure. Repeat in portrait and landscape if the controls shift or become hard to tap.

## Instrument discovery

Open the original music fixture and tap **Find instruments**. Select a recurring sound, tap **Audition on keyboard** (the main keyboard is replaced by an audition keyboard that plays a recording of this sound, transposed per key; all SID chips and other sounds are muted; **Exit audition** returns). Tap **Hear in tune** to hear the original passage at the same note onset. **Save registers** exports the selected note as a timestamped JSON excerpt for replay.

Discovery groups complete gate intervals within each voice using their initial control, ADSR and, for pulse waveforms, pulse width. Pitch and duration can vary within a group. The audition reconstructs a representative note from a reset SID, including recorded voice and filter writes and up to a quarter second of release. Shared circuitry and other voices can make the original passage sound different.

To replay an exported excerpt from the repository, run `node scripts/sid-lab.mjs wav instrument.json --out instrument.wav` with `dist/residfp.wasm` available. The CLI uses the model, voice and clock saved in the excerpt.


## Project6581 preset handoff

Tap **Export preset** after selecting a recurring sound. In the Project6581 synth, open **Presets → Import…**, pick the downloaded JSON, and choose it under **My presets**. Play a note and edit its envelope to check that the imported sound is usable as a keyboard patch.

The preset uses the starting waveform, ADSR, pulse width, and selected SID model. Extreme values are limited to the synth's control ranges. The register excerpt retains the original note's recorded filter and modulation writes for replay.
