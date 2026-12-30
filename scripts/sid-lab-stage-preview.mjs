import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createSidLabMusicFixture } from '../test/fixtures/sid-lab-music.js';

const root = new URL('../', import.meta.url);
const out = new URL('tmp/sid-lab-ipad-preview/', root);
for (const path of ['dist/', 'src/', 'fixtures/']) {
  await mkdir(new URL(path, out), { recursive: true });
}
for (const path of [
  'lab/', 'src/', 'assets/',
  'dist/residfp.wasm', 'dist/sid-lab-capture.mjs', 'dist/sid-lab-capture.wasm',
]) {
  await cp(new URL(path, root), new URL(path, out), { recursive: true });
}
const panel = await readFile(new URL('lab/studio-lab-panel.html', root), 'utf8');
const index = await readFile(new URL('index.html', root), 'utf8');
const fxTab = 'aria-controls="fxPanel">FX</button>';
const boot = 'bootSidStudio();';
if (!index.includes(fxTab) || !index.includes('<section class="panel fx-panel"') || !index.includes(boot)) {
  throw new Error('Studio layout changed. Update the Lab preview insertion points.');
}
const page = index
  .replace('</head>', '<link rel="stylesheet" href="./lab/studio-lab.css?v=__BUILD_ID__"></head>')
  .replace(fxTab, fxTab + '<button id="tabLab" type="button" role="tab" aria-selected="false" aria-controls="labPanel" hidden>Lab</button>')
  .replace('<section class="panel fx-panel"', () => panel + '<section class="panel fx-panel"')
  .replace(boot, boot + "\nimport('./lab/lab.js?v=__BUILD_ID__');");
await writeFile(new URL('index.html', out), page);
await writeFile(new URL('fixtures/original-music.sid', out), createSidLabMusicFixture());
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
await writeFile(new URL('README.txt', out), [
  'SID Audio Lab · iPad test build',
  '',
  'Unzip on a computer connected to the same trusted network as the iPad.',
  'From the extracted directory, run python3 -m http.server 8765.',
  'In iPad Safari, open http://COMPUTER-LAN-IP:8765/.',
  'Turn on Lab (alpha) in System preferences, Experimental, and tap Lab after FX.',
  'Choose Open demo or open a single-chip PAL PSID file.',
  'Try Find instruments, Audition on keyboard and Use on keyboard.',
  'This build auditions the first 20 seconds of a single-chip PAL PSID subtune.',
  '',
  'Corresponding source and build scripts:',
  'https://github.com/funkatron/Project6581/tree/' + sha,
  'libsidplayfp v2.14.0 and libresidfp v1.1.2 are GPL-2.0-or-later.',
  '',
].join('\n'));
console.log('Staged tmp/sid-lab-ipad-preview/');
