const captureModuleUrl = new URL('../../../dist/sid-lab-capture.mjs', import.meta.url);

globalThis.addEventListener('message', async ({ data }) => {
  try {
    const { default: createCaptureModule } = await import(captureModuleUrl);
    const engine = await createCaptureModule();
    const capture = engine.cwrap('sid_lab_capture', 'string', ['string']);
    const error = engine.cwrap('sid_lab_capture_error', 'string', []);
    const { sidBytes, subtune, maxCycles, maxEvents, timeoutMs } = data;
    let binary = '';
    for (let i = 0; i < sidBytes.length; i += 8192) {
      binary += String.fromCharCode(...sidBytes.subarray(i, i + 8192));
    }
    const request = JSON.stringify({
      schemaVersion: 1, subtune, maxCycles, maxEvents, timeoutMs, sidBase64: btoa(binary),
    });
    globalThis.postMessage({ type: 'started' });
    const result = capture(request);
    if (!result) throw new Error(error() || 'SID capture failed');
    globalThis.postMessage({ type: 'result', trace: JSON.parse(result) });
  } catch (error) {
    globalThis.postMessage({ type: 'error', message: error.message });
  }
}, { once: true });
