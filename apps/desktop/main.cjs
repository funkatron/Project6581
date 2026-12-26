// Project6581 desktop shell (Electron main process). It shows the staged app
// (scripts/stage-app.mjs, channel "desktop") in one window and changes nothing in the app.
// See docs/app-builds.md.
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {app, BrowserWindow, Menu, net, protocol, screen, session, shell} = require('electron');
const {readState, writeState, fitBounds, MIN_WINDOW} = require('./desktop-state.cjs');
const {SCHEME, HOST, APP_ORIGIN, isAppUrl, allowsPermission} = require('./permissions.cjs');

const ENTRY_URL = APP_ORIGIN + '/index.html';
// The app's case colour (--case in src/ui2/tokens.css), so the window does not flash white.
const WINDOW_BACKGROUND = '#c9c0b0';
const LICENCE_WINDOW = Object.freeze({width: 800, height: 900});
// These make the page cross-origin isolated, so threaded render can use shared memory (as
// workers/app/_headers does for app.project6581.com).
const ISOLATION_HEADERS = Object.freeze({'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp'});
// The longest the window stays hidden while the page loads.
const SHOW_WINDOW_AFTER_MS = 3000;
// Set by the smoke tests: save downloads here without a dialog.
const TEST_SAVE_DIR = process.env.P6581_TEST_SAVE_DIR;

// 1. One copy only. Two copies would overwrite each other's presets and fight over MIDI ports.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  start();
}

function start() {
  // 2. Register the address before the app is ready. `stream` and `codeCache` let Chromium
  // compile the SID engine's WebAssembly as it arrives and keep the compiled scripts.
  protocol.registerSchemesAsPrivileged([{scheme: SCHEME, privileges: {standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true}}]);

  // 3. Find the staged files.
  const APP_ROOT = app.isPackaged ? path.join(process.resourcesPath, 'app-web') : path.join(__dirname, 'app-web');
  const stateFile = () => path.join(app.getPath('userData'), 'desktop-state.json');
  let state;
  let win = null;

  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  // 7. Stay inside, in every window: web links open in the person's browser, the licence texts
  // open in a small window of their own, and nothing navigates a window away from the app.
  app.on('web-contents-created', (event, contents) => {
    contents.setWindowOpenHandler(({url}) => {
      if (url.startsWith('https://')) shell.openExternal(url);
      if (!isAppUrl(url)) return {action: 'deny'};
      return {action: 'allow', overrideBrowserWindowOptions: {
        ...LICENCE_WINDOW,
        autoHideMenuBar: true,
        backgroundColor: WINDOW_BACKGROUND,
        webPreferences: {contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false},
      }};
    });
    contents.on('will-navigate', (navigation, url) => {
      if (!isAppUrl(url)) navigation.preventDefault();
    });
  });

  app.whenReady().then(() => {
    state = readState(stateFile(), {lastSaveDir: app.getPath('downloads')});

    // 4. Serve the staged files, and nothing outside them.
    protocol.handle(SCHEME, async request => {
      const url = new URL(request.url);
      if (url.host !== HOST) return new Response(null, {status: 404});
      let file;
      try {
        file = path.normalize(path.join(APP_ROOT, decodeURIComponent(url.pathname)));
      } catch {
        return new Response(null, {status: 404});
      }
      if (!file.startsWith(APP_ROOT + path.sep)) return new Response(null, {status: 404});
      try {
        const answer = await net.fetch(pathToFileURL(file).toString());
        return new Response(answer.body, {status: answer.status, headers: {...Object.fromEntries(answer.headers), ...ISOLATION_HEADERS}});
      } catch {
        return new Response(null, {status: 404});
      }
    });

    // 8. Permissions: MIDI and audio outputs for the app itself, nothing else (permissions.cjs).
    session.defaultSession.setPermissionRequestHandler((contents, permission, done, details) =>
      done(allowsPermission(permission, details.requestingUrl, details.mediaTypes)));
    session.defaultSession.setPermissionCheckHandler((contents, permission, requestingOrigin, details) =>
      allowsPermission(permission, requestingOrigin, details.mediaType ? [details.mediaType] : undefined));

    // 9. Saving: the app clicks a download link; the person chooses where the file goes.
    session.defaultSession.on('will-download', (event, item) => {
      if (TEST_SAVE_DIR) item.setSavePath(path.join(TEST_SAVE_DIR, item.getFilename()));
      else item.setSaveDialogOptions({defaultPath: path.join(state.lastSaveDir, item.getFilename())});
      item.once('done', (doneEvent, result) => {
        if (result !== 'completed') return;
        state.lastSaveDir = path.dirname(item.getSavePath());
        writeState(stateFile(), state);
      });
    });

    setMenu();
    win = openWindow(state);
    win.on('close', () => {
      state.maximized = win.isMaximized();
      state.windowBounds = win.getNormalBounds();
      writeState(stateFile(), state);
    });
    win.on('closed', () => {
      win = null;
    });
  });

  // 10. Quit when the last window closes, on every system.
  app.on('window-all-closed', () => app.quit());
}

// 5. Open the window. No preload script: the app needs nothing from Node.
function openWindow(state) {
  const workAreas = [screen.getPrimaryDisplay(), ...screen.getAllDisplays()].map(display => display.workArea);
  const win = new BrowserWindow({
    ...fitBounds(state.windowBounds, workAreas),
    minWidth: MIN_WINDOW.width,
    minHeight: MIN_WINDOW.height,
    show: false,
    backgroundColor: WINDOW_BACKGROUND,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      // The sequencers and MIDI clock keep time from the page; a hidden or minimised window
      // must not have its timers slowed.
      backgroundThrottling: false,
    },
  });
  // Show the window once the page has painted. On some Macs `ready-to-show` never arrives, so
  // the end of loading, a failed load and a short wait each show it too: a window with a problem
  // in it can be reported; no window at all cannot.
  let shown = false;
  const show = () => {
    if (shown || win.isDestroyed()) return;
    shown = true;
    if (state.maximized) win.maximize();
    win.show();
  };
  win.once('ready-to-show', show);
  win.webContents.once('did-finish-load', show);
  win.webContents.once('did-fail-load', show);
  setTimeout(show, SHOW_WINDOW_AFTER_MS);
  win.loadURL(ENTRY_URL);
  return win;
}

// 6. Menu. Playing notes from the computer keyboard uses the letter keys, so the menu claims
// as few shortcuts as it can: no Undo or Redo, no Reload, and no Close Window (Command+W).
function setMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {role: 'appMenu'},
    {label: 'Edit', submenu: [{role: 'cut'}, {role: 'copy'}, {role: 'paste'}, {role: 'selectAll'}]},
    {label: 'Window', submenu: [{role: 'minimize'}, {role: 'togglefullscreen'}]},
  ]));
}
