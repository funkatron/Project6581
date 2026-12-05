import { cp, mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createSidLabMusicFixture } from '../test/fixtures/sid-lab-music.js';

const root = new URL('../', import.meta.url);
const out = new URL('tmp/sid-lab-ipad-preview/', root);
for (const path of ['dist/', 'src/features/', 'fixtures/']) {
  await mkdir(new URL(path, out), { recursive: true });
}
for (const path of [
  'lab/', 'src/features/sid-instrument-lab/', 'src/wav-encoder.js',
  'dist/residfp.wasm', 'dist/sid-lab-capture.mjs', 'dist/sid-lab-capture.wasm',
]) {
  await cp(new URL(path, root), new URL(path, out), { recursive: true });
}
await writeFile(new URL('fixtures/original-music.sid', out), createSidLabMusicFixture());
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
await writeFile(new URL('README.txt', out), [
  'SID Audio Lab · iPad test build',
  '',
  'Unzip on a computer connected to the same trusted network as the iPad.',
  'From the extracted directory, run python3 -m http.server 8765.',
  'In iPad Safari, open http://COMPUTER-LAN-IP:8765/lab/.',
  'Download fixtures/original-music.sid from that same server and open it in the Lab.',
  'Try Play, Voice 2, Save WAV and Stop.',
  'This build auditions the first 20 seconds of a single-chip PAL PSID subtune.',
  '',
  'Corresponding source and build scripts:',
  'https://github.com/funkatron/Project6581/tree/' + sha,
  'libsidplayfp v2.14.0 and libresidfp v1.1.2 are GPL-2.0-or-later.',
  '',
].join('\n'));
console.log('Staged tmp/sid-lab-ipad-preview/');
