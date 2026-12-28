// Optional integration smoke. Run via workflow_dispatch, not the fast Node suite.
import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';

const engines = process.env.BROWSER === 'both' || !process.env.BROWSER
  ? ['chromium', 'webkit'] : [process.env.BROWSER];
// Test hooks give the engine state as data, so nothing here depends on label or status wording.
const url = 'http://127.0.0.1:8765/?testHooks=1';
let failures = 0;
/** Holds the first on-screen key with only Root Arp on until 8 of its notes have sounded; returns its trace lines. */
async function playRootArpAlone(page) {
  const setRootArp = on => page.evaluate(value => {
    const input = document.getElementById('arpOn');
    input.checked = value;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, on);
  const notes = type => page.evaluate(([kind, since]) => globalThis.__project6581Test.exportStudioTrace().entries
    .filter(entry => entry.type === kind && entry.atMs >= since && /^arp(@|$)/.test(entry.source)), [type, from]);
  const from = await page.evaluate(() => performance.now());
  await setRootArp(true);
  const key = await page.locator('#keyboard .key').first().boundingBox();
  await page.mouse.move(key.x + key.width / 4, key.y + key.height - 6);
  await page.mouse.down();
  await page.waitForFunction(since => globalThis.__project6581Test.exportStudioTrace().entries
    .filter(entry => entry.type === 'note-on' && entry.atMs >= since && /^arp(@|$)/.test(entry.source)).length >= 8, from, { timeout: 15000 });
  await page.mouse.up();
  await setRootArp(false);
  // The worklet's last note-off arrives with its next report.
  await page.waitForFunction(since => {
    const entries = globalThis.__project6581Test.exportStudioTrace().entries.filter(entry => entry.atMs >= since && /^arp(@|$)/.test(entry.source));
    return entries.filter(entry => entry.type === 'note-off').length >= entries.filter(entry => entry.type === 'note-on').length;
  }, from, { timeout: 5000 });
  return { ons: await notes('note-on'), offs: await notes('note-off') };
}
/** Latches a key with Root Arp on and the drums running, then changes the scale: both play on. */
async function checkScaleChangeKeepsPlaying(page) {
  const set = (id, value, property = 'checked') => page.evaluate(([control, next, name]) => {
    const input = document.getElementById(control);
    input[name] = next;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, [id, value, property]);
  const scale = await page.evaluate(() => document.getElementById('scaleId').value);
  await set('arpOn', true);
  await set('arpLatch', true);
  await page.locator('#keyboard .key').first().click();
  await page.evaluate(() => document.getElementById('drumSeqRun').click());
  await set('scaleId', scale === 'major' ? 'natural-minor' : 'major', 'value');
  const from = await page.evaluate(() => performance.now());
  await page.waitForFunction(since => {
    const sources = globalThis.__project6581Test.exportStudioTrace().entries
      .filter(entry => entry.type === 'note-on' && entry.atMs >= since).map(entry => entry.source);
    return sources.filter(source => /^arp(@|$)/.test(source)).length >= 4 && sources.some(source => source.startsWith('drum:'));
  }, from, { timeout: 15000 });
  await page.evaluate(() => document.getElementById('drumSeqStop').click());
  await set('arpLatch', false);
  await set('arpOn', false);
  await set('scaleId', scale, 'value');
}
/** The sequencer modules do not load in the worklet: the page's own timer plays the drums, the arps say that they cannot play, keys play. */
async function checkWithoutSequencerModules(browser, engine) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript({ path: 'test/fixtures/block-sequencer-modules.js' });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.getElementById('loadingSheet').open, null, { timeout: 30000 });
  await page.locator('#keyboard .key').first().click();
  await page.waitForFunction(() => globalThis.__project6581Test.audioTiming().sequencerModules, null, { timeout: 10000 });
  const timing = await page.evaluate(() => globalThis.__project6581Test.audioTiming());
  assert.equal(timing.sequencerModules.available, false, 'the sequencer modules are blocked');
  assert.deepEqual([timing.workletDrumTiming.reason, timing.workletGameArp.reason], ['not-loaded', 'not-loaded'], 'diagnostics say why');
  const noteOns = pattern => page.evaluate(source => globalThis.__project6581Test.exportStudioTrace().entries
    .filter(entry => entry.type === 'note-on' && new RegExp(source).test(entry.source)).length, pattern);
  const setRootArp = on => page.evaluate(value => {
    const input = document.getElementById('arpOn');
    input.checked = value;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, on);
  const unavailable = () => page.evaluate(() => document.getElementById('arpStatus').dataset.unavailable ?? null);
  await page.evaluate(() => { document.getElementById('drumSeqRun').click(); document.getElementById('seqRun').click(); });
  await page.waitForFunction(() => globalThis.__project6581Test.exportStudioTrace().entries
    .filter(entry => entry.type === 'note-on' && entry.source.startsWith('drum:')).length >= 4, null, { timeout: 15000 });
  assert.equal(await unavailable(), 'not-loaded', 'the Game Arp says that it cannot play');
  await page.evaluate(() => { document.getElementById('drumSeqStop').click(); document.getElementById('seqStop').click(); });
  await setRootArp(true);
  const key = page.locator('#keyboard .key').nth(4);
  await key.hover();
  await page.mouse.down();
  assert.equal(await unavailable(), 'not-loaded', 'the Root Arp says that it cannot play');
  await page.mouse.up();
  assert.equal(await noteOns('^(game|arp)(@|$)'), 0, 'neither arp plays');
  await setRootArp(false);
  const before = await noteOns('^key:');
  await key.click();
  assert.ok(await noteOns('^key:') > before, 'a key plays with both arps off');
  assert.equal(await unavailable(), null);
  assert.deepEqual(errors, []);
  console.log(engine + ' without the sequencer modules: drums and keys play, the arps say that they cannot');
  await context.close();
}
/** Preview pressed as soon as its button works, before the engine is ready: the Game Arp plays once it is. */
async function checkPreviewDuringStart(browser, engine) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => globalThis.__project6581Test, null, { timeout: 30000 });
  const early = await page.evaluate(() => {
    document.getElementById('seqRun').click();
    return globalThis.__project6581Test.playback().worklet === false;
  });
  await page.waitForFunction(() => !document.getElementById('loadingSheet').open, null, { timeout: 30000 });
  // Safari starts sound only from a touch: a pointer press that plays no key.
  await page.locator('#octaveLabel').click();
  await page.waitForFunction(() => globalThis.__project6581Test.exportStudioTrace().entries
    .filter(entry => entry.type === 'note-on' && /^game(@|$)/.test(entry.source)).length >= 4, null, { timeout: 15000 });
  console.log(engine + ' Preview pressed ' + (early ? 'before' : 'after') + ' the engine was ready: the Game Arp plays');
  await context.close();
}
for (const engine of engines) {
  if (!({ chromium, webkit })[engine]) throw new Error('Unsupported browser: ' + engine);
  const browser = await ({ chromium, webkit })[engine].launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 1024 }, hasTouch: true, isMobile: engine === 'webkit' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('crash', () => { errors.push('Browser page crashed'); console.error(engine + ' browser page CRASHED'); });
    page.on('close', () => console.log(engine + ' page closed'));
    page.on('console', message => { if (message.type() === 'error') console.log(engine + ' console error: ' + message.text()); });
    console.log(engine + ' browser launched');
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    // Loading sheet (agents/loading-sheet-plan.md): it covers the window until the engine is ready and the interface
    // is mounted, then goes, and a key plays.
    const sheetAtLoad = await page.evaluate(() => {
      const right = window.innerWidth - 2, bottom = window.innerHeight - 2;
      return { open: document.getElementById('loadingSheet').open, covers: [[2, 2], [right, 2], [2, bottom], [right, bottom],
        [right / 2, bottom / 2]].every(([x, y]) => document.elementFromPoint(x, y)?.closest('#loadingSheet')) };
    });
    assert.deepEqual(sheetAtLoad, { open: true, covers: true }, 'the loading sheet covers the page at load');
    await page.waitForFunction(() => !document.getElementById('loadingSheet').open, null, { timeout: 30000 });
    const atClose = await page.evaluate(() => ({ ready: globalThis.__project6581Test.ready(), mounted: Boolean(document.querySelector('.ss-fx')) }));
    assert.deepEqual(atClose, { ready: true, mounted: true }, 'the loading sheet goes when the app can be used');
    // One close button everywhere (agents/fx-eq-plan.md, E5): each dialog's is at least 44 by 44 CSS px at scale 1.
    const closeBoxes = await page.evaluate(() => [...document.querySelectorAll('dialog button.ss-close')].map(button => {
      const dialog = button.closest('dialog'), wasOpen = dialog.open;
      if (!wasOpen) dialog.showModal();
      const box = button.getBoundingClientRect();
      if (!wasOpen) dialog.close();
      return { id: button.id, width: box.width, height: box.height };
    }));
    assert.ok(closeBoxes.length >= 6, 'the libraries, Preferences and Help each have the shared close button');
    for (const box of closeBoxes) assert.ok(box.width >= 43.5 && box.height >= 43.5, box.id + ' is ' + box.width + ' by ' + box.height);
    // FX, chain EQ (agents/fx-eq-plan.md, E6): ADV opens the ADVANCED pop-up inside the app's viewport for both
    // chains, with the keyboard drawer Full and Slim. Run first, while the starting patch is unchanged.
    await page.locator('#tabFx').click();
    // E7: the mini curves are drawn on a fresh load, before any key is pressed.
    await page.waitForFunction(() => [...document.querySelectorAll('.ss-fx .ss-eq__curve--mini')].length === 2 &&
      [...document.querySelectorAll('.ss-fx .ss-eq__curve--mini')].every(canvas => canvas.width > 0 && canvas.height > 0), null, { timeout: 5000 });
    // E7: the curve drawn is the curve heard. The maths agrees with the browser's own BiquadFilterNode within 0.1 dB.
    const curveError = await page.evaluate(async () => {
      const { biquadCoefficients, biquadGainDb, logFrequencies } = await import('./src/fx-eq-curve.js');
      const context = new OfflineAudioContext(1, 1, 48000), frequencies = Float32Array.from(logFrequencies(32));
      let worst = 0;
      for (const [type, freq, gain, q] of [['peaking', 1000, -6, 1], ['lowshelf', 120, 6, 1], ['highshelf', 6000, -9, 1]]) {
        const node = context.createBiquadFilter();
        node.type = type; node.frequency.value = freq; node.gain.value = gain; node.Q.value = q;
        const magnitude = new Float32Array(frequencies.length), phase = new Float32Array(frequencies.length);
        node.getFrequencyResponse(frequencies, magnitude, phase);
        const coefficients = biquadCoefficients(type, freq, gain, q, 48000);
        frequencies.forEach((hz, i) => { worst = Math.max(worst, Math.abs(20 * Math.log10(magnitude[i]) - biquadGainDb(coefficients, hz, 48000))); });
      }
      return worst;
    });
    assert.ok(curveError < 0.1, 'EQ curve maths differs from BiquadFilterNode by ' + curveError + ' dB');
    const eqPop = () => page.evaluate(() => {
      const pop = document.querySelector('.ss-pop'), box = pop.getBoundingClientRect(), app = document.querySelector('main').getBoundingClientRect();
      return { inside: box.left >= app.left && box.top >= app.top && box.right <= app.right && box.bottom <= app.bottom,
        faders: pop.querySelectorAll('.ss-fader input[type=range]').length, curve: pop.querySelector('canvas.ss-eq__curve--large')?.width > 0 };
    });
    const eqAdvanced = chain => page.locator('.ss-fx-band--' + chain + ' .ss-fx-sec--eq button[aria-haspopup="dialog"]');
    for (const drawer of ['Full', 'Slim']) {
      if (drawer === 'Slim') await page.locator('#ui2SlimToggle').click();
      for (const chain of ['synth', 'drums']) {
        await eqAdvanced(chain).click();
        assert.deepEqual(await eqPop(), { inside: true, faders: 9, curve: true }, chain + ' EQ pop-up, keyboard ' + drawer);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.ss-pop').count(), 0, chain + ' EQ pop-up closes on Esc');
        assert.equal(await eqAdvanced(chain).evaluate(node => node === document.activeElement), true, 'focus back on ADV');
      }
    }
    await page.locator('#ui2SlimToggle').click();
    // A change made in the pop-up reaches the studio: the patch is marked as changed.
    const patchChanged = () => page.locator('.ss-shell-patch__dirty').evaluate(node => !node.hidden);
    assert.equal(await patchChanged(), false, 'the starting patch is unchanged');
    // E9: a band's name above the gain faders is a hold button. Space held shows it pressed, letting go ends it,
    // and a Listen marks nothing as changed. The names stay in line with the other sections' fader names.
    for (const chain of ['synth', 'drums']) {
      const name = page.locator('.ss-fx-band--' + chain + ' .ss-fx-sec--eq button.ss-eq__band--name[data-band="mid"]');
      await name.focus();
      await page.keyboard.down('Space');
      assert.equal(await name.getAttribute('aria-pressed'), 'true', chain + ' MID is held');
      await page.keyboard.up('Space');
      assert.equal(await name.getAttribute('aria-pressed'), 'false', chain + ' MID is let go');
      const tops = await page.evaluate(key => {
        const top = selector => Math.round(document.querySelector('.ss-fx-band--' + key + ' ' + selector).getBoundingClientRect().top);
        return [top('.ss-fx-sec--eq .ss-fader__slot'), top('.ss-fx-sec--delay .ss-fader__slot')];
      }, chain);
      assert.equal(tops[0], tops[1], chain + ' EQ faders are level with the Delay faders');
    }
    assert.equal(await patchChanged(), false, 'a Listen marks nothing as changed');
    // E10: the pop-up's FIT tab shows in place of the band groups, inside the app's viewport, and looking at it
    // (which listens, when the engine runs) marks nothing as changed. Closing it and opening again shows BANDS.
    for (const chain of ['synth', 'drums']) {
      await eqAdvanced(chain).click();
      await page.locator('.ss-pop [role="tab"][data-tab="fit"]').click();
      const fit = await page.evaluate(() => {
        const pop = document.querySelector('.ss-pop'), box = pop.getBoundingClientRect(), main = document.querySelector('main').getBoundingClientRect();
        const shown = selector => { const node = pop.querySelector(selector); return Boolean(node) && !node.hidden && node.getBoundingClientRect().height > 0; };
        return { inside: box.left >= main.left && box.right <= main.right && box.top >= main.top && box.bottom <= main.bottom,
          fit: shown('.ss-eq-fit'), bands: shown('.ss-eq-adv__bands'), curve: shown('canvas.ss-eq__curve--large'),
          actions: pop.querySelectorAll('.ss-eq-fit__actions button:not([hidden])').length };
      });
      assert.deepEqual(fit, { inside: true, fit: true, bands: false, curve: true, actions: 3 }, chain + ' EQ pop-up, FIT tab');
      await page.keyboard.press('Escape');
      await eqAdvanced(chain).click();
      assert.equal(await page.locator('.ss-pop .ss-eq-adv__bands').isVisible(), true, chain + ' EQ pop-up opens on BANDS again');
      await page.keyboard.press('Escape');
    }
    assert.equal(await patchChanged(), false, 'the FIT tab marks nothing as changed');
    await eqAdvanced('synth').click();
    await page.evaluate(() => {
      const input = document.getElementById('fxEqMidFreq');
      if (!input.closest('.ss-pop')) throw new Error('fxEqMidFreq is not in the pop-up');
      input.value = '2000';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(await patchChanged(), true, 'Mid Hz in the pop-up marks the patch as changed');
    // The pop-up's Gain is a second fader on the panel's control: moving it moves the real one.
    const gains = await page.evaluate(() => {
      const twin = document.querySelector('.ss-pop .ss-eq-adv__bands .ss-fader input[type=range]:not([id])');
      twin.value = '-6';
      twin.dispatchEvent(new Event('input', { bubbles: true }));
      twin.dispatchEvent(new Event('change', { bubbles: true }));
      return [twin.value, document.getElementById('fxEqLowGain').value].map(Number);
    });
    assert.deepEqual(gains, [-6, -6], 'Low Gain in the pop-up moves Low on the panel');
    // The large curve's dots are handles: the Mid dot (2000 Hz, 0 dB) dragged up and to the right.
    const curveBox = await page.locator('.ss-pop canvas.ss-eq__curve--large').boundingBox();
    const eqX = hz => curveBox.x + curveBox.width * Math.log10(hz / 20) / 3, eqY = db => curveBox.y + curveBox.height * (15 - db) / 30;
    await page.mouse.move(eqX(2000), eqY(0));
    await page.mouse.down();
    await page.mouse.move(eqX(3000), eqY(3), { steps: 4 });
    await page.mouse.move(eqX(4000), eqY(6), { steps: 4 });
    await page.mouse.up();
    const [midHz, midDb] = await page.evaluate(() => ['fxEqMidFreq', 'fxEqMidGain'].map(id => Number(document.getElementById(id).value)));
    assert.ok(Math.abs(midHz - 4000) < 100 && Math.abs(midDb - 6) <= 0.5, 'the Mid dot was dragged to ' + midHz + ' Hz, ' + midDb + ' dB');
    await page.keyboard.press('Escape');
    await page.locator('#tabVoice').click();
    // U11: the redesigned interface only. LFOs are part of SYNTH; there is no LFOs tab.
    assert.equal(await page.locator('#tabLfos').count(), 0);
    await page.locator('#tabPlay').click();
    assert.equal(await page.locator('#tabPlay').getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#playPanel').isVisible(), true);
    assert.equal(await page.locator('#voicePanel').isVisible(), false);
    assert.equal(await page.locator('#keyboard').isVisible(), true);
    await page.locator('#tabVoice').click();
    assert.equal(await page.locator('#voicePanel').isVisible(), true);
    assert.equal(await page.locator('#playPanel').isVisible(), false);
    assert.ok(await page.locator('#voicePanel').getByText('LFO 1', { exact: true }).first().isVisible(), 'LFOs show on SYNTH');
    await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12,
      null,{timeout:20000});
    assert.equal(await page.locator('#keyboard').isVisible(), true);
    await page.locator('#keyboardToggle').click();
    await page.waitForFunction(()=>document.getElementById('keyboard')?.hidden===true,null,{timeout:10000});
    assert.equal(await page.locator('#keyboardToggle').getAttribute('aria-expanded'), 'false');
    await page.locator('#keyboardToggle').click();
    await page.waitForFunction(()=>document.getElementById('keyboard')?.hidden===false,null,{timeout:10000});
    assert.equal(await page.locator('#keyboardToggle').getAttribute('aria-expanded'), 'true');
    // DRUMS (S2, S3): lane levels in the lane heads; one column per drum SID with its controls.
    await page.locator('#tabDrum').click();
    assert.equal(await page.locator('#drumGrid .ss-drums-lanename .ss-fader--h').count(), 4, 'a level fader in each lane head');
    const drumColumns = () => page.evaluate(() => [...document.querySelectorAll('.ss-dsid')].map(column => ({
      bus: column.dataset.drumBus,
      readouts: column.querySelectorAll('.ss-dsid__ros .ss-readout').length,
      lfo: column.querySelectorAll('.ss-dsid__ros .ss-dsid__lfo').length,
      model: column.querySelectorAll('.ss-dsid__model .ss-readout').length,
      waves: column.querySelectorAll('.ss-dsid__wave').length,
      faders: column.querySelectorAll('.ss-dsid__groups .ss-fader').length,
      width: Math.round(column.getBoundingClientRect().width)
    })));
    const columnsBefore = await drumColumns();
    // Model sits under the Output faders, not in the top row (#468, the column without Boost).
    assert.deepEqual(columnsBefore.map(c => [c.bus, c.readouts, c.lfo, c.model, c.waves, c.faders]),
      [['0', 2, 1, 1, 5, 11], ['1', 2, 1, 1, 5, 11], ['2', 2, 1, 1, 5, 11]], 'Sound, Pitch and the LFO pair in the top row, Model under Output, four waves and Steps, and A D S R · PW Depth Rate · Cut Res · Vol Pan per SID');
    assert.equal(await page.locator('.ss-dsid .ss-meter, .ss-dsid .ss-drums-ms, .ss-dsid .ss-led').count(), 0, 'no meter, M/S or On in the drum SID columns');
    const snareCutoff = page.locator('.ss-dsid[data-drum-bus="1"] input[data-filter="cutoff"]');
    const cutoffBefore = Number(await snareCutoff.inputValue());
    await snareCutoff.focus();
    await page.keyboard.press('ArrowUp');
    assert.ok(Number(await snareCutoff.inputValue()) > cutoffBefore, 'the SID 5 cutoff fader moves its v1 input');
    const hatSound = () => page.locator('.ss-dsid[data-drum-bus="2"] .ss-dsid__field--sound .ss-readout').innerText();
    const closedSound = await hatSound();
    await page.locator('.ss-dsid[data-drum-bus="2"] .ss-dsid__tab[data-hat="oh"]').click();
    await page.waitForFunction(() => document.querySelector('.ss-dsid[data-drum-bus="2"] .ss-dsid__tab[data-hat="oh"]')?.getAttribute('aria-pressed') === 'true');
    assert.notEqual(await hatSound(), closedSound, 'the SID 6 tabs show the open hat\'s sound');
    const columnsAfter = await drumColumns();
    assert.deepEqual(columnsAfter, columnsBefore.map(c => ({ ...c })), 'no duplicates and no width change after a rebuild');
    await page.locator('.ss-dsid[data-drum-bus="2"] .ss-dsid__tab[data-hat="ch"]').click();
    // S4: each chip opens its panel over the page; Esc closes it and focus returns to the chip.
    const drumSheet = () => page.evaluate(() => { const s = document.querySelector('#drumPanel .ss-dsheet'); return { open: !s.hidden, kind: s.dataset.kind }; });
    // Pitch opens the SYNTH page's pitch sheet (its own instance on DRUMS, SID 4–6 tabs, offset slider).
    const drumPitch = () => page.evaluate(() => { const s = document.querySelector('#drumPanel .ss-pitchsheet'); return { open: !s.hidden, tab: [...s.querySelectorAll('[role=tab]')].findIndex(t => t.getAttribute('aria-selected') === 'true') }; });
    const penvChip = page.locator('.ss-dsid[data-drum-bus="1"] .ss-dsid__open--penv');
    await penvChip.click();
    assert.deepEqual(await drumPitch(), { open: true, tab: 1 }, 'Pitch opens the pitch sheet on SID 5');
    assert.equal(await page.locator('#drumPanel .ss-pitchsheet__pane:not([hidden]) .ss-pitchsheet__offset .ss-fader').count(), 1, 'the pitch offset slider is in the sheet');
    await page.keyboard.press('Escape');
    assert.equal((await drumPitch()).open, false, 'the pitch sheet closes on Esc');
    assert.equal(await penvChip.evaluate(node => node === document.activeElement), true, 'focus back on the Pitch button');
    for (const [kind, bus] of [['steps', 0], ['lfo', 2]]) {
      const chipButton = page.locator('.ss-dsid[data-drum-bus="' + bus + '"] ' + (kind === 'steps' ? '.ss-dsid__steps' : '[data-chip="' + kind + '"]'));
      await chipButton.click();
      assert.deepEqual(await drumSheet(), { open: true, kind }, kind + ' panel opens');
      await page.keyboard.press('Escape');
      assert.equal((await drumSheet()).open, false, kind + ' panel closes on Esc');
      assert.equal(await chipButton.evaluate(node => node === document.activeElement), true, 'focus back on the ' + kind + ' chip');
    }
    assert.equal(await page.evaluate(() => document.querySelector('#drumPanel .ss-dsheet #drumLfoControls fieldset')?.dataset.sid), '6', 'the LFO panel shows SID 6');
    // Wave steps: On in the pop-up lights the column's Steps segment and survives a card rebuild.
    await page.locator('.ss-dsid[data-drum-bus="0"] .ss-dsid__steps').click();
    assert.equal(await page.locator('#drumPanel .ss-dsheet .drum-step').count(), 8, 'eight step columns');
    assert.equal(await page.locator('#drumPanel .ss-dsheet .drum-step .ss-fader').count(), 16, 'Pitch and PW sliders per step');
    await page.locator('#drumPanel .ss-dsheet .drum-steps-on').click();
    assert.equal(await page.locator('.ss-dsid[data-drum-bus="0"] .ss-dsid__steps').getAttribute('data-on'), 'true', 'Steps lights when on');
    await page.locator('#drumPanel .ss-dsheet .drum-steps-on').click();
    await page.keyboard.press('Escape');
    await page.locator('#tabVoice').click();
    // SYNTH: Step (the last wave segment) opens the same steps pop-up for its SID and lights.
    const synthStep = page.locator('.ss-synth-group[data-engine="1"] .ss-synth-step');
    await synthStep.click();
    const synthSheet = page.locator('#voicePanel .ss-dsheet');
    assert.equal(await synthSheet.isVisible(), true, 'SYNTH steps pop-up opens');
    assert.equal(await synthSheet.locator('.drum-step').count(), 8, 'SYNTH: eight step columns');
    await synthSheet.locator('.drum-steps-on').click();
    assert.equal(await synthStep.getAttribute('data-on'), 'true', 'SYNTH Step lights when on');
    await synthSheet.locator('.drum-steps-on').click();
    assert.equal(await synthStep.getAttribute('data-on'), 'false', 'SYNTH Step goes dark when off');
    await page.keyboard.press('Escape');
    assert.equal(await synthSheet.isVisible(), false, 'SYNTH steps pop-up closes on Esc');
    assert.equal(await synthStep.evaluate(node => node === document.activeElement), true, 'focus back on Step');
    // The engine must actually finish initialization, not merely display its UI.
    const waitReady = async (model, timeout = 25000) => {
      await page.waitForFunction(expected => {
        const led = document.querySelector('#sidLed')?.dataset.state;
        return (led === 'on' || led === 'ready') && globalThis.__project6581Test?.sidModel() === expected;
      }, model, { timeout });
      const state = await page.locator('#sidLed').getAttribute('data-state');
      const status = await page.locator('#sidEngineStatus').textContent();
      const activation = state === 'on' ? 'running' : 'suspended';
      console.log(engine + ' SID ' + model + ': activation=' + activation + '; ' + status);
      assert.ok(['on', 'ready'].includes(state), 'SID failed to initialize: ' + status);
    };
    await waitReady(6581);
    // Step 3 probe: pure sequencing modules load as ES modules in the AudioWorklet.
    const timing = () => page.evaluate(() => globalThis.__project6581Test.audioTiming());
    await page.waitForFunction(() => globalThis.__project6581Test.audioTiming().sequencerModules, null, { timeout: 10000 });
    const support = (await timing()).sequencerModules;
    console.log(engine + ' worklet sequencer modules: ' + JSON.stringify(support));
    assert.equal(support.available, true, 'sequencer modules load in the worklet');
    assert.equal(support.selfTest?.ok, true, 'sequencer self-test passes');
    // Mirror and shadow reports are requested only while Audio timing is open.
    await page.evaluate(() => { document.getElementById('audioTimingDetails').open = true; });
    // The first report (the reset) is immediate; the full state follows within ~250 ms.
    const mirrorComplete = m => m?.state === 'in-sync' && m.summary?.transport === true && m.summary.voices === 3
      && m.summary.drumLanes === 4 && m.summary.drumBuses === 3 && m.summary.instrument === true;
    await page.waitForFunction('(' + mirrorComplete + ')(globalThis.__project6581Test.audioTiming().sequencerMirror)', null, { timeout: 10000 });
    console.log(engine + ' worklet sequencer mirror: ' + JSON.stringify((await timing()).sequencerMirror?.summary));
    // The audio clock runs the drums and both arps, with no setting for it (agents/root-arp-worklet-plan.md).
    assert.equal((await timing()).workletDrumTiming?.active, true, 'the audio clock can play the drums');
    await page.evaluate(() => document.getElementById('drumSeqRun').click());
    await page.waitForFunction(() => {
      const t = globalThis.__project6581Test.audioTiming();
      return t.workletDrumTiming?.playing === true && t.drumShadow?.workletHits >= 16 && t.drumShadow.compared >= 16;
    }, null, { timeout: 15000 });
    await page.evaluate(() => document.getElementById('drumSeqStop').click());
    const workletShadow = (await timing()).drumShadow;
    console.log(engine + ' worklet drums: ' + JSON.stringify(workletShadow));
    assert.deepEqual(Object.keys(workletShadow.workletSkipped ?? {}), [], 'the worklet skipped no drum hits');
    assert.equal(workletShadow.hitsMatch, workletShadow.compared, 'worklet drum hits differ from the page');
    // Step G5a: the worklet steps the Game Arp's sequence and writes its notes.
    await page.evaluate(() => document.getElementById('seqRun').click());
    await page.waitForFunction(() => {
      const arp = globalThis.__project6581Test.audioTiming().workletGameArp;
      return arp?.playing === true && arp.steps >= 16 && arp.notes >= 16;
    }, null, { timeout: 15000 });
    await page.evaluate(() => document.getElementById('seqStop').click());
    const { workletGameArp, noteController } = await timing();
    console.log(engine + ' worklet Game Arp: ' + JSON.stringify(workletGameArp));
    assert.equal(workletGameArp.error, null, 'the worklet Game Arp reported an error');
    assert.equal(noteController.active, true, 'the worklet writes the notes');
    assert.equal(noteController.errors ?? 0, 0, 'the worklet note controller reported errors');
    // Step G5b: Root Arp alone plays on the audio clock, and nothing is left sounding.
    const rootArp = await playRootArpAlone(page);
    console.log(engine + ' Root Arp alone: ' + rootArp.ons.length + ' note-ons');
    assert.ok(rootArp.ons.every(note => note.player === 'worklet'), 'the audio clock plays the Root Arp alone');
    assert.equal(rootArp.offs.length, rootArp.ons.length, 'every Root Arp note is released');
    assert.equal((await timing()).workletGameArp.error, null, 'the Root Arp run reported an error');
    // A scale change leaves a latched arp and the drums playing.
    await checkScaleChangeKeepsPlaying(page);
    // FX, chain EQ (agents/fx-eq-plan.md, E8): with the engine running, the EQ curves show the spectrum of what
    // plays, and they draw only while FX is on screen. The drawing work is counted as Diagnostics counts it. The
    // module is imported at the address the app loaded it from (a stamped build has its build id in it), so it
    // is the app's copy and not a second one.
    const eqDrawings = () => page.evaluate(async () => {
      const address = performance.getEntriesByType('resource').map(entry => entry.name).find(name => name.includes('/src/live-output-telemetry.js'));
      if (!address) throw new Error('live-output-telemetry.js is not among the loaded resources');
      const telemetry = await import(address), stats = telemetry.beginVisualMeasurement();
      for (let frames = 0; frames < 12; frames++) await new Promise(requestAnimationFrame);
      telemetry.endVisualMeasurement();
      return stats.eqView?.calls ?? 0;
    });
    const tabBeforeEq = await page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]').id);
    await page.locator('#tabFx').click();
    assert.ok(await eqDrawings() > 0, 'the EQ spectrum draws while FX is on screen');
    const drumsCurve = '.ss-fx-band--drums .ss-eq__curve--mini';
    const quietCurve = await page.locator(drumsCurve).evaluate(canvas => canvas.toDataURL());
    await page.evaluate(() => document.getElementById('drumSeqRun').click());
    await page.waitForFunction(([selector, quiet]) => document.querySelector(selector).toDataURL() !== quiet, [drumsCurve, quietCurve], { timeout: 10000 });
    // While FX is open, the playing drums change nothing on the hidden SYNTH page. The master meter, which is
    // always in view, is the clock: 20 of its changes are about a second of playing.
    const hiddenChanges = await page.evaluate(() => new Promise(resolve => {
      let hidden = 0, visible = 0;
      const watched = { subtree: true, attributes: true, childList: true, characterData: true };
      const synth = new MutationObserver(changes => { hidden += changes.length; });
      const master = new MutationObserver(() => {
        if (++visible < 20) return;
        synth.disconnect(); master.disconnect(); resolve(hidden);
      });
      synth.observe(document.getElementById('voicePanel'), watched);
      master.observe(document.querySelector('.ss-shell-meter'), watched);
    }));
    assert.equal(hiddenChanges, 0, 'SYNTH is not redrawn while FX is open');
    await page.evaluate(() => document.getElementById('drumSeqStop').click());
    await page.locator('#tabVoice').click();
    assert.equal(await eqDrawings(), 0, 'the EQ spectrum stops when FX is left');
    await page.locator('#' + tabBeforeEq).click();
    const initialWasmFetches = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(entry => entry.name.includes('/dist/residfp.wasm')).length);
    assert.equal(initialWasmFetches, 1, 'initial SID startup must fetch WASM once');
    const timings = { to8580: [], to6581: [], preset8580: [] };
    const wasmFetches = async () => page.evaluate(() => performance.getEntriesByType('resource')
      .filter(entry => entry.name.includes('/dist/residfp.wasm')).length);
    // Exercise the model-switch lifecycle that historically stalled in Safari.
    // This measures engine readiness, not physical speaker latency.
    const engineModelSelect = () => page.locator('[data-engine="0"] select[data-prop="model"]');
    const switchModel = async model => {
      const wasmBefore = await wasmFetches();
      console.log(engine + ' switching SID to ' + model + '; WASM fetches before=' + wasmBefore);
      const started = Date.now();
      // The native select is skinned (hidden) in the redesigned interface: set it the way its picker does.
      await engineModelSelect().evaluate((select, value) => {
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }, String(model));
      try {
        await page.waitForFunction(expected => {
          const led = document.querySelector('#sidLed')?.dataset.state;
          const selected = document.querySelector('[data-engine="0"] select[data-prop="model"]')?.value;
          return (led === 'on' || led === 'ready') &&
            globalThis.__project6581Test?.sidModel() === expected &&
            selected === String(expected);
        }, model, { timeout: 25000 });
      } catch (error) {
        if (!page.isClosed()) {
          const snapshot = await page.evaluate(() => ({
            status: document.querySelector('#sidEngineStatus')?.textContent,
            led: document.querySelector('#sidLed')?.dataset.state,
            selectedModel: document.querySelector('[data-engine="0"] select[data-prop="model"]')?.value,
            spinnerHidden: document.querySelector('#sidSpinner')?.hidden,
            timingReport: document.querySelector('#audioTimingDetails')?.textContent?.slice(0, 3000)
          })).catch(e => ({ snapshotError: e.message }));
          console.error(engine + ' stalled SID switch ' + model + ': ' + JSON.stringify(snapshot));
        }
        throw error;
      }
      await waitReady(model);
      const elapsed = Date.now() - started;
      const wasmAfter = await wasmFetches();
      console.log(engine + ' SID ' + model + ' additional WASM resource fetches: ' + (wasmAfter - wasmBefore));
      assert.equal(wasmAfter - wasmBefore, 0, 'SID model switch must reuse cached WASM');
      timings[model === 8580 ? 'to8580' : 'to6581'].push(elapsed);
      console.log(engine + ' SID ' + model + ' model switch ready in ' + elapsed + ' ms');
      assert.equal(await engineModelSelect().inputValue(), String(model));
    };
    await switchModel(8580);
    await switchModel(6581);
    // Create a valid v5 user preset using the application's own schema.
    // Exercise the actual preset picker, rather than only changing #chip.
    await page.evaluate(async () => {
      const { defaultPresetSettings } = await import('./src/preset-library.js');
      const settings = defaultPresetSettings();
      settings.sound.engines[0].model = 8580;
      localStorage.setItem('project6581.user-presets.v5', JSON.stringify({
        version: 5, presets: [{ id: 'smoke-8580', name: 'Smoke 8580', settings }]
      }));
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitReady(6581);
    await page.locator('#presetOpen').click();
    const preset = page.locator('#userPresetList button[data-id="smoke-8580"]');
    await preset.waitFor();
    const presetStarted = Date.now();
    await preset.click();
    await page.waitForFunction(() => {
      return document.querySelector('[data-engine="0"] select[data-prop="model"]')?.value === '8580'
        && (document.querySelector('#sidLed')?.dataset.state === 'on'
          || document.querySelector('#sidLed')?.dataset.state === 'ready')
        && globalThis.__project6581Test?.sidModel() === 8580
        && document.querySelector('#presetDialog')?.open === false;
    }, null, { timeout: 25000 });
    const presetElapsed = Date.now() - presetStarted;
    timings.preset8580.push(presetElapsed);
    console.log(engine + ' 8580 user preset loaded in ' + presetElapsed + ' ms');
    await waitReady(8580);
    assert.equal(await engineModelSelect().inputValue(), '8580');
    // Switching back must still recover the original engine.
    await switchModel(6581);
    // Repeat both directions to reveal cold-start effects and intermittent stalls.
    for (let repetition = 0; repetition < 2; repetition++) {
      await switchModel(8580);
      await switchModel(6581);
    }
    // Threaded render, saved as on: the page is isolated (scripts/serve-isolated.mjs), so the render workers
    // use shared memory, and what they render is heard.
    await page.evaluate(() => localStorage.setItem('project6581.threaded-render', JSON.stringify({ enabled: true, workers: 3, leadBlocks: 8 })));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitReady(6581);
    const threaded = () => page.evaluate(() => globalThis.__project6581Test.threadedRender());
    assert.equal((await threaded()).info?.transport, 'shared', 'the render workers use shared memory');
    // Run at once, with no wait for the worklet to have the sequence: that was silent before 0.196.1.
    await page.evaluate(() => document.getElementById('drumSeqRun').click());
    await page.waitForFunction(() => globalThis.__project6581Test.threadedRender().stats?.blocks >= 1000, null, { timeout: 20000 });
    const threadedPeak = await page.evaluate(async () => {
      const { bytes } = await globalThis.__project6581Test.capturePcmWav(1500);
      const wavHeaderBytes = 44;
      return new Int16Array(bytes.slice(wavHeaderBytes).buffer).reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    });
    console.log(engine + ' threaded render: ' + JSON.stringify(await threaded()) + '; peak ' + threadedPeak);
    assert.ok(threadedPeak > 1000, 'the drums are heard through the render workers');
    await page.evaluate(() => document.getElementById('drumSeqStop').click());
    // Loading sheet on a restart (agents/loading-sheet-plan.md, step 3): it covers Preferences, Esc closes neither,
    // and afterwards Preferences is as it was.
    await page.evaluate(() => document.getElementById('preferencesOpen').click());
    const threadedSwitch = page.locator('#threadedRenderPref');
    const sheetOpen = open => page.waitForFunction(expected => document.getElementById('loadingSheet').open === expected, open, { timeout: 30000 });
    for (const on of [false, true]) {
      await threadedSwitch.focus();
      await page.keyboard.press('Space');
      await sheetOpen(true);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      const during = await page.evaluate(() => {
        const box = document.getElementById('threadedRenderPref').getBoundingClientRect();
        return { sheet: document.getElementById('loadingSheet').open, preferences: document.getElementById('preferencesDialog').open,
          covered: Boolean(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('#loadingSheet')) };
      });
      assert.deepEqual(during, { sheet: true, preferences: true, covered: true }, 'the loading sheet covers Preferences');
      await sheetOpen(false);
      const after = await page.evaluate(() => ({ preferences: document.getElementById('preferencesDialog').open,
        checked: document.getElementById('threadedRenderPref').checked, focus: document.activeElement?.id,
        ready: globalThis.__project6581Test.ready(), threaded: Boolean(globalThis.__project6581Test.threadedRender().info) }));
      assert.deepEqual(after, { preferences: true, checked: on, focus: 'threadedRenderPref', ready: true, threaded: on });
    }
    const sheetLines = await page.evaluate(() => globalThis.__project6581Test.exportStudioTrace().entries.filter(entry => entry.type === 'loading-sheet'));
    assert.deepEqual(sheetLines.map(line => [line.reason, line.end]), [['page-load', 'ready'], ['restart', 'ready'], ['restart', 'ready']]);
    console.log(engine + ' loading sheet: ' + JSON.stringify(sheetLines.map(line => [line.reason, line.shownMs])));
    await page.evaluate(() => { document.getElementById('preferencesDialog').close(); document.getElementById('drumSeqRun').click(); });
    const restartedPeak = await page.evaluate(async () => {
      const { bytes } = await globalThis.__project6581Test.capturePcmWav(1500);
      const wavHeaderBytes = 44;
      return new Int16Array(bytes.slice(wavHeaderBytes).buffer).reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    });
    assert.ok(restartedPeak > 1000, 'the drums are heard after the restart');
    await page.evaluate(() => document.getElementById('drumSeqStop').click());
    const summary = Object.fromEntries(Object.entries(timings).map(([operation, values]) => [
      operation, {
        count: values.length,
        minMs: Math.min(...values),
        medianMs: [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)],
        maxMs: Math.max(...values),
        samplesMs: values
      }
    ]));
    console.log('SID_TIMING_SUMMARY ' + JSON.stringify({ browser: engine, ...summary }));
    assert.equal(errors.length, 0, 'Unexpected JavaScript errors: ' + errors.join('; '));
    await context.close();
    await checkWithoutSequencerModules(browser, engine);
    await checkPreviewDuringStart(browser, engine);
    console.log('PASS ' + engine + ': tabs, visibility, keyboard toggle');
  } catch (error) {
    failures++;
    console.error('FAIL ' + engine, error);
  } finally {
    await browser.close();
  }
}
if (failures) process.exitCode = 1;
