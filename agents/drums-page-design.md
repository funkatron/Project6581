# DRUMS page: drum SID sections laid out like the synth (design)

Written 2026-12-12 · ROADMAP "Planned: drum SID sections laid out like the synth" · **design; questions answered by Edward 2026-12-12; no code yet**

| Before (v0.105.1) | Proposed |
|---|---|
| ![before](mockups/png/drums-page-before.png) | ![proposed](mockups/png/mock-drums-sids-on-page.png) |

Mockup source: [mockups/mock-drums-sids-on-page.html](mockups/mock-drums-sids-on-page.html) (1366 × 1024, the real top bar and drawer behind it, project colour tokens; open it from this folder to re-render).

## What changes

| Area | Today | Proposed |
|---|---|---|
| Pattern | 48 px lanes; lane levels in a separate **Lane levels** module | 40 px lanes; each lane head gets a **horizontal level fader** (the compact lane strip pattern in `agents/ui-slider-patterns.md`), its LED, M and S. The Lane levels module goes |
| Drum SIDs | M/S, Pan, LFO LED, meter, **Edit sound…** | One column per drum SID, as SYNTH's SID columns, with every main control on the page (below) |
| Drum sound editor (U6 modal) | Holds voice, bus filter, output, pitch envelope, drum LFO | **Retired.** Pitch envelope, pulse and LFO open as sheets from chips in each column, as SYNTH's **P.Env** readout opens its sheet |

## One drum SID column (all three alike)

```
SID 4 · KICK                          [● ON] [M] [S]
SID 6 · CYMBALS    [● ON] (CLOSED HAT | OPEN HAT) [M] [S]
SOUND [Low Thud Kick ▾]  PITCH [+48 ▾]  MODEL [8580 ▾]  BOOST [+24 dB ▾]
 VOICE                    │ FILTER          │ OUTPUT
 wave  A   D   S   R      │ LP  CUT  RES    │ VOL  PAN  meter
 icons faders             │ BP  faders      │ faders    L R
                          │ HP              │
[P.ENV  Kick drop ›]   [PULSE — ›]   [● LFO  Off ›]
```

- **SID 6** adds a **Closed hat | Open hat** segmented pill in its header, directly left of M and S (Edward, 2026-12-12). It picks which lane the per-lane controls show: Sound, the Voice group (waves, ADSR), P.Env and Pulse. Those labels carry "· CH" or "· OH", and the Voice group's title takes the hat tint. Pitch offset, model, boost, filter and output belong to the SID and say so ("Pitch · CH + OH").
- The switch sits in the header, so all three columns keep their faders on one line and nothing moves when it is toggled (stable layout rule).
- **Waves** are four toggle icons, more than one may be lit (drum waves are mixes, e.g. triangle + noise), at least one stays on.
- **Pulse** (PW, PWM depth, PWM rate) is a chip, dimmed in place unless the lane's wave includes pulse; it opens a small sheet. Drums rarely use pulse, and the column has no room for three more faders.
- **LFO** chip shows the LED, target and rate; it opens the drum LFO sheet (wave, rate, depth, On, Sync, target). The LED works from the chip without opening it.
- **Play**: the drawer's **Pads** do this already, so the editor's Play button is not carried over.

## Controls and where they come from (adopt the same nodes, as every v2 page does)

| Control | Source today (v1 card) | On the page |
|---|---|---|
| Sound, Pitch offset | `select[aria-label$="sequence sound"]`, `…pitch offset semitones` (`drum-slot-voice-ui.js`) | readouts |
| Edit CH / OH | `.drum-hat-edit` buttons | SID 6 header switch |
| Waves | `.drum-wave-btn` (`data-wave`) | icon toggles |
| A D S R | ranges with `data-drum-prop` | faders |
| PW, PWM depth, PWM rate | `DRUM_VOICE_PULSE_FIELDS` ranges (only when pulse) | Pulse sheet |
| Pitch envelope | `.drum-bus-pitch .pitch-envelope-editor` | P.Env sheet (as `pitch-sheet.js`) |
| Model, filter mode, cut, res, vol, On, Boost | SID card: `data-prop=model`, `data-filter=mode/cutoff/resonance/volume`, `data-prop=enabled`, `data-prop=outputBoostDb` | readouts, switch, faders, LED |
| Pan, M/S, meter | already on the page | unchanged |
| Drum LFO | `#drumLfoControls` | LFO sheet |
| Lane level | `.drum-lane-level` | horizontal fader in the lane head |

**The catch to plan for:** v1 shows the voice controls of **one bus at a time** (`#drumBusTab{n}`), and rebuilds the cards on every tab, CH/OH, wave and preset change (`drum-sids-rendered`). Three columns need all three buses' controls at once. The build needs either three v1 bus cards rendered side by side, or the page's own controls writing through the same `commitVoice` path. To be settled in the implementation plan after reading `drum-slot-voice-ui.js` in full.

## Decisions (Edward, 2026-12-12)

| Question | Answer |
|---|---|
| Lane levels | In the lane heads, as horizontal faders; the Lane levels module is removed |
| Pulse, pitch envelope, LFO | Panels opened from chips at the bottom of each column; no second row, no scrolling |
| Drum sound editor | Retired |
| Additions | None: build what the mockup shows |
| SID 6 hat switch | Segmented pill in the column header, directly left of M and S |

**Done when (from ROADMAP):** you sign off this design, then an iPad pass of the build; each drum SID's main controls are reachable without opening anything; existing drum tests and fixtures pass unchanged.
