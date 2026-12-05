// Integration test for the actual 6510 WASM module in a browser worker.
import assert from 'node:assert/strict';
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
const options = { subtune: 1, maxCycles: 4_926_240 };
const native = await captureSidRegisters(
  createProcessSidBackend(fileURLToPath(new URL('dist/sid-lab-capture', root))),
  fixture, options,
);

const mimeTypes = { js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm' };
const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>SID Lab worker test</title>');
    return;
  }
  if (!/^\/(?:dist\/sid-lab-capture|src\/features\/sid-instrument-lab\/[a-z-]+)\.(?:m?js|wasm)$/.test(pathname)) {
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
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
