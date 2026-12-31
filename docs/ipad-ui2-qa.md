# iPad QA — redesigned interface (UI v2)

Use this checklist for every UI v2 pull request, on a real iPad in Safari. It does not replace [ipad-safari-qa.md](./ipad-safari-qa.md) for audio and startup checks.

Since U11 the new interface is the only one: `?ui=` is ignored, so read "Open `?ui=2`" below as "open the app". The gallery is at `?gallery=1`.

Record results in the PR description under **iPad (manual)**. Keep them apart from the automated checks.

## Every page (landscape)

- [ ] Every control shown on the page's design board is present and works by touch.
- [ ] Faders: dragging moves relative to where you touch (no jump), fine adjust works, the value text is readable, and double-tap resets to the default.
- [ ] Buttons, switches and readouts: the tap area feels at least 44 px; pickers open, close by tapping outside, and return focus.
- [ ] Changing page or drawer while notes or a sequence play: no dropout, no stuck notes, no LFO restart, and the patch is unchanged (no `*` appears).
- [ ] Meters move and the screen stays smooth during dense drum and arp playback.
- [ ] Same sound as the current interface with the same patch (listen A/B).
- [ ] VoiceOver: page tabs are read as tabs, fader values are read, and dialogs keep focus inside.

## Portrait

- [ ] Rotating to portrait scales the whole layout to fit the width, with nothing cut off.
- [ ] The "Best in landscape" note appears and can be dismissed (on a full-size iPad).
- [ ] Rotating back restores full size without reloading, and playback continues.

## Component gallery (U1)

Open `?ui=2&gallery=1`. The gallery uses its own demo controls, not the studio's, and the log line under it shows the `input` and `change` events a real control would send.

- [ ] Faders: one-finger drag is relative (the cap does not jump to your finger); a second finger on the screen slows the drag to ¼; double-tap resets (A, D, Cutoff, Detune, Level, Step, Drive); the disabled **Soon** fader does not move.
- [ ] Cutoff (log): equal finger movement gives equal musical steps; the teal LFO band moves with the cap.
- [ ] Switches (Wave, Type): tapping selects one position; the selected one is dark.
- [ ] LEDs (On, Sync, Distortion On): tapping toggles; the Distortion body is hatched while its On is off.
- [ ] Pickers (Scale, Voices): the list opens under the field, a tap chooses and closes, a tap outside closes without choosing.
- [ ] Meters animate smoothly in the red → blue order, with no stutter while dragging a fader.
- [ ] VoiceOver: each fader reads its value with units (e.g. "200ms"); switches read as radio buttons; LEDs as toggle buttons with their state; pickers as pop-up buttons with the current value.
- [ ] Preferences → **New interface (preview)**: ticking it says "Reload to apply"; after reloading, the app looks the same as before (v2 pages arrive in later PRs).

## App shell (U2)

Open `?ui=2`. Pages are still the current panels inside the new frame.

- [ ] Top bar: ☰ Studio opens a menu with Preferences, Help (opens "Project6581"), MIDI map (only in browsers with Web MIDI, so not on iPad) and Full screen, and the version; choosing one closes the menu. Save (user preset saves; factory asks for a name), PATCH name with orange `*` after any edit (clears on save or load; the `*` shows even when a long name is cut short), ▲ ▼ load the previous/next preset; unsaved changes go to Drafts instead of a question. Load a patch with a long name: ▲ ▼ stay clear of the SYNTH tab in portrait and landscape.
- [ ] Preset library: the ? opens Presets help on top of it. Save as… opens the Save dialog over the library: the name field works with the on-screen keyboard, and the five part buttons (Synth effects, Drum kit, Drum pattern, Phrase, Tempo) light when tapped. **All** and **Sound only** set them at once. Synth sound cannot be turned off. The choice is remembered for the next Save as….
- [ ] Save dialog with the on-screen keyboard up: the part buttons and Save can still be reached (the dialog scrolls if it must).
- [ ] Save a preset with only **Synth effects** lit, change the sound and the drum pattern, then load it: only the effects change.
- [ ] Preset library rows show the marks FX, KIT, PAT, PHR, BPM: filled for what the preset holds, outlined for the rest, readable on both the plain rows and the selected dark row. Long names wrap without covering the marks.
- [ ] Save… on a draft: parts the draft does not hold are dimmed and cannot be lit.
- [ ] Drafts (Preset library): change the sound, load another preset → no question, and the change is in Drafts (newest first, with the time). Load the draft → the sound is back with `*`. Save… prefills the draft's name and adds it to My presets. Clear drafts asks first. Reload the page: the drafts are still there.
- [ ] Playback through loads: start Preview on DRUMS and a sequence on SEQ, then load presets (factory, with drums, one that switches the SID model). Listen: the drums and the phrase carry on with no gap, no doubled or skipped step, and no stuck note after Stop.
- [ ] Save a preset with the box off, change the drums, then load it: the drums stay as they are. With the box on, loading brings back its kit and pattern. Loading a factory sound never changes the drums.
- [ ] Page switch SYNTH · SEQ · DRUMS · FX is centred; LFOs appear at the bottom of SYNTH.
- [ ] KEY: key, scale and lock change and match the SEQ page's Key & scale controls. BPM: the fader drags relative, double-tap = 120, the readout follows.
- [ ] Rec and Panic work; recording status and the download link appear under the bar.
- [ ] ☰ → Full screen enters and exits. Exit using Safari’s gesture and confirm the menu item resets. Check Enable Audio, the keyboard and Prefs in landscape before and after entering full screen.
- [ ] Prefs shows Engine status, Recording format and About (build info, Audio timing); ☰ Studio → **Diagnostics** (the last row, oscilloscope icon) opens the diagnostics panel; Preferences and the ☰ Studio button light red when the engine needs a retry.
- [ ] Output without the safety limiter (removed for its 6 ms delay): play loud chords and full-velocity kicks with all effects off. No crackle or harsh clipping, and the loudness is as before. Keys should feel slightly more immediate.
- [ ] Threaded render suggestion: on a computer that can't keep up (or with six chips under load), after a few seconds of dropouts a black notice at the bottom offers threaded render. Turn on restarts the engine threaded; Not now hides it until reload.
- [ ] Diagnostics in landscape: Log, Output test and Effects cost sit side by side with the log below; nothing scrolls. Measure 5 s and Measure effects switch the log to their own view.
- [ ] Diagnostics → Effects cost: Measure effects fills the table within about 10 seconds (latency and load per effect). Note the numbers from the iPad; they feed the insert-effects plan.
- [ ] Drawer: Drum/Root/Game/Latch toggle as before; FX turns every effect off and back on to the same ones; Play picks the keyboard target; octave − +; Slim shortens the keys; Hide keyboard collapses the drawer.
- [ ] While a sequence and held notes play: switch pages, open KEY/BPM, toggle Slim and hide/show the keyboard. No dropout, no stuck notes, no LFO restart, no `*`.
- [ ] Master meter moves with the sound.
- [ ] Output guard light, at the right end of that meter: off with a factory patch and kit. Turn the Master compressor's Makeup up on FX until the mix is very loud: it lights, on every page, and goes out about a second after the sound is lower.

## SYNTH: Voices, Oscillators, Envelopes (U3a)

Open `?ui=2`, SYNTH. The top row is new; the pitch envelope and LFOs are still the current controls below the new rows (U3c–U3d).

- [ ] Voices: Assign Mono/Leg/Duo/Poly, Detune (dimmed at Unison 1), Voices and Unison pickers (Unison values above Voices are greyed out). Active voices lights one dot per oscillator in use (allocation, not live notes).
- [ ] Oscillators, per SID: the header light turns that SID off and on (you hear it stop and start); Wave buttons change the sound; PW, PWM and Rate are dimmed unless Pulse is chosen; Model picks 6581/8580.
- [ ] Envelope generators: A, D, S, R per SID change the sound and the shape under them follows. The Envelope module ends level with Oscillators.
- [ ] Double-tap resets a fader (PW 50%, PWM 0%, Rate 1 Hz, A 2ms, D 0.12s, S 80%, R 0.12s, Detune 12¢).
- [ ] Load several presets with ▲ ▼: every control in the row shows the new preset's values, and editing still marks `*`.
- [ ] Play a factory patch while dragging each fader type: no zipper noise or lag compared with `?ui=1`.
- [ ] VoiceOver: faders read "SID 1 attack, 5ms" style values; Wave reads the wave names; the header light reads "SID 1 engine, toggle button, selected".

## SYNTH: Filter and Mix (U3b)

Open `?ui=2`, SYNTH, second row.

- [ ] Filter, per SID: Type LP/BP/HP, Cut and Res change the sound; the RESPONSE picture follows all three. Cut moves in even steps across the octaves (log fader).
- [ ] Mix, per SID: Pan moves the SID left/right; Vol sets its level. The SCOPE shows the selected wave and grows with the sound; the meter under it splits left/right with the pan.
- [ ] M mutes that SID (scope/meter go flat); S solos it (the other synth SIDs go silent, drums keep playing); mute wins over solo; preset loads keep M/S, reload clears it (needs E8, #245).
- [ ] Double-tap resets Cut 7k, Res 10%, Pan C, Vol 55%.
- [ ] ▲ ▼ preset loads update every Filter and Mix control; editing marks `*`.
- [ ] Meters and scopes move smoothly during dense playback; no dropout compared with `?ui=1`.
- [ ] VoiceOver: "SID 1 filter cutoff, 820 Hz"; Type reads Low-pass/Band-pass/High-pass; M/S read "Mute SID 1, toggle button" and their state.

## SYNTH: LFOs and target picker (U3c)

Open `?ui=2`, SYNTH, LFOs (right of Mix). The old LFO panel is gone from the page.

- [ ] Per LFO: Wave, Rate, Depth, On and Sync change the modulation you hear. With Sync on, Rate steps through divisions (4/1 … 1/32).
- [ ] The readout ("Cut · All") opens the picker beside it: Engines All/SID 1–3 and the target rows. Choosing an engine keeps it open; choosing a target closes it. Close, Esc and a tap outside also close it.
- [ ] Pulse width / PWM rows appear only when a chosen SID is on Pulse.
- [ ] The LFO header and the readout underline take the chosen SID's colour (All = blue).
- [ ] Every fader an LFO reaches shows a band of its range in that colour; the band follows Depth, On, the target and the base value.
- [ ] ▲ ▼ preset loads update all three LFOs; editing marks `*`.
- [ ] VoiceOver: the picker is announced as a dialog; buttons read as toggle buttons with their state.
- [ ] After the pop-ups moved onto shared code (EQ plan E5b): the LFO picker, wave steps (SYNTH and DRUMS), drum LFO and Drums trim open where they did before, each with its arrow. Each closes on ×, Esc (hardware keyboard) and an outside tap, and focus returns to the control that opened it. On DRUMS, an outside tap only closes the pop-up; on SYNTH, an outside tap on the LFO picker also acts on what was tapped.
- [ ] In the drum LFO pop-up with Sync on, choosing from the Rate or Target list leaves the pop-up open.

## SYNTH: pitch envelope sheet and monitor (U3d)

- [ ] P.Env (Oscillators, next to Model) shows each SID's shape and opens the pitch envelope sheet on that SID.
- [ ] Sheet: SID 1–3 tabs; Shape Off / Kick drop / Tom fall / Laser rise / Custom changes the sound; Curve and End work for Custom (dimmed otherwise).
- [ ] Custom graph: tap to add, drag a point, Time/Pitch boxes and Remove; the sound follows.
- [ ] Close, Esc and a tap on the dark area close the sheet; focus returns to P.Env. Edits mark `*`.
- [ ] ▲ ▼ preset load with the sheet open: it shows the new preset's envelope.
- [ ] Octave − + while sound is playing: a held key, latched notes, the arps, a sequence and the drums all play on with no gap. A key held through the change ends its own note when let go, and plays the new octave when pressed again.
- [ ] Change KEY (key, scale, lock) while sound is playing: latched arps, a sequence and the drums play on, and the arps are in the new scale from their next step. A held key keeps its pitch until it is let go.
- [ ] Scale lock on, two neighbouring keys that play the same pitch (C and C♯ in C major): let them go in either order. No note stays.
- [ ] Hide keyboard: the drawer shows the monitor (scope + level meter per SID) at full drawer height; octave and Slim are hidden. Show keyboard brings the keys back. No dropout when switching.
## SEQ (U4)

Open `?ui=2`, SEQ.

- [ ] Root Arp: On, Order, Rate, Game trigger, Plays on change what you hear.
- [ ] Game Arp: Preview / Stop, On, Sync, Pattern, Steps, Rate, Plays on.
- [ ] Steps: Note and Len faders and the gate button per step; editing a step sets Pattern to Custom; all 16 steps always show; those beyond Steps are dimmed and can't be touched.
- [ ] During playback the playing step is highlighted; edits take effect on the next pass.
- [ ] Reset steps (asks first) and Clear latch work. Edits mark `*`.
- [ ] Sequences… opens the Sequence library. Save as… adds the steps, step count and Rate to My sequences; tapping a sequence loads it while the Game Arp keeps playing. Factory sequences load but Save, Rename and Delete stay off for them. Reload the page: your sequences are still there.
- [ ] Sequence library files: Export downloads a `.6581seq.json` file (or shows Download JSON); Export all saves every sequence; Import… brings them back.
- [ ] Sequence drafts: change a step by hand, then load another sequence → the changed steps are in Drafts. Load the draft to bring them back, or Save… it as a sequence. An untouched factory sequence leaves no draft.
- [ ] No timing difference compared with `?ui=1` while dragging step faders.

## DRUMS (U5, columns since U12)

Open DRUMS.

- [ ] Pattern: tap cells for hits and rests; Preview / Stop, Sync, Rate; with Sync off the BPM slider sets the drum tempo. Grooves… opens the Groove library.
- [ ] Factory 6581 kick (2026-12-30): play a loud PWM lead over the Default Beat. The kick is easy to pick out, on headphones and on the iPad speakers, and the kit is as loud as the other kits.
- [ ] Kit (right of Rate): the pop-up lists 12 factory kits (Factory 6581, Clean 8580, Electro, Percussion, Arcade Blaster, Boss Fight, Space March, Lo-Fi Noise, Factory Floor, Power Station, Scrapyard, Glitch Bot); the list scrolls. Each choice changes the drum sounds while Preview keeps playing in time, with no click on the switch.
- [ ] Kit after an edit: drag a lane level bar or a drum SID fader → Kit shows the kit name with *. Choose the same kit → the * goes and the sound returns.
- [ ] Kit after a preset load: load a saved user preset → Kit shows its kit, or the kit name with * if the preset's drums were edited.
- [ ] Kit library: Kits… (right of Kit) opens it; the ? opens Drum kits help on top of it. Factory kits and My kits list; tapping a kit uses it while Preview keeps playing.
- [ ] Save as…: the name prompt works with the on-screen keyboard; the new kit shows under My kits in the dialog and in the Kit pop-up (under a My kits header). A factory kit's name is refused with a message.
- [ ] Edit a lane after choosing your kit → Kit shows it with *; Save in the Kit library clears the *. Rename changes the name everywhere; Delete asks first, and Kit then shows the old name with * while the sound stays.
- [ ] Export and Export all: the file saves to the Files app (or tap Download JSON). Delete the kit, then Import… that file from Files: the kit comes back; importing it again asks before replacing.
- [ ] Reload the page: My kits are still there. Escape (Raiden) or Close returns focus to Kits….
- [ ] Groove library: Save as… adds the pattern and kit to My grooves; tapping a groove loads it while Preview keeps playing; Save, Rename, Delete, Export, Export all and Import… work as in the Kit library. Reload: My grooves are still there.
- [ ] Kit effects: on FX, switch a Drums effect on, then save the kit (Save as…). Switch the effect off: the Kit readout shows the name with a *. Choose the saved kit: the effect is back on and the FX page shows it. Choose a factory kit: the drum effects stay as they are.
- [ ] Groove effects: save a groove with a Drums effect on, switch it off, load the groove: the effect is back on. A factory groove leaves the drum effects alone.
- [ ] Factory grooves: the Groove library lists them beside My grooves. Tap each while Preview plays: the pattern and kit change in time (Kit shows the groove's kit). Save, Rename and Delete stay off; Save as… keeps a copy under My grooves.
- [ ] ▲ ▼ beside Kit step through the kits, and ▲ ▼ beside Grooves… through factory grooves, then My grooves (the name shows in the status line). Each step changes the sound in time while Preview plays.
- [ ] Drafts: edit a lane, then choose another kit → the edit is in Drafts in the Kit library. Tap two cells, then load another groove → one draft in the Groove library and none in the Kit library. Load each draft back, then Save… it; Clear drafts asks first.
- [ ] Lanes show SID 4 (Kick), SID 5 (Snare) and one tall SID 6 tab for Closed hat and Open hat, each tinted.
- [ ] Program Closed hat and Open hat on the same step: the open hat step is hatched and "Silent: closed hat wins" shows. You hear only the closed hat there. Mute Closed hat: the hatch goes and the open hat plays.
- [x] Lane levels (owner, iPad, 2026-12-14): the level bar behind each lane name changes its lane when dragged sideways from anywhere on it, the name included; a plain tap changes nothing; double-tap sets 100; a long press opens that lane's help; the LED goes dark when the lane is muted or soloed out.
- [ ] The whole page fits without scrolling; the three SID columns line up.
- [ ] Each column: Sound, Pitch, Model, Boost readouts; wave buttons (more than one may be lit); A D S R; LP/BP/HP, Cut, Res; Vol, Pan. Each moves the sound while Preview plays.
- [ ] SID 6: Closed hat | Open hat in the header switches Sound, waves and A D S R (and the P.Env and Pulse panels), not the filter or output. Nothing on screen moves.
- [ ] Pulse chip is dim on a noise drum; add the pulse wave and it lights and opens a small pop-up above it with PW, PWM and Rate; tap outside to close.
- [ ] P.Env opens the same pitch sheet as SYNTH, on that SID's tab (SID 4 / 5 / 6): Shape, Curve, End; drag points in the graph. The chip shows the shape.
- [ ] LFO: the light beside the chip switches that SID's drum LFO; the chip opens wave, rate, depth, On, Sync and target for that SID only.
- [ ] The LFO pop-up opens beside its SID's column (SID 4 and 5 to the right, SID 6 to the left) and that SID's own sliders stay in view. A tap outside, × or Esc closes it. With Sync on, the Rate list replaces the Rate fader and the pop-up stays inside the page.
- [ ] Each panel closes by tapping outside it or ×; on Raiden also with Esc. Focus returns to the chip.
- [ ] No timing difference while dragging lane levels and column faders during Preview.

## Drum pads (U7)

- [ ] Keys / Pads in the drawer bar switches between the keyboard and four pads; the choice is kept after reload.
- [ ] Each pad plays its drum at once (compare with a key press: no extra delay).
- [ ] Mute or solo-out a lane: its pad says so and still plays.
- [ ] Play target and octave are hidden with Pads; Hide keyboard still shows the monitor view.

## FX (chains, option D)

- [ ] Three lanes at the top: Synth, Drums, Master, each in its own colour. Dragging the bar with the name sets the level; double-tap returns it to +0 dB.
- [ ] M mutes a chain, S plays it alone (Master has no S). Mute and solo are off again after a reload.
- [ ] A lane button switches that effect on and off. The effect boxes below have no On button of their own.
- [ ] Synth effects change only the synth, Drums effects only the drums, Master both.
- [ ] Order: drag a Synth or Drums lane button sideways onto another place. It follows the finger, the target place is outlined, and on release the lane and the boxes below show the new order. A short tap still switches the effect and never moves it. Master buttons do not move.
- [ ] Order by ear: with Distortion and Compressor on, moving Compressor before Distortion changes the sound. The change makes a short dip, not a click, also while the delay is ringing.
- [ ] Order is kept: save a patch, change the order, reload the patch: the order comes back. The same for a kit you save (Drums order).
- [ ] Effect in a slot (slot picker P3, 2026-12-29): each effect button in the SYNTH and DRUMS lanes has a chevron at its right end. Tap the one on PHASER in SYNTH: the list opens under the button, and a tap outside closes it. Pick Delay 2: it is lit in the lane, its box stands where Phaser's was, and with DELAY on too, two delays sound with different times.
- [ ] Effect in a slot, hold: hold an effect button about half a second without moving: the list opens, and the effect stays on or off as it was after you let go. A short tap still switches it and a drag still moves it. No Safari menu or text selection appears.
- [ ] Effect in a slot, settings: change some Phaser settings, put Delay 2 in its slot, then pick Phaser again: its settings are as you left them, and it is on.
- [ ] Effect in a slot, by ear: while a groove plays, swap effects several times: a short dip each time, no clicks.
- [ ] Effect in a slot, widest: Distortion 2 and Phaser 2 beside the first ones in one chain: every fader is still easy to grab and no name touches the next.
- [ ] Effects cost with copies: Diagnostics → Effects cost → Measure effects: note "Delay, two", "Distortion, two" and "Heaviest chain".
- [ ] Align chains (Preferences → Sound, off by default): turn on Compressor and Limiter on Drums only and play a phrase with the drums. With Align chains on, synth and drums land together. With it off, the drums are a little late. Switching effects while it is on gives no click.
- [ ] Every fader is easy to grab at iPad size; values under the faders do not overlap.
- [ ] An effect that is off has a grey header and dimmed controls; its controls still move.
- [ ] Faders are clearly taller than before, and taller again with the keyboard slim or hidden. The Drums lane and band are slate blue.
- [ ] Lists (Mode, Rate) are the same height as the lists on SYNTH. Lane buttons M and S are still easy to hit at their smaller size.
- [ ] The time under each chain name grows as effects are switched on, and is 0 ms with all off.
- [ ] The Master Limiter has the page's only level meter, and it moves during playback. Reduction shows each Comp and Limiter working; its number changes about 4 times a second.
- [ ] With Threaded render on, drums and the Game Arp playing: switching to FX and staying there brings no pops. In the bundle, `threaded.missingBlocks` hardly grows.
- [ ] Synth and Drums each show six effects: Dist, Phaser, Delay, EQ, Comp, Limiter. Every fader in the two bands is the same width, and no name or value touches the next one.
- [ ] EQ: the chip drags to any place like the others, and its box moves with it. With the Synth EQ on, pulling Mid down thins the synth and leaves the drums alone; switching it on and off under a held note makes no click.
- [ ] EQ, ADV (EQ plan E6): the EQ header reads EQ, ADV, ?. ADV is easy to hit and opens a black pop-up with an arrow pointing at ADV, holding Gain, Hz and Q for each band. The Drums EQ's pop-up is fully on screen with the keyboard open, Full and Slim.
- [ ] EQ, ADV, dots (2026-12-25): in the big curve, drag each of the three dots with a finger: sideways moves Hz, up and down moves Gain, the faders follow, and the page does not scroll. The dot is easy to hit and stays under the finger.
- [ ] EQ, ADV, Low Q and High Q (2026-12-25): with Low at +6, raising Low Q makes a bump where the shelf ends and a dip next to it, in the curve and in the sound. 0.7 is the plain shelf. A patch saved before this sounds as before.
- [ ] EQ, ADV, Gain (2026-12-25): each band group in the pop-up starts with a Gain fader. Moving one moves the same fader in the EQ section behind it, the curve and the sound, and the other way round. All nine faders are easy to grab, and the pop-up is fully on screen for both chains. A double-tap on Gain returns it to +0.
- [ ] EQ, ADV: with the Synth EQ on and Mid pulled down, moving Mid Hz sweeps what is cut, and a higher Mid Q makes the cut narrower. No zipper noise while a fader moves. ×, a tap outside and Esc (hardware keyboard) close it, and focus returns to ADV.
- [ ] EQ, ADV: change Hz and Q, save the patch, load another, load it again: Hz and Q are back. A double-tap on a Hz or Q fader returns it to its starting value (120 Hz, 1k, 1.0, 6k).
- [ ] EQ curves (EQ plan E7): each EQ section shows a small curve under its header, drawn as soon as FX opens, and the ADV pop-up shows a large one. With every gain at +0 both are flat. Moving Mid moves both curves and the Mid dot; Mid Hz in the pop-up moves the dot sideways; Mid Q makes the bump narrower. A switched-off EQ's curve is faint. Nothing on the small curve reacts to a touch.
- [ ] EQ spectrum (EQ plan E8): start Preview on DRUMS and hold a low note, then open FX. In the Synth EQ's small curve the synth's sound is filled in behind the curve and the drums are a blue line; in the Drums EQ's small curve the drums are filled in and the synth is a green line. ADV shows the same, larger. Stop everything: within a second or two only the curve is left. With nothing playing after a fresh load there is no spectrum at all.
- [ ] EQ spectrum: drag the SYNTH level bar in the top row of FX (it reads +0 dB) to about -12 dB: the synth's shape drops in both EQ curves, and the drums' shape stays. Moving an EQ gain fader changes the filled shape of its own chain where that band works.
- [ ] EQ spectrum, cost: on DIAG tap Measure 5 s and go to FX at once; the report lists `eqView` with calls. Tap Measure 5 s again and go to SYNTH instead: `eqView` is not listed. With Watch live on, the load with FX open is within 1 point of the load with SYNTH open, and the dropout count does not rise while FX is open.
- [ ] EQ Listen (EQ plan E9): the names LOW, MID and HIGH above the EQ's gain faders each have a border. Start Preview on DRUMS, hold a note, open FX. Hold MID in the Synth EQ: only the middle of the synth is heard, the drums play on as before, and MID is orange while held. Let go: the full synth is back, with no click. LOW and HIGH likewise; the Drums EQ's names do the same to the drums.
- [ ] EQ Listen: the three names are easy to hold (each is as wide as its fader). Listen works with the EQ switched off (its EQ button in the lane at the top of FX unlit). After any Listen the patch name shows no `*`.
- [ ] EQ Listen, ADV: the pop-up has the same three names, full size. Hold MID there with one finger and drag Mid Hz with another: what is heard sweeps up and down. Closing the pop-up while holding ends the Listen.
- [ ] EQ Listen ends: while holding a name, tap SYNTH in the top bar with another finger: the full sound is back at once. Hold a name and tap REC: the same. Nothing stays filtered after any of these.
- [ ] EQ Listen, hardware keyboard: Tab to a name (a blue ring shows), hold Space: it listens while Space is down. Enter does nothing.
- [ ] EQ Fit (EQ plan E10): start Preview on DRUMS and hold or latch some notes, open FX, tap ADV in the Synth EQ header, then the FIT tab. It says it is listening for 4 seconds and Listen again is dimmed. Then it lists what it suggests (for example "Mid: -4 dB at 2.5 kHz") and a dashed red line shows on the curve. The patch name has no `*` yet and nothing sounds different.
- [ ] EQ Fit, levels: with the starting patch and kit as they load, Preview on DRUMS and a held chord, FIT gives a suggestion or says there is nothing to change. It does not ask to play both.
- [ ] EQ Fit, dots: on the FIT tab the three dots cannot be dragged while it listens. As soon as it is done they can, before and after APPLY. With a suggestion showing, the dashed line follows a dot dragged in a band the list does not name.
- [ ] EQ, ADV, speed: dragging a dot, the curve and the faders under it keep up with the finger. The spectrum follows the drum hits, and falls away quickly when the sound stops.
- [ ] EQ Fit, Apply and Undo: tap APPLY: the sound changes, the EQ button in the lane at the top of FX lights, the Synth EQ faders move and the patch name gets `*`. Tap UNDO: the sound, the faders and the EQ button are as before. After APPLY, move any Synth EQ fader: UNDO is gone.
- [ ] EQ Fit, nothing to compare: stop the drums and tap LISTEN AGAIN: after 4 seconds it asks to play both. CANCEL after a suggestion removes the dashed line. Closing the pop-up and opening it again shows BANDS, with no dashed line.
- [ ] EQ Fit on Drums: the Drums EQ pop-up on the FIT tab is fully on screen with the keyboard open, and APPLY, CANCEL, LISTEN AGAIN and ? are easy to hit. Its line reads Fit to Synth.
- [ ] EQ Fit by ear (the last check of E10): three factory grooves against three factory patches. For each pair, is the sound after APPLY an improvement? Note which pairs were not, and what was wrong (too much cut, wrong band, a boost that hurt).
- [ ] EQ, no clicks (EQ plan E11): on a held note, switch the EQ on and off, start and end a Listen, and drag the EQ chip to a new place. None of them clicks. Also on Raiden (Chrome, threaded render on).
- [ ] EQ, order: the EQ works in each of the six places, and a saved patch keeps the place.
- [ ] EQ, saving: a patch keeps the Synth EQ; a kit and a groove keep the Drums EQ.
- [ ] EQ, bypass: FX off takes both EQs out, and FX on brings them back as they were.
- [ ] EQ, split outputs: with separate synth and drum outputs, each EQ changes only its own output pair.
- [ ] EQ, cost: with both EQs on and FX open during a groove, read the load on DIAG (Effects cost, Watch live). The iPad measured 7.7% with every effect on before the EQ. Also on Raiden.
- [ ] EQ: a double-tap on Low, Mid or High returns it to +0. A patch saved before the EQ loads with the EQ off, between Delay and Comp, and sounds as before.
- [ ] Phaser: the Mode list shows Phaser or Flanger whole. Delay: the Rate list shows values such as 1/16D whole. Stereo and Sync are the small switches (lamp over name) and are still easy to hit.
- [ ] Delay: Rate, Sync and all three faders are always in view. With Sync on, Time is dimmed; with Sync off, Rate is dimmed. Nothing moves.
- [ ] The FX button by the keyboard switches every effect off (bands hatched) and back on to the same settings.
- [ ] Save a patch with drums, change effects on all three, reload the patch: all three come back.
- [ ] Save a patch without drums, change the Drums effects, reload the patch: the Drums effects stay as they are.
- [ ] A patch saved before this update with effects on still sounds right.
- [ ] Split outputs (4-channel interface): the Master band is hatched and says it is not used.

## Levels (level retune, 2026-12-25)

- [ ] Fresh start: the TRIM button in the DRUM SIDS header on DRUMS reads +11.4 dB. Init and the default pattern sound balanced.
- [ ] A kit and a patch with drums saved before the update load with the same balance to each other as before, 18.5 dB lower.
- [ ] Each factory kit against three factory patches by ear.
- [ ] With Preview running on DRUMS and a chord held, the output does not sound crushed.
- [ ] FX: the Drums PRE-FX readout peaks near -6 dB with the default kit (up to about 0.6 dB over on some hits), and the Synth one stays under -3 dB with Init held on C3 E3 G3.
- [ ] Stepping through the factory patches with ▲ and ▼ while holding a note: no burst of level when a sound loads.
- [ ] Low Thud Kick (Drums group) is a clear low thud as a patch, and the Factory 6581 and Boss Fight kicks sound as before.
- [ ] Load Low Thud Kick and play it, then load Clean Snare and Open Noise Hat: both sound as loud as after a fresh start.
- [ ] FX: the ? at the top of the MASTER column opens Output guard, and is easy to hit.
- [ ] Overall volume is lower than before; the iPad's volume makes up for it.

## Help and accessibility (U9)

Automated first: serve the repo on :8765 and run `node scripts/ui2-a11y-audit.mjs` (unnamed controls, duplicate ids, landmarks, tab-order jumps on every page, the DRUMS columns and each drum chip panel).

- [ ] Each section ? opens its own help in the design-system popup; × and tapping outside close it; focus returns to the ?.
- [ ] VoiceOver rotor → Landmarks: banner (top bar), the page, and each section by name (e.g. "Phaser").
- [ ] VoiceOver swipe order follows the screen: top bar, then each section left to right. SYNTH reads one SID column at a time; SEQ Steps reads one step at a time (pitch, then length).
- [ ] DRUMS: each column's faders read with their SID (e.g. "SID 5 bus filter cutoff") and value.
- [ ] Section header text is white on orange and easy to read.

## Page-specific

| Page | Extra checks |
| --- | --- |
| SYNTH | Slim keyboard (longer faders) |
| SEQ | Step faders while the Game Arp plays; Clear latch |
| DRUMS | Silent open-hat steps are hatched; pads drawer; chip panels open and close; Launchkey knobs move the focused drum SID's column faders |
| FX | Drag a lane button to reorder a chain; the boxes follow |
| FX | An effect that is off has a grey header and dimmed controls; with the drawer FX button off every band is hatched |

## Log

| Date | PR | iPad / iPadOS | Result | Notes |
| --- | --- | --- | --- | --- |
| 2026-12-02 | #243 (U3a) | iPad (owner) | Pass | "Everything works great"; U2 App shell items also passed |
| | | | | |


## Keyboard chord mode

- [ ] On iPad Safari, choose **Poly**, **3 Voices**, and **Unison 1**. Turn off the arps, enable Chord, and hold C. Listen for C–E–G attacking together. Hold C, play G, then release G and confirm C returns. Lift both fingers, then test Panic.
- [ ] Open Chord settings in landscape and portrait. The piano keys and octave buttons stay in place. Choose **Minor**, **First inversion** and confirm the bass is the minor third. Select **In Key** and confirm D plays D minor in C major, and in C chromatic too.
- [ ] Enable Root Arp and test Latch and Clear latch. Enable Game Arp and confirm the chord pauses. Turn off Game Arp from Chord settings and confirm the current Root Arp setting takes effect.
- [ ] Save a preset with Chord on and reload it. Playback remains silent until the next press. Load an older preset and confirm Chord is off.

## Audio lock cover

- [ ] Fresh load in iPad Safari: hatched cover and centred Enable audio over the keys; one tap removes it and the next key sounds.
- [ ] Pads mode and hidden keyboard (monitor view) are covered the same way.
- [ ] Background the app, return: if audio was interrupted the cover returns and one tap restores sound.

## Startup safety net (startup errors S2)

- [ ] Normal start: the studio plays, the ☰ Studio button is not lit, and Prefs → Audio engine shows no "Some parts didn't start" line.
- [ ] With `?testHooks=1&failStartupPart=help` added to the address: the studio still plays, Help does nothing, the ☰ Studio button and Preferences in its menu are lit, and Prefs names Help.
- [ ] If the studio ever shows "SID failed to start": Prefs opens, the message is under Audio engine, and Copy diagnostics copies the report (or shows it selected, to copy by hand).

## Theme (System preferences → Appearance)

- [ ] Theme starts at **Follow system**. With the iPad set to Dark in Settings → Display & Brightness, reloading shows a dark loading sheet with no light flash, then the dark app.
- [ ] With the app open, switching the iPad between Light and Dark changes the app too, without a break in the sound.
- [ ] **Light** and **Dark** apply at once, whatever the iPad is set to, and are still there after a reload.
- [ ] In Dark, look over SYNTH, SEQ, DRUMS, FX and a pop-up on each: all text is readable.
