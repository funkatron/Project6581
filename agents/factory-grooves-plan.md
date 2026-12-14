# Factory grooves: plan

Written 2026-12-14 · starts from `main` v0.126.0 · asked by Edward ("Do we have built in groove presets?" No: the Groove library lists only My grooves)

## 1. Goal

Ship a read-only set of **factory grooves**, as there are factory kits and factory presets, so the Groove library and groove ▲ ▼ have something to audition from the first visit.

## 2. Decisions (Edward, 2026-12-14: all as proposed)

| # | Question | Proposal |
|---|---|---|
| F1 | What a factory groove holds | The pattern **and a factory kit**, like a saved groove. Loading one changes the kit, so each groove is heard as it was meant. (The other option: pattern only, keeping your kit, so you can try beats with the kit you have. See section 6.) |
| F2 | Tempo | Factory grooves set **Sync on** (follow the master tempo) and Rate 1/16. Loading one never changes the master BPM |
| F3 | Where they appear | A **Factory grooves** list beside My grooves in the Groove library, as the Kit library shows Factory kits beside My kits. Groove ▲ ▼ step through the factory grooves, then yours, so they are never greyed out |
| F4 | Editing | Factory grooves can't be changed. Save as… keeps your version under My grooves; Save, Rename and Delete stay off. A factory groove's name can't be used for one of yours, as with kits |
| F5 | The set | The 11 grooves in section 3, original patterns, each paired with a factory kit. Edward tunes them by ear after F1–F4 ship, as with the kits (K5) |

## 3. The set (proposal)

Grids are 16 steps (1/16 notes), four groups of four. `x` is a hit. CH and OH share SID 6, so no step has both. Each groove builds its kit from `FACTORY_DRUM_KITS` at load, so a kit retune also changes its grooves.

**Default Beat** · kit factory-6581
```
Kick  xxx. .... x... x..x
Snare .... x... ...x ....
CH    xx.x xx.x xx.. xx.x
OH    ..x. ..x. ..x. ..x.
```
**Four on the Floor** · kit electro
```
Kick  x... x... x... x...
Snare .... x... .... x...
CH    x... x... x... x...
OH    ..x. ..x. ..x. ..x.
```
**Backbeat** · kit clean-8580
```
Kick  x... .... x.x. ....
Snare .... x... .... x...
CH    x.x. x.x. x.x. x.x.
OH    .... .... .... ....
```
**Breakbeat** · kit lofi-noise
```
Kick  x.x. .... ..x. ....
Snare .... x..x .... x..x
CH    x.x. x.x. x.x. x.x.
OH    .... .... .... ....
```
**Electro Funk** · kit electro
```
Kick  x... ..x. ..x. ....
Snare .... x... .... x...
CH    xxxx xxx. xxxx xxxx
OH    .... ...x .... ....
```
**Half-Time** · kit boss-fight
```
Kick  x... ...x ..x. ....
Snare .... .... x... ....
CH    x.x. x.x. x.x. x.x.
OH    .... .... .... ....
```
**Space March** · kit space-march
```
Kick  x... .... x... ....
Snare .... x.xx .... x.xx
CH    .... .... .... ....
OH    .... .... .... ....
```
**Chip Gallop** · kit arcade-blaster
```
Kick  x..x ..x. x..x ..x.
Snare .... x... .... x...
CH    ..x. .... ..x. ....
OH    .... .... .... ....
```
**Factory Stomp** · kit factory-floor
```
Kick  x..x .... x..x ....
Snare .... x... .... x...
CH    .... .... .... ....
OH    .... ..x. .... ..x.
```
**Hand Drums** · kit percussion
```
Kick  x... .... x.x. ....
Snare ...x ..x. ...x ..x.
CH    .... x... .... x...
OH    ..x. .... .x.. ...x
```
**Glitch** · kit glitch-bot
```
Kick  x... .x.. ..x. .x..
Snare ...x .... x... ...x
CH    .xx. ..x. .x.. x...
OH    .... .... .... ....
```

The default pattern stays the drum page's starting pattern; **Default Beat** is the same grid, so ▲ ▼ can get back to it.

## 4. What the code has today

| Piece | File | Fact |
|---|---|---|
| Groove format | `src/drum-groove.js` `validateDrumGroove`, `buildDrumGroove` | `{format, version, name, drumSequence, drumKit, drumEngine, drumLfos, drumSids}`. The grid is on/off only: no accents, no swing |
| Factory kits | `src/drum-kits.js` `FACTORY_DRUM_KITS`, `kitPatch` | 12 kits; `kitPatch` gives the lanes, SID 4–6 rows and drum LFOs a groove needs |
| User grooves | `src/drum-groove-library.js`, `src/drum-groove-library-ui.js` | My grooves (max 50), `grooveActionState`, Drafts (D6) |
| Studio | `src/sid-studio.js` | `loadGroove(groove, {id})`, `currentGrooveId`, `stepGroove` over `userGrooves` |

## 5. Slices

### G1. Factory grooves (`feat:`)

- **New `src/drum-grooves-factory.js`:** `FACTORY_GROOVES` (id `factory-groove-…`, name, kit id, step lists per lane) and `factoryGroove(def, kits)` → a validated groove (`kitPatch` + `buildDrumGroove`, Sync on, Rate 1/16).
- **Studio:** `allGrooves()` = factory, then My grooves. `loadGroove` takes a factory id. `currentGrooveId` can name a factory groove. Groove ▲ ▼ step over `allGrooves()` and are always on.
- **Library UI:** `#factoryGrooveList` beside `#userGrooveList` (`.preset-columns`, as in the Kit library). `grooveActionState` gets the factory list: Save, Rename and Delete stay off for a factory groove. Save as… refuses a factory name and suggests "<name> (mine)"; Import renames one "<name> (imported)"; a stored groove with a factory name is renamed "<name> (mine)" once. Export works (it exports the current pattern).
- **Drafts:** no change. A changed pattern is kept before a factory groove loads (D6 rule).
- **Tests:**
  - Unit: every factory groove validates, ids and names are unique, every kit id exists, no step has CH and OH, a factory name is refused for a user groove.
  - Source: the list is in the dialog.
  - Smoke (`drafts-smoke.mjs`): on a first visit ▲ ▼ are on and step through factory grooves while the pattern keeps playing; a factory groove loads its kit (Kit readout shows it); Save as… from a factory groove adds it to My grooves.
  - Width check at 1024 / 1366 px.
- **Docs:** Grooves help gets a factory grooves line; the iPad checklist gets factory grooves; ROADMAP.

### G2. Listening pass (Edward, on iPad)

Tune grids and kit pairings by ear; changes go in as `fix:` commits to `src/drum-grooves-factory.js`.

First pass (2026-12-14): Edward exported his versions of eight grooves (Backbeat, Breakbeat, Half-Time, Space March, Chip Gallop, Factory Stomp, Hand Drums, Glitch), and the factory definitions now match them. Most add hat or kick steps. Hand Drums lowers the snare and open-hat levels, and Glitch lowers the SID 4 filter cutoff and sets up LFO 1 (still off). Those kit changes apply to that groove only (`lanes`, `sids`, `lfos` in the definition); the kits themselves are unchanged. Default Beat, Four on the Floor and Electro Funk are as before.

## 6. If F1 is "pattern only"

Factory grooves would hold no kit: loading keeps your kit and sets only the grid, rate and sync. That needs a `kit:false` groove kind (user grooves always have a kit), and the ▲ ▼ step would treat factory and user grooves differently. It is a bigger change, so the proposal keeps the kit.

## 7. Risks

| Risk | First check |
|---|---|
| A factory groove sounds bad with its kit | G2 listening pass; grooves build their kit at load, so retuning a kit retunes its grooves |
| Factory and user groove names collide after import | Import refuses (or renames) a factory name, as kits do; unit test |
| The Groove library gets too tall on iPad | 11 rows in a scrolling list like Factory kits; check at 1024 × 768 |
