const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {test, expect, _electron: electron} = require('@playwright/test');
// The desktop shell runs the staged app, starts its sound engine, reaches MIDI, saves where it
// should, keeps settings between launches, and never serves or navigates outside the app.
// By default the tests run the shell from source. P6581_DESKTOP_EXECUTABLE runs a packaged build
// instead, such as apps/desktop/dist/linux-unpacked/project6581.
const PACKAGED = process.env.P6581_DESKTOP_EXECUTABLE;
const EXECUTABLE = PACKAGED || require(path.join(__dirname, '..', 'node_modules', 'electron'));
const MAIN_ARGS = PACKAGED ? [] : [path.join(__dirname, '..', 'main.cjs')];
const APP_URL = 'app://project6581/';
// ?testHooks=1 mounts globalThis.__project6581Test (src/studio-test-hooks.js).
const TEST_URL = APP_URL + 'index.html?testHooks=1';
// Chromium's sandbox cannot start when the tests run as root, as they do in a container.
const SANDBOX_ARGS = process.getuid?.() === 0 ? ['--no-sandbox'] : [];
const SETTING_KEY = 'project6581.desktop-smoke';

function tempFolder() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'p6581-desktop-'));
}

async function launch(dir) {
  const app = await electron.launch({
    executablePath: EXECUTABLE,
    args: [...MAIN_ARGS, '--user-data-dir=' + path.join(dir, 'user-data'), ...SANDBOX_ARGS],
    env: {...process.env, P6581_TEST_SAVE_DIR: path.join(dir, 'saved')},
  });
  const page = await app.firstWindow();
  const problems = [];
  page.on('pageerror', error => problems.push('page error ' + error.message));
  page.on('console', message => {
    if (message.type() === 'error') problems.push('console ' + message.text());
  });
  page.on('requestfailed', request => problems.push('failed ' + request.url()));
  page.on('response', response => {
    if (response.status() >= 400) problems.push(response.status() + ' ' + response.url());
  });
  // Let the shell's own first load finish before asking for the test hooks; a second navigation
  // started while the first is still under way is cancelled by it.
  await page.waitForURL(APP_URL + 'index.html', {waitUntil: 'load'});
  await page.goto(TEST_URL);
  // The sound engine has loaded its worklets and WebAssembly and answered.
  await page.waitForFunction(() => globalThis.__project6581Test?.ready?.() === true, null, {timeout: 60000});
  return {app, page, problems};
}

// Waits for a download the shell saved into the test folder and returns its text.
async function saved(dir, extension) {
  const folder = path.join(dir, 'saved');
  let name;
  await expect.poll(() => {
    name = fs.readdirSync(folder).find(file => file.endsWith(extension));
    return name || '';
  }).not.toBe('');
  const file = path.join(folder, name);
  await expect.poll(() => fs.statSync(file).size).toBeGreaterThan(0);
  return fs.readFileSync(file, 'utf8');
}

let dir, session;
test.beforeEach(async () => {
  dir = tempFolder();
  fs.mkdirSync(path.join(dir, 'saved'));
  session = await launch(dir);
});
test.afterEach(async () => {
  await session?.app.close();
  fs.rmSync(dir, {recursive: true, force: true});
});

test('loads the staged app from its own address and starts the sound engine with no errors or missing files', async () => {
  const {page, problems} = session;
  expect(page.url().startsWith(APP_URL)).toBe(true);
  const version = require('../../../package.json').version;
  const buildLine = await page.locator('#buildInfo').textContent();
  expect(buildLine.startsWith('Project6581 v' + version + ' ')).toBe(true);
  expect(buildLine.endsWith(' · Desktop')).toBe(true);
  // Threaded render's shared memory needs an isolated page.
  expect(await page.evaluate(() => globalThis.crossOriginIsolated)).toBe(true);
  // Installers are named by the shell's version, so a packaged build must carry the same one.
  if (PACKAGED) expect(await session.app.evaluate(({app}) => app.getVersion())).toBe(version);
  expect(await page.evaluate(() => globalThis.__project6581Test.getStartupFailures?.() ?? [])).toEqual([]);
  // Playwright reaches a hidden window too, so check that a person would see this one.
  await expect.poll(() => session.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().map(win => win.isVisible()))).toEqual([true]);
  expect(problems).toEqual([]);
});

test('MIDI with sysex and audio output names are allowed, and the camera is not', async () => {
  const {page} = session;
  const state = descriptor => page.evaluate(descriptor => navigator.permissions.query(descriptor).then(status => status.state), descriptor);
  expect(await state({name: 'midi', sysex: true})).toBe('granted');
  expect(await state({name: 'microphone'})).toBe('granted');
  expect(await state({name: 'camera'})).toBe('denied');
  // A machine with no MIDI system (a CI runner) fails here with InvalidStateError, which is not
  // a refusal; a refused permission gives SecurityError or NotAllowedError.
  const midi = await page.evaluate(() => navigator.requestMIDIAccess({sysex: true}).then(access => access.sysexEnabled, error => error.name));
  expect([true, 'InvalidStateError']).toContain(midi);
});

test('a download is written where the shell saves it', async () => {
  const {page, problems} = session;
  await page.locator('#diagnosticsDownload').evaluate(button => button.click());
  const bundle = JSON.parse(await saved(dir, '.json'));
  expect(bundle.studioTrace.environment.build.endsWith(' · Desktop')).toBe(true);
  expect(problems).toEqual([]);
});

test('settings are still there after quitting and reopening', async () => {
  await session.page.evaluate(key => localStorage.setItem(key, 'kept'), SETTING_KEY);
  await session.app.close();
  session = await launch(dir);
  expect(await session.page.evaluate(key => localStorage.getItem(key), SETTING_KEY)).toBe('kept');
  expect(session.problems).toEqual([]);
});

test('the app address serves only the staged files', async () => {
  const status = url => session.page.evaluate(url => fetch(url).then(response => response.status), url);
  expect(await status(APP_URL + 'index.html')).toBe(200);
  expect(await status(APP_URL + 'dist/residfp.wasm')).toBe(200);
  // An encoded slash survives URL parsing, so this asks for apps/desktop/main.cjs, one folder up.
  expect(await status(APP_URL + '..%2fmain.cjs')).toBe(404);
  expect(await status(APP_URL + '%2e%2e%2fmain.cjs')).toBe(404);
});

test('a web link opens outside the app and the app window stays put', async () => {
  const {app, page} = session;
  await app.evaluate(({shell}) => {
    globalThis.openedLinks = [];
    shell.openExternal = async url => {
      globalThis.openedLinks.push(url);
    };
  });
  const url = page.url();
  await page.evaluate(() => window.open('https://example.com/'));
  await expect.poll(() => app.evaluate(() => globalThis.openedLinks)).toEqual(['https://example.com/']);
  expect(app.windows()).toHaveLength(1);
  expect(page.url()).toBe(url);
});

test('a licence link opens in a window of the app', async () => {
  const {app, page} = session;
  const [licence] = await Promise.all([
    app.waitForEvent('window'),
    page.locator('a[href^="./src/licenses/"]').first().evaluate(link => link.click()),
  ]);
  await expect.poll(() => licence.url()).toMatch(/^app:\/\/project6581\/src\/licenses\/.+\.txt$/);
  expect(page.url()).toBe(TEST_URL);
});
