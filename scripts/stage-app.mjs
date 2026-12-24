/**
 * Copy exactly the files Project6581 loads into one folder, for an app shell to bundle.
 *
 *   node scripts/stage-app.mjs --out <folder> --channel <web|desktop|ipad>
 *
 * <folder> is relative to the repository root, wherever the command is run from.
 * Needs the compiled SID engine in dist/ (npm run build:wasm, or the workflow's cache).
 * The website still deploys through .github/workflows/pages.yml. See docs/app-builds.md.
 */
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/** Which build this is. The footer build line names desktop and iPad builds. */
export const CHANNELS = Object.freeze(['web', 'desktop', 'ipad']);
/** What the footer build line adds for each channel. The website adds nothing. */
export const CHANNEL_LABELS = Object.freeze({web: '', desktop: 'Desktop', ipad: 'iPad'});
/**
 * Written into every staged folder. A folder that already holds files is replaced only
 * if it has this marker, so a mistyped --out can never delete real work.
 */
export const STAGED_MARKER = '.staged-app';
/** Folders the staged build is made from or through. --out may not overlap them. */
export const SOURCE_FOLDERS = Object.freeze(['src', 'lab', 'assets', 'dist', 'tmp', 'native', 'scripts', 'test']);

/** Where scripts/sid-lab-stage-preview.mjs writes the Studio with the Lab tab added. */
const PREVIEW_FOLDER = 'tmp/sid-lab-ipad-preview';
/** The preview's unzip-and-serve instructions. They do not apply inside an app. */
const PREVIEW_README = 'README.txt';
/** The end of the stamped footer build line in index.html; the channel label goes before it. */
const BUILD_LINE_END = ' (UTC)</p>';
const FILES_THE_APP_CANNOT_START_WITHOUT = Object.freeze(['index.html', 'dist/residfp.wasm', 'dist/sid-lab-capture.wasm', 'src/studio-bootstrap.js']);

const REPOSITORY_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

function isInside(child, parent) {
  const relative = path.relative(parent, child);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** Throws unless `out` is a folder this script may delete and refill. */
export function checkOut(root, out) {
  if (!isInside(out, root)) throw new Error('--out must be a folder inside the repository, not the repository itself: ' + out);
  for (const folder of SOURCE_FOLDERS) {
    const source = path.join(root, folder);
    if (out === source || isInside(out, source) || isInside(source, out))
      throw new Error('--out must not overlap the app files (' + folder + '): ' + out);
  }
  if (!fs.existsSync(out)) return;
  if (!fs.statSync(out).isDirectory()) throw new Error('--out is a file, not a folder: ' + out);
  if (fs.readdirSync(out).length && !fs.existsSync(path.join(out, STAGED_MARKER)))
    throw new Error('--out already holds files that this script did not stage; choose an empty folder: ' + out);
}

/**
 * Add the channel to the stamped footer build line, so a diagnostic report says where it
 * came from: "Project6581 v1.2.3 · Built … (UTC) · Desktop". The website's line is unchanged.
 */
export function addChannelToBuildLine(html, channel) {
  if (!CHANNELS.includes(channel)) throw new Error('--channel must be one of ' + CHANNELS.join(', ') + ': ' + channel);
  const label = CHANNEL_LABELS[channel];
  if (!label) return html;
  const first = html.indexOf(BUILD_LINE_END);
  if (first < 0 || first !== html.lastIndexOf(BUILD_LINE_END))
    throw new Error('The footer build line changed. Update BUILD_LINE_END in scripts/stage-app.mjs.');
  return html.replace(BUILD_LINE_END, ' (UTC) · ' + label + '</p>');
}

/** Stage the app into `out` (relative to the repository root) for `channel`. Returns the folder. */
export function stageApp({root = REPOSITORY_ROOT, out, channel}) {
  root = path.resolve(root);
  if (!out) throw new Error('--out is required.');
  out = path.resolve(root, out);
  if (!CHANNELS.includes(channel)) throw new Error('--channel must be one of ' + CHANNELS.join(', ') + ': ' + channel);
  checkOut(root, out);
  if (!fs.existsSync(path.join(root, 'dist', 'residfp.wasm')))
    throw new Error('dist/residfp.wasm is missing. Build it with npm run build:wasm, or copy dist/ from a published preview.');

  // 1. The Studio with the Lab tab added, exactly as the website stages it.
  const node = process.execPath;
  execFileSync(node, [path.join(root, 'scripts', 'sid-lab-stage-preview.mjs')], {cwd: root, stdio: 'inherit'});

  // 2. Move it into place.
  fs.rmSync(out, {recursive: true, force: true});
  fs.mkdirSync(path.dirname(out), {recursive: true});
  fs.cpSync(path.join(root, PREVIEW_FOLDER), out, {recursive: true});
  fs.writeFileSync(path.join(out, STAGED_MARKER), 'Made by scripts/stage-app.mjs. Safe to delete.\n');
  fs.rmSync(path.join(out, PREVIEW_README), {force: true});
  fs.copyFileSync(path.join(root, 'LICENSE'), path.join(out, 'LICENSE'));

  // 3. Stamp the version and build time, as the website does, then name the channel.
  execFileSync(node, [path.join(root, 'scripts', 'stamp-build.mjs'), out], {cwd: root, stdio: 'inherit'});
  const indexFile = path.join(out, 'index.html');
  fs.writeFileSync(indexFile, addChannelToBuildLine(fs.readFileSync(indexFile, 'utf8'), channel));

  // 4. A build missing one of these opens to a dead window; stop here instead.
  for (const file of FILES_THE_APP_CANNOT_START_WITHOUT) {
    if (!fs.statSync(path.join(out, file), {throwIfNoEntry: false})?.size) throw new Error('The staged build is missing ' + file + '.');
  }
  return out;
}

export function parseArguments(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i], value = argv[i + 1];
    if ((name !== '--out' && name !== '--channel') || value === undefined)
      throw new Error('Usage: node scripts/stage-app.mjs --out <folder> --channel <' + CHANNELS.join('|') + '>');
    options[name.slice(2)] = value;
  }
  return options;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const {out, channel} = parseArguments(process.argv.slice(2));
    console.log('Staged the ' + channel + ' build into ' + stageApp({out, channel}));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
