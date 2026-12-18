import { renderSidTraceWav } from './render-trace-wav.js?v=0.161.0+20261218T040218903Z';

globalThis.addEventListener('message', async ({ data: { trace, model, voice } }) => {
  try {
    const response = await fetch(new URL('../../../dist/residfp.wasm?v=0.161.0+20261218T040218903Z', import.meta.url));
    if (!response.ok) throw new Error('SID audio engine could not load');
    const { wav } = await renderSidTraceWav(await response.arrayBuffer(), trace.events, {
      model, voice, chip: trace.instrument?.chip ?? 0,
      endCycle: trace.completion.elapsedCycles, clock: trace.completion.clock,
    });
    globalThis.postMessage({ wav }, [wav.buffer]);
  } catch (error) {
    globalThis.postMessage({ error: error.message });
  }
}, { once: true });
