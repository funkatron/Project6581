# SID Audio Lab on iPad Safari

The audition build accepts single-chip PAL PSID files. It renders the first 20 seconds of the chosen subtune and keeps the WAV available after stopping.

1. Download and unzip the **sid-lab-ipad-preview** artifact on a computer on the same trusted network as the iPad. Run `python3 -m http.server 8765` from the extracted directory. On the iPad, open `http://COMPUTER-LAN-IP:8765/lab/` in Safari.
2. Download `fixtures/original-music.sid` from that server. Open it in the Lab and tap **Play**. Confirm sound starts after capture and the elapsed timer advances. Tap **Voice 2** and check that the melody continues from approximately the same position and the controls stay in place.
3. Tap **Save WAV** and open the download from Files. Tap **Stop** during playback and during capture on a fresh file. Confirm playback or capture stops and **Play** becomes available again. Try another file or subtune to check the previous audio does not resume.

Record the iPadOS version, audio output device, which checks passed, and the exact status text for any failure. Repeat in portrait and landscape if the controls shift or become hard to tap.
