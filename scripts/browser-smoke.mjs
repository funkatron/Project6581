// Optional integration smoke. Run via workflow_dispatch, not the fast Node suite.
import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';

const engines = process.env.BROWSER === 'both' || !process.env.BROWSER
  ? ['chromium', 'webkit'] : [process.env.BROWSER];
// U10: v2 is the default; this smoke still covers the classic panels until U11 removes them.
const url = 'http://127.0.0.1:8765/?ui=1';
let failures = 0;
for (const engine of engines) {
  if (!({ chromium, webkit })[engine]) throw new Error('Unsupported browser: ' + engine);
  const browser = await ({ chromium, webkit })[engine].launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: engine === 'webkit' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('crash', () => { errors.push('Browser page crashed'); console.error(engine + ' browser page CRASHED'); });
    page.on('close', () => console.log(engine + ' page closed'));
    page.on('console', message => { if (message.type() === 'error') console.log(engine + ' console error: ' + message.text()); });
    console.log(engine + ' browser launched');
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#tabLfos').click();
    assert.equal(await page.locator('#workspace').getAttribute('data-tab'), 'lfos');
    assert.equal(await page.locator('#tabLfos').getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#lfoPanel').isVisible(), true);
    assert.equal(await page.locator('#voicePanel').isVisible(), false);
    assert.equal(await page.locator('#playPanel').isVisible(), false);
    assert.equal(await page.locator('#keyboard').isVisible(), true);
    await page.locator('#tabPlay').click();
    assert.equal(await page.locator('#playPanel').isVisible(), true);
    assert.equal(await page.locator('#voicePanel').isVisible(), false);
    assert.equal(await page.locator('#lfoPanel').isVisible(), false);
    assert.equal(await page.locator('#keyboard').isVisible(), true);
    await page.locator('#tabVoice').click();
    assert.equal(await page.locator('#voicePanel').isVisible(), true);
    assert.equal(await page.locator('#playPanel').isVisible(), false);
    assert.equal(await page.locator('#lfoPanel').isVisible(), false);
    await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12,
      null,{timeout:20000});
    assert.equal(await page.locator('#keyboard').isVisible(), true);
    await page.locator('#keyboardToggle').click();
    await page.waitForFunction(()=>document.getElementById('keyboard')?.hidden===true,null,{timeout:10000});
    assert.equal(await page.locator('#keyboardToggle').getAttribute('aria-expanded'), 'false');
    await page.locator('#keyboardToggle').click();
    await page.waitForFunction(()=>document.getElementById('keyboard')?.hidden===false,null,{timeout:10000});
    assert.equal(await page.locator('#keyboardToggle').getAttribute('aria-expanded'), 'true');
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
      await engineModelSelect().selectOption(String(model));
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
