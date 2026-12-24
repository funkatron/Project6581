# App builds

Project6581 is planned to ship as three builds of the same app:

| Build | Where it runs | Channel | State |
| --- | --- | --- | --- |
| Website | GitHub Pages, as today | `web` | Live |
| Desktop app | Linux, Windows and Mac (Electron) | `desktop` | Builds exist; not yet released |
| iPad app | The App Store (Capacitor) | `ipad` | Not started. It needs a MIDI bridge first, because iPad web views have no Web MIDI |

The staging step, the desktop app with its installers, and the workflow that builds and uploads them exist today. The layout follows PETSCII Graphics Lab's app builds.

## What a staged build is

An app *shell* is a small native program that shows Project6581 in a built-in browser window. A shell bundles one folder of files. A *staged build* is that folder: a copy of exactly the files the app loads, and nothing that only serves development (tests, docs, scripts, the native source).

The website does not use this step. `.github/workflows/pages.yml` still stages and publishes it.

## Make a staged build

1. Open a terminal in the repository folder.
2. Make sure `dist/` holds the compiled SID engine (`npm run build:wasm` and `bash scripts/build-sid-lab-capture.sh --wasm`; both need emsdk 4.0.15).
3. Run:

   ```sh
   node scripts/stage-app.mjs --out apps/desktop/app-web --channel desktop
   ```

4. The folder `apps/desktop/app-web/` now holds the app. Git ignores it.

| Option | Meaning |
| --- | --- |
| `--out` | The folder to fill, relative to the repository folder. It must be inside the repository and outside the source folders. An existing folder is replaced only if this script made it. |
| `--channel` | `web`, `desktop` or `ipad`. The footer build line ends with `· Desktop` or `· iPad`, so a diagnostic report says where it came from. |

### What the script does

| Step | How |
| --- | --- |
| 1. Stage the Studio with the Lab tab | Runs `scripts/sid-lab-stage-preview.mjs`, as the website does |
| 2. Copy it to `--out` | Adds `LICENSE`; leaves out the preview's `README.txt` |
| 3. Stamp the version and build time | Runs `scripts/stamp-build.mjs`, as the website does |
| 4. Name the channel | Adds `· Desktop` to the footer build line (`#buildInfo`) |
| 5. Check the result | Stops if `index.html`, `src/studio-bootstrap.js` or either `.wasm` file is missing |

## Run the desktop app

The desktop shell lives in `apps/desktop/`. It shows the staged app in one window, at its own address `app://project6581/`, and changes nothing in the app.

1. Install the desktop packages once: `npm ci --prefix apps/desktop`. Electron itself downloads the first time it runs.
2. Start it: `npm start --prefix apps/desktop`. This stages the app first, so it always shows your current files.

| What | Where it is kept |
| --- | --- |
| Presets, kits, grooves, preferences, MIDI settings | The app's own storage for `app://project6581`. Never change that address after release, or saved sounds seem lost. |
| Window size and position, last save folder | `desktop-state.json` in the app's data folder. A damaged file is ignored. |

The desktop app starts with its own empty storage. Sounds saved in a browser do not appear in it; move them with **Export bank** in the browser and **Import** in the app.

| Behaviour | Detail |
| --- | --- |
| MIDI | Controllers work with no permission prompt, sysex included (Launchkey DAW mode and screen) |
| Audio outputs | Prefs → Audio engine → Output device lists outputs by name. The microphone itself is never used |
| Saving | Recordings, diagnostics and exported banks open a Save dialog, starting in the last folder used |
| Links | Web links open in your browser. Licence texts open in a small window of the app |
| Timing | The window's timers are not slowed when it is hidden or minimised |
| Shortcuts | No menu on Linux and Windows. On a Mac the menu has no Undo, Reload or Close Window item, so playing from the computer keyboard cannot trigger one |
| One copy | Starting the app a second time brings the first window forward |

**If Electron will not start on Ubuntu 24.04 or later, or Linux Mint 22,** and mentions the SUID sandbox helper, the copy of Electron that npm installed needs its sandbox helper owned by root. Run this once:

```sh
sudo chown root:root apps/desktop/node_modules/electron/dist/chrome-sandbox && sudo chmod 4755 apps/desktop/node_modules/electron/dist/chrome-sandbox
```

Installed `.deb` builds set this up themselves.

## Build the desktop installers

Run from the repository folder. Each command stages the app first, then writes into `apps/desktop/dist/`.

| System | Command | Files |
| --- | --- | --- |
| Linux | `npm run dist --prefix apps/desktop -- --linux` | a `.deb` and an `.AppImage` |
| Windows | `npm run dist --prefix apps/desktop -- --win` | a `.zip` and a setup `.exe` |
| Mac | `npm run dist --prefix apps/desktop -- --mac` | a universal `.zip` and `.dmg` |

Build each system's files on that system; the `apps` workflow does this on GitHub's machines. The settings are in `apps/desktop/electron-builder.config.cjs`.

| Setting | Value | Note |
| --- | --- | --- |
| `appId` | `com.funkatron.project6581` | Must never change after release |
| Version | The repository's `package.json` | `apps/desktop/package.json` stays at `0.0.0` |
| Icon | `apps/desktop/build/icon.png` | A placeholder until the real icon exists |

The `.deb` is the main Linux package. An AppImage may refuse to start on Ubuntu 24.04-based systems, which block the sandbox it needs; the itch.io app is the usual way to run it.

### Check a Linux build by hand (Raiden)

1. On GitHub, open the `apps` run and download **desktop-linux** from its **Artifacts** list.
2. Install: `cd ~/Downloads && unzip -o desktop-linux.zip && sudo apt install ./Project6581-*-linux-amd64.deb`
3. Open **Project6581** from the applications menu, or run `project6581`. If no window opens, run `project6581` in a terminal and keep the message it prints.
4. Work through the checklist below.
5. Remove it afterwards, if you like: `sudo apt remove project6581-desktop`

The `.deb` sets up Chromium's sandbox itself: it installs an AppArmor profile where the system needs one, and otherwise marks the sandbox helper setuid.

| Check | Pass when |
| --- | --- |
| Version | The footer build line shows this version and ends with `· Desktop` |
| Sound | Notes play; Prefs → Audio engine → Threaded render works |
| Launchkey | Keys, knobs and pads work; DAW mode and the screen text work (sysex); unplugging and replugging recovers |
| Output device | Prefs → Audio engine → Output device lists the outputs by name, with no prompt |
| Timing | Drums stay in time with the window minimised for two minutes |
| Saving | A recording, a diagnostics bundle and a preset bank each save through the dialog |
| Keyboard | Every letter key plays its note; nothing else happens |
| Links | A web link opens in the browser; a licence link opens in an app window |
| Restart | Quit and reopen: presets and settings are still there, and the window is where it was |
| Upgrade | Installing a newer `.deb` over it keeps presets and settings |

### Try an unsigned Mac build

Builds made with **publish** off are unsigned, so macOS blocks a downloaded copy until its download flag is removed.

1. Download **desktop-mac** from the `apps` run's **Artifacts** list.
2. Open the `.dmg` and drag **Project6581** to **Applications**.
3. In Terminal: `xattr -dr com.apple.quarantine /Applications/Project6581.app && open /Applications/Project6581.app`
4. Work through the same checklist as for Linux.

If no window opens, start it from Terminal to see its messages: `/Applications/Project6581.app/Contents/MacOS/Project6581 --enable-logging`. A line starting `sandbox_extension_issue_file failed` is harmless.

## Build and publish with GitHub Actions

The `apps` workflow (`.github/workflows/apps.yml`) builds the desktop app on GitHub's Linux, Windows and Mac machines, so no Mac or Windows computer is needed. It runs when started by hand.

### Start a run

1. On GitHub, open **Actions → apps → Run workflow**.
2. Pick the branch or tag to build.
3. Leave **publish** off for a test build. Turn it on to sign the Mac build and push the builds to itch.io.
4. Download the finished builds from the run's **Artifacts** list: `desktop-linux`, `desktop-windows` and `desktop-mac`.

A publishing run stops for approval at the `stores` environment before each job that uses its secrets: the Mac build and the itch.io upload.

A pull request that changes the workflow file, `apps/`, `scripts/stage-app.mjs` or the shared WASM build step also runs every build, unsigned and without uploading.

### What each run checks

| Job | Builds | Checks |
| --- | --- | --- |
| SID engine (WASM) | `dist/` for the other jobs | Restored from the cache or built with emsdk; the WASM imports check |
| desktop (Linux) | `.deb`, `.AppImage` | Smoke tests from source and on the packaged app |
| desktop (Windows) | `.zip`, setup `.exe` | Smoke tests on the packaged app |
| desktop (Mac) | universal `.zip`, `.dmg` | Smoke tests on the packaged app; when signed, `spctl` reports it notarized |
| push to itch.io | — | `butler status` lists the new builds |

The SID engine is compiled once on Linux and handed to the three desktop jobs. `.github/actions/build-sid-wasm` holds those steps, with the same cache keys as `pages.yml`.

### itch.io channels

| Channel | File | For |
| --- | --- | --- |
| `linux` | AppImage | The itch.io app |
| `windows` | Windows zip | The itch.io app |
| `mac` | Mac zip | The itch.io app |
| `linux-deb` | `.deb` | Web-page buyers |
| `windows-installer` | setup `.exe` | Web-page buyers |
| `mac-dmg` | `.dmg` | Web-page buyers |

### Settings to add before the first publishing run

Add these in the repository's **Settings**.

1. **Environments → New environment** named `stores`. Under **Deployment protection rules**, add yourself as a required reviewer.
2. In the `stores` environment, add these secrets:

   | Secret | What it is |
   | --- | --- |
   | `BUTLER_API_KEY` | The itch.io API key, from your itch.io account settings |
   | `CSC_LINK` | The Developer ID Application certificate, as a base64 `.p12` |
   | `CSC_KEY_PASSWORD` | That certificate's password |
   | `ASC_KEY_ID`, `ASC_ISSUER_ID` | The App Store Connect API key's ID and issuer ID |
   | `ASC_KEY_P8` | The API key's `.p8` file, base64 |

3. **Secrets and variables → Actions → Variables → New repository variable** named `ITCH_PROJECT`, set to your itch.io account and project, for example `someone/project6581`.

Without the certificate or API key, a publishing run still finishes but warns that the Mac build is unsigned. The Windows build is unsigned until Azure Artifact Signing is set up. The release steps are in the [app release checklist](release-checklist-apps.md).

## Test the desktop app

Run `npm run test:desktop` from the repository folder, after `npm ci --prefix apps/desktop`. On Linux without a screen, use `xvfb-run -a npm run test:desktop`. The tests in `apps/desktop/tests/desktop-smoke.spec.cjs` launch the real app.

| Test | What it proves |
| --- | --- |
| Loads and starts the sound engine | Every file is served; the worklets and WebAssembly load; no console errors; the build line names this version and `Desktop` |
| Permissions | MIDI with sysex and audio output names are allowed; the camera is not |
| Download | A diagnostics bundle is saved where the shell puts it |
| Restart | A stored setting is still there after quitting and reopening |
| Address | Only the staged files are served |
| Links | A web link opens outside; a licence link opens in an app window |

To run them on a packaged build instead of the source, set `P6581_DESKTOP_EXECUTABLE` to its program file, for example `apps/desktop/dist/linux-unpacked/project6581`.

Three more test files run with `npm test` and need no Electron: `test/stage-app.test.js`, `test/desktop-state.test.js` and `test/desktop-permissions.test.js`.

The smoke tests cannot hear the sound or reach a real MIDI controller. Those are the hands-on checks above.

## Not done yet

| Item | Why it waits |
| --- | --- |
| Windows signing | Needs an Azure Artifact Signing account |
| Mac signing and notarization | Needs an Apple Developer account and the secrets above |
| The real icon | Artwork |
| Listing Electron and Chromium in Prefs → About and licenses | Their licence files already ship beside the program (`LICENSE.electron.txt`, `LICENSES.chromium.html`) |
| A strict Content Security Policy | `index.html` still has inline scripts, styles and handlers to move out first |
| Electron fuses | Hardening switches set at packaging time; add before the first public release |
| iPad app | Needs a Core MIDI bridge for controllers |
