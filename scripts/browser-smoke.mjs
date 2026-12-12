// Optional integration smoke. Run via workflow_dispatch, not the fast Node suite.
import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';

const engines = process.env.BROWSER === 'both' || !process.env.BROWSER
  ? ['chromium', 'webkit'] : [process.env.BROWSER];
const url = 'http://127.0.0.1:8765/';
let failures = 0;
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
    // U11: the redesigned interface only. LFOs are part of SYNTH; there is no LFOs tab.
    assert.equal(await page.locator('html').getAttribute('data-ui'), '2');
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
      waves: column.querySelectorAll('.ss-dsid__wave').length,
      faders: column.querySelectorAll('.ss-dsid__groups .ss-fader').length,
      width: Math.round(column.getBoundingClientRect().width)
    })));
    const columnsBefore = await drumColumns();
    assert.deepEqual(columnsBefore.map(c => [c.bus, c.readouts, c.waves, c.faders]),
      [['0', 4, 4, 8], ['1', 4, 4, 8], ['2', 4, 4, 8]], 'readouts, waves and A D S R · Cut Res · Vol Pan per SID');
    assert.equal(await page.locator('.ss-dsid .ss-meter, .ss-dsid .ss-drums-ms, .ss-dsid .ss-led').count(), 0, 'no meter, M/S or On in the drum SID columns');
    const snareCutoff = page.locator('.ss-dsid[data-drum-bus="1"] input[data-filter="cutoff"]');
    const cutoffBefore = Number(await snareCutoff.inputValue());
    await snareCutoff.focus();
    await page.keyboard.press('ArrowUp');
    assert.ok(Number(await snareCutoff.inputValue()) > cutoffBefore, 'the SID 5 cutoff fader moves its v1 input');
    const hatSound = () => page.locator('.ss-dsid[data-drum-bus="2"] .ss-dsid__field--sound .ss-readout').innerText();
    const closedSound = await hatSound();
    await page.locator('.ss-dsid[data-drum-bus="2"] .ss-pill__opt[data-hat="oh"]').click();
    await page.waitForFunction(() => document.querySelector('.ss-dsid[data-drum-bus="2"] .ss-pill__opt[data-hat="oh"]')?.getAttribute('aria-pressed') === 'true');
    assert.notEqual(await hatSound(), closedSound, 'the SID 6 pill shows the open hat\'s sound');
    const columnsAfter = await drumColumns();
    assert.deepEqual(columnsAfter, columnsBefore.map(c => ({ ...c })), 'no duplicates and no width change after a rebuild');
    await page.locator('.ss-dsid[data-drum-bus="2"] .ss-pill__opt[data-hat="ch"]').click();
    // S4: each chip opens its panel over the page; Esc closes it and focus returns to the chip.
    const drumSheet = () => page.evaluate(() => { const s = document.querySelector('.ss-dsheet'); return { open: !s.hidden, kind: s.dataset.kind }; });
    // P.Env opens the SYNTH page's pitch sheet (its own instance on DRUMS, SID 4–6 tabs).
    const drumPitch = () => page.evaluate(() => { const s = document.querySelector('#drumPanel .ss-pitchsheet'); return { open: !s.hidden, tab: s.querySelector('[role=tab][aria-selected=true]')?.textContent }; });
    const penvChip = page.locator('.ss-dsid[data-drum-bus="1"] .ss-dsid__chip--penv');
    await penvChip.click();
    assert.deepEqual(await drumPitch(), { open: true, tab: 'SID 5 Snare' }, 'P.Env opens the pitch sheet on SID 5');
    await page.keyboard.press('Escape');
    assert.equal((await drumPitch()).open, false, 'the pitch sheet closes on Esc');
    assert.equal(await penvChip.evaluate(node => node === document.activeElement), true, 'focus back on the P.Env chip');
    for (const [kind, bus] of [['lfo', 2]]) {
      const chipButton = page.locator('.ss-dsid[data-drum-bus="' + bus + '"] .ss-dsid__chip--' + kind);
      await chipButton.click();
      assert.deepEqual(await drumSheet(), { open: true, kind }, kind + ' panel opens');
      await page.keyboard.press('Escape');
      assert.equal((await drumSheet()).open, false, kind + ' panel closes on Esc');
      assert.equal(await chipButton.evaluate(node => node === document.activeElement), true, 'focus back on the ' + kind + ' chip');
    }
    assert.equal(await page.evaluate(() => document.querySelector('.ss-dsheet #drumLfoControls fieldset')?.dataset.sid), '6', 'the LFO panel shows SID 6');
    await page.locator('#tabVoice').click();
    // The engine must actually finish initialization, not merely display its UI.
    const waitReady = async (model, timeout = 25000) => {
      await page.waitForFunction(expected => {
        const status = document.querySelector('#sidEngineStatus')?.textContent || '';
        const led = document.querySelector('#sidLed')?.dataset.state;
        return (led === 'on' || led === 'ready') &&
          (status.includes(String(expected)) || status.includes('SID ready'));
      }, model, { timeout });
      const state = await page.locator('#sidLed').getAttribute('data-state');
      const status = await page.locator('#sidEngineStatus').textContent();
      const activation = state === 'on' ? 'running' : 'suspended';
      console.log(engine + ' SID ' + model + ': activation=' + activation + '; ' + status);
      assert.ok(['on', 'ready'].includes(state), 'SID failed to initialize: ' + status);
    };
    await waitReady(6581);
    // Step 3 probe: pure sequencing modules load as ES modules in the AudioWorklet.
    await page.waitForFunction(() => /Worklet sequencer modules: (?!not reported)/
      .test(document.querySelector('#audioTimingSummary')?.textContent || ''), null, { timeout: 10000 });
    const sequencerLine = (await page.locator('#audioTimingSummary').textContent())
      .split('\n').find(line => line.startsWith('Worklet sequencer modules:'));
    console.log(engine + ' ' + sequencerLine);
    assert.equal(sequencerLine, 'Worklet sequencer modules: ready (self-test passed)');
    // Mirror and shadow lines redraw only while Audio timing is open.
    await page.evaluate(() => { document.getElementById('audioTimingDetails').open = true; });
    // The first report (the reset) is immediate; the full state follows within ~250 ms.
    await page.waitForFunction(() => /Worklet sequencer mirror: revision \d+, in sync · transport ✓ · voices 3\/3 · drum lanes 4\/4 · drum buses 3\/3 · allocation ✓/
      .test(document.querySelector('#audioTimingSummary')?.textContent || ''), null, { timeout: 10000 });
    const mirrorLine = (await page.locator('#audioTimingSummary').textContent())
      .split('\n').find(line => line.startsWith('Worklet sequencer mirror:'));
    console.log(engine + ' ' + mirrorLine);
    assert.match(mirrorLine, /voices 3\/3 · drum lanes 4\/4 · drum buses 3\/3 · allocation ✓/);
    // Step 3c-3: worklet drum timing is on by default; first run the page timer path (setting off).
    const setWorkletDrums = on => page.evaluate(value => {
      const input = document.getElementById('workletDrumTiming');
      input.checked = value;
      input.dispatchEvent(new Event('change'));
    }, on);
    assert.equal(await page.locator('#workletDrumTiming').isChecked(), true, 'worklet drum timing is on by default');
    await setWorkletDrums(false);
    // Step 3b: run the drum preview and let the worklet shadow clock compare at least 16 steps.
    await page.evaluate(() => document.getElementById('drumSeqRun').click());
    await page.waitForFunction(() => {
      const match = /Drum shadow clock: (\d+) steps/.exec(document.querySelector('#audioTimingSummary')?.textContent || '');
      return match && Number(match[1]) >= 16;
    }, null, { timeout: 15000 });
    await page.evaluate(() => document.getElementById('drumSeqStop').click());
    const shadowLine = (await page.locator('#audioTimingSummary').textContent())
      .split('\n').find(line => line.startsWith('Drum shadow clock:'));
    console.log(engine + ' ' + shadowLine);
    const [, compared, matched] = /(\d+) steps · hits match (\d+)\//.exec(shadowLine);
    assert.equal(matched, compared, 'worklet shadow hits differ from the page');
    // Step 3c-2: Prefs → Worklet drum timing on; the worklet plays the preview.
    await setWorkletDrums(true);
    assert.match(await page.locator('#workletDrumTimingStatus').textContent(), /^On: the audio engine plays the drums/);
    await page.evaluate(() => document.getElementById('drumSeqRun').click());
    await page.waitForFunction(() => {
      const text = document.querySelector('#audioTimingSummary')?.textContent || '';
      const match = /worklet played (\d+) hits/.exec(text);
      return text.includes('Drum timing: worklet plays the drums') && match && Number(match[1]) >= 16;
    }, null, { timeout: 15000 });
    await page.evaluate(() => document.getElementById('drumSeqStop').click());
    const workletLine = (await page.locator('#audioTimingSummary').textContent())
      .split('\n').find(line => line.startsWith('Drum shadow clock:'));
    console.log(engine + ' ' + workletLine);
    assert.doesNotMatch(workletLine, /worklet skipped/);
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
          const status = document.querySelector('#sidEngineStatus')?.textContent || '';
          const led = document.querySelector('#sidLed')?.dataset.state;
          const selected = document.querySelector('[data-engine="0"] select[data-prop="model"]')?.value;
          return (led === 'on' || led === 'ready') &&
            status.includes(String(expected)) &&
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
      const status = document.querySelector('#sidEngineStatus')?.textContent || '';
      return document.querySelector('[data-engine="0"] select[data-prop="model"]')?.value === '8580'
        && (document.querySelector('#sidLed')?.dataset.state === 'on'
          || document.querySelector('#sidLed')?.dataset.state === 'ready')
        && status.includes('8580')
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
    console.log('PASS ' + engine + ': tabs, visibility, keyboard toggle');
    await context.close();
  } catch (error) {
    failures++;
    console.error('FAIL ' + engine, error);
  } finally {
    await browser.close();
  }
}
if (failures) process.exitCode = 1;
