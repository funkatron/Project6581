// Serves the repository with the two headers that make the page cross-origin isolated, as
// app.project6581.com does (workers/app/_headers), so threaded render uses shared memory.
// Usage: node scripts/serve-isolated.mjs [port]   (default 8765; needs Playwright installed)
import {serve} from './level-survey-lib.mjs';

const port = Number(process.argv[2] ?? 8765);
await serve(process.cwd(), port);
console.log('Serving ' + process.cwd() + ' at http://127.0.0.1:' + port + '/');
