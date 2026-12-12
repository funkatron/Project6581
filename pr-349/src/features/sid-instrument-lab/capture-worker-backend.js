const workerUrl = new URL('./capture-worker.js?v=0.105.1+20261212T123642685Z', import.meta.url);

export function createWorkerSidBackend({
  createWorker = () => new globalThis.Worker(workerUrl, { type: 'module', name: 'sid-lab-capture' }),
  timeoutMs = 30_000,
} = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new RangeError('Invalid worker timeout');
  }
  return {
    capture({ sidBytes, subtune, maxCycles, maxEvents, signal }) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) {
          reject(signal.reason ?? new Error('Capture aborted'));
          return;
        }
        const worker = createWorker();
        let settled = false;
        const timer = setTimeout(() => finish(new Error('SID capture worker timed out')), timeoutMs);
        const onAbort = () => finish(signal.reason ?? new Error('Capture aborted'));
        function finish(error, trace) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          worker.terminate();
          if (error) reject(error);
          else resolve(trace);
        }
        signal?.addEventListener('abort', onAbort, { once: true });
        worker.onmessage = ({ data }) => {
          if (data?.type === 'started') return;
          if (data?.type === 'result') finish(null, data.trace);
          else finish(new Error(data?.message || 'Invalid SID capture worker response'));
        };
        worker.onerror = event => finish(new Error(event.message || 'SID capture worker failed'));
        worker.onmessageerror = () => finish(new Error('SID capture worker response could not be read'));
        try {
          const bytes = sidBytes.slice();
          worker.postMessage({
            sidBytes: bytes, subtune, maxCycles, maxEvents, timeoutMs: Math.max(1, timeoutMs - 1000),
          }, [bytes.buffer]);
        } catch (error) {
          finish(error);
        }
      });
    },
  };
}
