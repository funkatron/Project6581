# iPad QA — redesigned interface (UI v2)

Use this checklist for every UI v2 pull request, on a real iPad in Safari. It does not replace [ipad-safari-qa.md](./ipad-safari-qa.md) for audio and startup checks.

Open the app with `?ui=2`, or turn on **New interface (preview)** in Preferences and reload. Compare against the same patch in the current interface (`?ui=1`).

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

## Page-specific

| Page | Extra checks |
| --- | --- |
| SYNTH | Slim keyboard (longer faders); keyboard hidden (monitor view); LFO target picker; pitch envelope sheet |
| SEQ | Step faders while the Game Arp plays; Clear latch |
| DRUMS | Lane mute/solo stays in sync with the Drum SIDs mute/solo; silent open-hat steps are hatched; pads drawer |
| Drum sound editor | Opens as a modal; Panic works while it is open; Play CH and Play OH on SID 6; pulse controls appear only with Pulse |
| FX | Keys, Drums and Bypass follow the one-state rule; disabled effects are hatched; Limiter, post meters and Reduction show "Coming soon" until supported |

## Log

| Date | PR | iPad / iPadOS | Result | Notes |
| --- | --- | --- | --- | --- |
| | | | | |
