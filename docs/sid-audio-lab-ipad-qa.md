# SID Audio Lab on iPad Safari

The audition build accepts single-chip PAL PSID files. It renders the first 20 seconds of the chosen subtune and keeps the WAV available after stopping.

1. Open [Project6581](https://app.project6581.com/) in Safari in landscape. In ☰ Studio → Preferences → Experimental, turn on **Lab (alpha)**: the **Lab** tab appears after **FX**. Tap it, then tap **Open demo** or choose a local SID file.
2. Tap **Play tune**. Confirm sound starts and the elapsed timer advances. Switch **Playback voice** to **Voice 2** and check that the melody continues from approximately the same position and the controls stay in place.
3. Open **Export…** and save a WAV. Try **Stop** during playback and during capture on a fresh file. Try another file or subtune and confirm the previous audio stays stopped.

Record the iPadOS version, audio output device, which checks passed, and the exact status text for any failure. Record any layout shifts or controls that become hard to tap.

## Instrument discovery

Open the original music fixture and tap **Find instruments**. Select a recurring sound, tap **Audition on keyboard** (the main keyboard is replaced by an audition keyboard that plays a recording of this sound, transposed per key; all SID chips and other sounds are muted; **Exit audition** returns). Tap **Hear in tune** to hear the original passage at the same note onset. **Save registers** exports the selected note as a timestamped JSON excerpt for replay.

Discovery groups complete gate intervals within each voice using their initial control, ADSR and, for pulse waveforms, pulse width. Pitch and duration can vary within a group. The audition reconstructs a representative note from a reset SID, including recorded voice and filter writes and up to a quarter second of release. Shared circuitry and other voices can make the original passage sound different.

To replay an exported excerpt from the repository, run `node scripts/sid-lab.mjs wav instrument.json --out instrument.wav` with `dist/residfp.wasm` available. The CLI uses the model, voice and clock saved in the excerpt.


## Project6581 preset handoff

Tap **Use on keyboard** after selecting a recurring sound. Confirm that Synth opens with an unsaved patch. Play a note and edit its envelope. To test a portable preset, use **Export… → Export preset** in Lab and import the JSON through the synth’s preset library.

The preset uses the starting waveform, ADSR, pulse width, and selected SID model. Extreme values are limited to the synth's control ranges. The register excerpt retains the original note's recorded filter and modulation writes for replay.
