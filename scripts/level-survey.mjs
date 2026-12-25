#!/usr/bin/env node
/**
 * Level survey (agents/level-retune-plan.md): how loud every factory patch and factory kit is before the
 * effects, read in headless Chrome on the engine's keys and drums stems. Needs dist/residfp.wasm and
 * Playwright (as scripts/browser-smoke.mjs); set CHROME_PATH to use an installed Chrome.
 *
 *   node scripts/level-survey.mjs [--out file.json] [--ids id,id] [--no-kits] [--trims]
 *                                 [--target dBFS] [--ceiling dBFS] [--port 8766]
 *
 * Figures are dBFS as the stem reaches the output guard (see level-survey-lib.mjs): a patch with its
 * Synth trim as loaded, a kit with its Drums trim. Each patch plays as it loads (Root Arp and Game Arp as
 * saved, full velocity): one C held 2 s, then C E G held 2 s. C2 for Bass, C3 for Showcase and Drums, C4
 * for the rest. --trims prints the Synth trim each patch needs: the smaller of (target − its louder take)
 * and (ceiling − its higher peak), added to the trim it has now, and no more than
 * FACTORY_SYNTH_TRIM_MAX_DB (src/factory-patch-trims.js). Without --target and --ceiling they are
 * LEVELS below: one-shot groups at the kits' level, the rest 4 dB louder.
 */
import {existsSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {attachMeter, delay, figures, openApp, serve} from './level-survey-lib.mjs';
import {FACTORY_PRESETS, factoryGroup} from '../src/preset-library.js';
import {FACTORY_DRUM_KITS} from '../src/drum-kits.js';
import {FX_TRIM_MIN_DB} from '../src/fx-chains.js';
import {FACTORY_SYNTH_TRIM_MAX_DB} from '../src/factory-patch-trims.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name, fallback) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : fallback; };
const out = option('--out', null), only = option('--ids', null)?.split(',') ?? null, port = Number(option('--port', 8766));
const ONE_SHOT_LEVEL = {target: -20, ceiling: -6}, PLAYED_LEVEL = {target: -16, ceiling: -3};
const LEVELS = {SFX: ONE_SHOT_LEVEL, Drums: ONE_SHOT_LEVEL};
/** The loudness target and peak ceiling of a patch group, in dBFS. */
const levelFor = group => {
  const level = LEVELS[group] ?? PLAYED_LEVEL;
  return {target: Number(option('--target', level.target)), ceiling: Number(option('--ceiling', level.ceiling))};
};
const BASE_NOTE = {Bass: 36, Drums: 48, Showcase: 48}, DEFAULT_BASE_NOTE = 60;
const HOLD_MS = 2000, TAIL_MS = 700, KIT_MS = 4300;
// Computer keys: A is the C at the on-screen keyboard's left end, then a semitone each.
const KEY_LAYOUT = 'awsedftgyhujkolp;';

if (!existsSync(path.join(root, 'dist/residfp.wasm'))) throw new Error('Missing dist/residfp.wasm');
const server = await serve(root, port);
const {browser, page, errors} = await openApp(port);
const results = {when: new Date().toISOString(), kits: [], presets: [], errors};

/** The engine node is made again when the engine reloads: move the meter to the newest one. */
async function ensureMeter() {
  const stale = await page.evaluate(() => window.__meterFor !== window.__sidNodes.length - 1);
  if (!stale) return;
  const loaded = await page.evaluate(() => Boolean(window.__sidNodes.at(-1).context.__meterLoaded));
  if (!loaded) await attachMeter(page);
  else await page.evaluate(() => {
    const entry = window.__sidNodes.at(-1);
    const meter = new AudioWorkletNode(entry.context, 'stem-meter', {numberOfInputs: 2, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit'});
    entry.node.connect(meter, 1, 0); entry.node.connect(meter, 2, 1);
    window.__meterRead = () => new Promise(resolve => { meter.port.onmessage = event => resolve(event.data); meter.port.postMessage('read'); });
    window.__meterReset = () => meter.port.postMessage('reset');
  });
  await page.evaluate(() => { window.__sidNodes.at(-1).context.__meterLoaded = true; window.__meterFor = window.__sidNodes.length - 1; });
}

/** Sets the on-screen keyboard's octave so the computer key A plays `note` (a C). */
async function showOctave(note) {
  const want = Math.floor(note / 12) - 1;
  for (let attempt = 0; attempt < 14; attempt++) {
    const label = await page.evaluate(() => document.getElementById('octaveLabel').textContent);
    if (Number(label[1]) === want) return;
    await page.evaluate(id => document.getElementById(id).click(), Number(label[1]) > want ? 'octaveDown' : 'octaveUp');
    await delay(150);
  }
  throw new Error('Could not reach octave ' + want);
}

async function take(notes, gainDb) {
  await showOctave(notes[0]);
  await ensureMeter();
  await page.evaluate(() => { document.activeElement?.blur(); window.__meterReset(); });
  for (const note of notes) await page.keyboard.down(KEY_LAYOUT[note - notes[0]]);
  await delay(HOLD_MS);
  for (const note of notes) await page.keyboard.up(KEY_LAYOUT[note - notes[0]]);
  await delay(TAIL_MS);
  const data = await page.evaluate(() => window.__meterRead());
  return figures(data, 0, {to: Math.round(HOLD_MS / 1000 * data.rate / 128), gainDb});
}

async function loadPreset(id) {
  await page.evaluate(() => { document.getElementById('panic')?.click(); document.getElementById('presetOpen').click(); });
  await page.waitForSelector('#presetDialog[open]', {timeout: 10000});
  await page.evaluate(id => document.querySelector(`#factoryPresetList button.preset-item[data-id="${id}"]`).click(), id);
  await page.waitForFunction(() => !document.querySelector('#presetDialog')?.open, null, {timeout: 30000});
  await page.waitForFunction(() => window.__project6581Test.ready(), null, {timeout: 60000});
  await delay(500);
}

/**
 * True for a patch that plays noise together with another wave on one voice. As on the real chip, that
 * empties the voice's noise generator, and noise patches played after it are nearly silent: such a
 * patch is measured last.
 */
const stopsNoise = preset => preset.settings.sound.engines.slice(0, 3).some(({voice}) => voice.wave !== 'noise' && voice.wave.includes('noise'));

const tenth = value => Math.round(value * 10) / 10;
/** The Synth trim that puts the patch's louder take at the target, or its higher peak at the ceiling. */
function wantedTrim(row) {
  const {target, ceiling} = levelFor(row.group);
  const loud = Math.max(row.note.loud, row.chord.loud), peak = Math.max(row.note.peak, row.chord.peak);
  return Math.max(FX_TRIM_MIN_DB, Math.min(FACTORY_SYNTH_TRIM_MAX_DB, tenth(row.synthTrim + Math.min(target - loud, ceiling - peak))));
}

try {
  await page.waitForFunction(() => document.querySelectorAll('#keyboard .key').length >= 12, null, {timeout: 60000});
  await page.click('.key[aria-label="Play C3"]');
  await page.waitForFunction(() => window.__project6581Test?.ready(), null, {timeout: 120000});
  await delay(800);

  if (!only && !args.includes('--no-kits')) for (const kit of FACTORY_DRUM_KITS) {
    await page.evaluate(id => window.__project6581Test.applyDrumKit(id), kit.id);
    await delay(400);
    await ensureMeter();
    const trim = Number(await page.evaluate(() => document.getElementById('fxDrumsTrim').value));
    await page.evaluate(() => { window.__meterReset(); window.__project6581Test.drumPreview(true); });
    await delay(KIT_MS);
    const data = await page.evaluate(() => { window.__project6581Test.drumPreview(false); return window.__meterRead(); });
    const row = {id: kit.id, name: kit.name, trim, ...figures(data, 1, {gainDb: trim})};
    results.kits.push(row);
    console.log('kit', JSON.stringify(row));
    await delay(500);
  }

  for (const preset of [...FACTORY_PRESETS].sort((a, b) => stopsNoise(a) - stopsNoise(b))) {
    if (only && !only.includes(preset.id)) continue;
    const group = factoryGroup(preset.category), base = BASE_NOTE[group] ?? DEFAULT_BASE_NOTE;
    const row = {id: preset.id, group, base};
    await loadPreset(preset.id);
    row.synthTrim = Number(await page.evaluate(() => document.getElementById('fxSynthTrim').value));
    row.note = await take([base], row.synthTrim);
    await page.evaluate(() => document.getElementById('panic')?.click());
    await delay(250);
    row.chord = await take([base, base + 4, base + 7], row.synthTrim);
    row.wantedTrim = wantedTrim(row);
    results.presets.push(row);
    console.log(JSON.stringify(row));
    if (out) writeFileSync(out, JSON.stringify(results, null, 1));
  }
  if (args.includes('--trims')) console.log(JSON.stringify(Object.fromEntries(results.presets.map(row => [row.id, row.wantedTrim]))));
} finally {
  if (out) writeFileSync(out, JSON.stringify(results, null, 1));
  await browser.close();
  server.close();
}
if (errors.length) { console.error('Page errors:', errors); process.exitCode = 1; }
