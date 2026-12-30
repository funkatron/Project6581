// Integration test for the actual 6510 WASM module in a browser worker.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { createSidLabMusicFixture } from '../test/fixtures/sid-lab-music.js';
import { captureSidRegisters } from '../src/features/sid-instrument-lab/capture-sid-registers.js';
import { createProcessSidBackend } from './sid-lab-process-backend.mjs';

const browserName = process.env.BROWSER || 'chromium';
const engine = ({ chromium, webkit })[browserName];
if (!engine) throw new Error('Set BROWSER to chromium or webkit');
const root = new URL('../', import.meta.url);
const fixture = createSidLabMusicFixture();
const staged = new URL('tmp/sid-lab-ipad-preview/', root);
execFileSync(process.execPath, [fileURLToPath(new URL('sid-lab-stage-preview.mjs', import.meta.url))]);
const options = { subtune: 1, maxCycles: 4_926_240 };
const native = await captureSidRegisters(
  createProcessSidBackend(fileURLToPath(new URL('dist/sid-lab-capture', root))),
  fixture, options,
);

const mimeTypes = {
  js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm',
  html: 'text/html', css: 'text/css', svg: 'image/svg+xml', sid: 'application/octet-stream',
};
const server = createServer(async (req, res) => {
  let { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>SID Lab worker test</title>');
    return;
  }
  if (pathname.startsWith('/preview/')) {
    const file = pathname.slice('/preview/'.length) || 'index.html';
    if (!/^(?:index\.html|(?:assets|dist|fixtures|lab|src)\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:html|js|mjs|css|wasm|sid|svg))$/.test(file)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const data = await readFile(new URL(file, staged));
      res.writeHead(200, { 'content-type': mimeTypes[file.split('.').at(-1)] }).end(data);
    } catch {
      res.writeHead(404).end();
    }
    return;
  }
  if (pathname === '/lab/') pathname = '/lab/index.html';
  if (!/^\/(?:dist\/(?:sid-lab-capture|residfp)\.(?:mjs|wasm)|index\.html|src\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:js|css)|lab\/(?:index\.html|lab\.(?:js|css)))$/.test(pathname)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(new URL(pathname.slice(1), root));
    res.writeHead(200, { 'content-type': mimeTypes[pathname.split('.').at(-1)] }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  browser = await engine.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + server.address().port);
  const results = await page.evaluate(async ({ bytes, options }) => {
    const base = '/src/features/sid-instrument-lab/';
    const { captureSidRegisters } = await import(base + 'capture-sid-registers.js');
    const { createWorkerSidBackend } = await import(base + 'capture-worker-backend.js');
    const input = await new globalThis.File([Uint8Array.from(bytes)], 'original-music.sid').arrayBuffer();
    const controller = new AbortController();
    let started = false;
    let terminated = 0;
    const backend = createWorkerSidBackend({ createWorker() {
      const worker = new globalThis.Worker(base + 'capture-worker.js', { type: 'module' });
      const terminate = worker.terminate.bind(worker);
      worker.terminate = () => { terminated++; terminate(); };
      worker.addEventListener('message', ({ data }) => {
        if (data.type === 'started' && !started) {
          started = true;
          controller.abort(new Error('Capture cancelled by test'));
        }
      });
      return worker;
    } });
    let cancellation;
    try {
      await captureSidRegisters(backend, input, {
        ...options, maxCycles: 200_000_000, signal: controller.signal,
      });
    } catch (error) {
      cancellation = error.message;
    }
    const terminationsAfterAbort = terminated;
    const trace = await captureSidRegisters(backend, input, options);
    const defaultTrace = await captureSidRegisters(createWorkerSidBackend(), input, options);
    return { started, terminationsAfterAbort, cancellation, trace, terminated, defaultTrace };
  }, { bytes: Array.from(fixture), options });
  assert.equal(results.started, true);
  assert.equal(results.cancellation, 'Capture cancelled by test');
  assert.equal(results.terminationsAfterAbort, 1);
  assert.equal(results.terminated, 2);
  assert.deepEqual(results.trace, native);
  assert.deepEqual(results.defaultTrace, native);
  console.log(`Browser worker matched all ${native.events.length} native writes at ${options.maxCycles} cycles. Active cancellation and restart passed.`);

  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('http://127.0.0.1:' + server.address().port + '/lab/');
  await page.locator('#file').setInputFiles({ name: 'broken.sid', mimeType: 'application/octet-stream', buffer: Buffer.from('bad') });
  await page.waitForFunction(() => document.querySelector('#status').textContent !== 'Reading SID file…');
  assert.equal(await page.locator('#play').isDisabled(), true);
  await page.locator('#file').setInputFiles({ name: 'original-music.sid', mimeType: 'application/octet-stream', buffer: Buffer.from(fixture) });
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Ready to play.');
  assert.equal(await page.locator('#song').inputValue(), '1');
  const transport = await page.locator('#play').boundingBox();

  await page.locator('#play').click();
  await page.locator('#stop').click();
  assert.equal(await page.locator('#play').isEnabled(), true);
  await page.locator('#play').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Playing full chip');
  await page.waitForFunction(() => Number.parseFloat(document.querySelector('#elapsed').value) >= 0.4);
  await page.getByText('Voice 2', { exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Playing voice 2');
  assert.ok(Number.parseFloat(await page.locator('#elapsed').textContent()) >= 0.3);
  assert.deepEqual(await page.locator('#play').boundingBox(), transport);
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.locator('#save').click(),
  ]);
  assert.match(download.suggestedFilename(), /voice-2\.wav$/);
  const wav = await readFile(await download.path());
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(40), 20 * 48_000 * 2);
  await page.locator('#stop').click();
  assert.equal(await page.locator('#elapsed').textContent(), '0.0 s');
  assert.equal(await page.locator('#stop').isDisabled(), true);
  // The fixture's init accepts either subtune index and uses the same pattern.
  const twoSongs = Buffer.from(fixture);
  twoSongs.writeUInt16BE(2, 14);
  await page.locator('#file').setInputFiles({ name: 'two-subtunes.sid', mimeType: 'application/octet-stream', buffer: twoSongs });
  await page.locator('#song').selectOption('2');
  await page.locator('#play').click();
  await page.waitForFunction(() => document.querySelector('#save').getAttribute('download')?.includes('-subtune-2-'));
  await page.locator('#file').setInputFiles({ name: 'original-music.sid', mimeType: 'application/octet-stream', buffer: Buffer.from(fixture) });
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Ready to play.');
  assert.equal(await page.locator('#stop').isDisabled(), true);
  assert.equal(await page.locator('#save').getAttribute('href'), null);
  await page.locator('#discover').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Found '));
  assert.match(await page.locator('#instrument option').first().textContent(), /Voice 1/);
  await page.locator('#audition-note').click();
  await page.waitForFunction(() => document.querySelector('#save').getAttribute('download')?.includes('-instrument-'));
  const [noteDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()]);
  const noteWav = await readFile(await noteDownload.path());
  assert.ok(noteWav.length < wav.length / 2);
  let peak = 0;
  let low = 0;
  for (let i = 44; i < noteWav.length; i += 2) {
    const sample = noteWav.readInt16LE(i);
    peak = Math.max(peak, sample);
    low = Math.min(low, sample);
  }
  assert.ok(peak - low > 100, 'Reconstructed note should contain audible AC signal');
  const [jsonDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#save-registers').click()]);
  const excerpt = JSON.parse(await readFile(await jsonDownload.path(), 'utf8'));
  assert.equal(excerpt.kind, 'sid-instrument-excerpt');
  assert.equal(excerpt.instrument.voice, 1);
  assert.ok(excerpt.instrument.matches > 1);
  assert.ok(excerpt.events.some(event => event.register === 4 && event.value & 1));
  await page.locator('#hear-source').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Playing the note in the tune');
  assert.deepEqual(await page.locator('#play').boundingBox(), transport);
  const [presetDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#save-preset').click()]);
  const presetBytes = await readFile(await presetDownload.path());
  const exported = JSON.parse(presetBytes);
  assert.equal(exported.type, 'project6581-preset');
  await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
  await page.locator('#presetOpen').click();
  await page.locator('#presetFile').setInputFiles({
    name: presetDownload.suggestedFilename(), mimeType: 'application/json', buffer: presetBytes,
  });
  const imported = page.locator('#userPresetList').getByRole('button').filter({ hasText: exported.preset.name });
  page.once('dialog', dialog => dialog.message() === 'Discard unsaved changes to this preset?'
    ? dialog.accept() : dialog.dismiss());
  await imported.click();
  await page.waitForFunction(() => /^(Loaded |Could not load preset:)/.test(document.querySelector('#presetStatus').textContent));
  assert.ok((await page.locator('#presetStatus').textContent()).startsWith('Loaded ' + exported.preset.name),
    await page.locator('#presetStatus').textContent());
  console.log('Exported Lab preset was imported and loaded by the main synth.');
  await page.setViewportSize({ width: 1366, height: 1024 });
  await page.goto('http://127.0.0.1:' + server.address().port + '/preview/');
  await page.locator('#ui2TopBar').waitFor();
  assert.equal(await page.locator('#tabFx + #tabLab').count(), 1);
  // Lab is alpha: off until it is turned on in System preferences, and still on after a reload.
  assert.equal(await page.locator('#tabLab').isVisible(), false);
  const setLab = on => page.locator('#labEnabled').evaluate((input, on) => { if (input.checked !== on) input.click(); }, on);
  await page.evaluate(() => document.getElementById('preferencesDialog').showModal());
  assert.equal(await page.locator('#labEnabled').isVisible(), true);
  await page.evaluate(() => document.getElementById('preferencesDialog').close());
  await setLab(true);
  assert.equal(await page.locator('#tabLab').isVisible(), true);
  await page.reload();
  await page.locator('#tabLab').waitFor();
  const keyboardBefore = await page.locator('#keyboardPanel').boundingBox();
  await page.locator('#tabLab').click();
  await page.locator('#labDemo').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Ready to play.');
  await page.locator('#discover').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Found '));
  const firstResult = page.locator('#labResults button').first();
  assert.equal(await firstResult.getAttribute('aria-pressed'), 'true');
  // Audition is a toggle in the integrated Lab: the keyboard plays the tune's note while it is on.
  await page.locator('#audition-note').click();
  assert.equal(await page.locator('#audition-note').getAttribute('aria-pressed'), 'true');
  await page.locator('#audition-note').click();
  assert.equal(await page.locator('#audition-note').getAttribute('aria-pressed'), 'false');
  await page.locator('#labApply').click();
  await page.waitForFunction(() => document.querySelector('#tabVoice').getAttribute('aria-selected') === 'true');
  assert.match(await page.locator('#presetOpen').getAttribute('aria-label'), /unsaved changes/);
  assert.deepEqual(await page.locator('#keyboardPanel').boundingBox(), keyboardBefore);
  await page.locator('#tabLab').click();
  assert.equal(await firstResult.getAttribute('aria-pressed'), 'true');
  await setLab(false);
  assert.equal(await page.locator('#tabLab').isVisible(), false);
  assert.equal(await page.locator('#labPanel').isVisible(), false);
  assert.equal(await page.locator('#tabVoice').getAttribute('aria-selected'), 'true');
  console.log('Integrated Lab preview passed the alpha switch, demo analysis, keyboard audition toggle, unsaved patch handoff, and stable keyboard layout.');

  console.log('Lab audition passed file validation, subtune selection, play, stop, voice switching, stable controls, instrument discovery and WAV/JSON export.');
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
