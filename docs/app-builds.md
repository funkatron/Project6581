# App builds

Project6581 is planned to ship as three builds of the same app:

| Build | Where it runs | Channel | State |
| --- | --- | --- | --- |
| Website | GitHub Pages, as today | `web` | Live |
| Desktop app | Linux, Windows and Mac (Electron) | `desktop` | Builds exist; not yet released |
| iPad app | The App Store (Capacitor) | `ipad` | Builds exist, unsigned; not yet checked on an iPad, and not yet released. The upload to TestFlight is built and waits for the Apple Developer Program settings |

The staging step, the desktop app with its installers, the iPad app, and the workflow that builds them exist today. The layout follows PETSCII Graphics Lab's app builds.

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
| Icon | `apps/desktop/build/`: `icon.icns` (Mac), `icon.ico` (Windows), `icons/` (Linux), `icon.png` | The SID chip lettered 6581. Each size is drawn for itself: see [The app icon](#the-app-icon) |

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

## The iPad app

The iPad shell lives in `apps/ipad/`. It is a Capacitor 8 project: a small native app that shows the staged build in the system web view, at its own address `capacitor://localhost/`. It is iPad only, landscape only, and needs iPadOS 16.4 or later.

| In `apps/ipad/` | What it is |
| --- | --- |
| `package.json`, `package-lock.json` | Capacitor 8.7.1 and the Filesystem and Share plugins, at fixed versions. The version stays `0.0.0`; builds take theirs from the repository `package.json` |
| `capacitor.config.json` | The bundle ID `com.funkatron.project6581`, the name, and the web view settings |
| `ExportOptions.plist` | How a signed archive is exported and uploaded to App Store Connect. The workflow adds the team ID from the `APPLE_TEAM_ID` secret |
| `ios/` | The Xcode project, committed. Plugins come through Swift Package Manager; there is no CocoaPods step |
| `ios/App/App/MidiPlugin.swift` | The Core MIDI plugin, registered by `MainViewController.swift` |
| `ios/App/MidiCodec/` | The conversion between MIDI bytes and Core MIDI's packet words, with its tests (`swift test --package-path apps/ipad/ios/App/MidiCodec`, on a Mac). The app compiles the same source file |
| `www/` | The staged build. Git ignores it |

| Setting | Value | Where |
| --- | --- | --- |
| Bundle ID | `com.funkatron.project6581` | `capacitor.config.json` and the Xcode project. Fixed after the first App Store upload |
| Address | `capacitor://localhost/` | Capacitor's default. It owns the saved sounds: never set `ios.scheme` or a hostname after release |
| Home Screen name | `Project6581` | `CFBundleDisplayName` in `ios/App/App/Info.plist` |
| Orientation | Landscape left and right | `Info.plist` |
| Background sound | `UIBackgroundModes` = `audio` | `Info.plist` |
| Audio session | `.playback`, made active at launch and again after an interruption ends | `ios/App/App/AppDelegate.swift` |
| Privacy manifest | No tracking, nothing collected | `ios/App/App/PrivacyInfo.xcprivacy` |
| Icon | The SID chip lettered 6581, 1024 px, no transparency | `ios/App/App/Assets.xcassets/AppIcon.appiconset`. See [The app icon](#the-app-icon) |
| Launch screen | Capacitor's placeholder | `ios/App/App/Assets.xcassets/Splash.imageset`. Replaced before the first TestFlight build |

The `.playback` audio session is what lets the web view sound with the silent switch on and, with the `audio` background mode, carry on when the app is in the background.

### Update the app inside the Xcode project

Run this after changing the app's files, and before opening Xcode. It needs the compiled SID engine in `dist/`, as every staged build does.

```sh
npm ci --prefix apps/ipad && npm run sync --prefix apps/ipad
```

`sync` stages the app into `apps/ipad/www/` with `--channel ipad`, then copies it into `apps/ipad/ios/App/App/public/` (`cap sync ios`). It works on Linux as well as on a Mac.

### Run it from Xcode (sigint)

1. Get `dist/` without emsdk: open the latest `apps` run on GitHub, download **sid-engine** from its **Artifacts** list, and unzip it into the repository's `dist/` folder.
2. Run the sync command above.
3. Open `apps/ipad/ios/App/App.xcodeproj` in Xcode.
4. Connect the iPad by cable and choose it as the run destination.
5. In the **App** target's **Signing & Capabilities** tab, pick your team. A free Apple Account works; the install then stops opening after 7 days. Do not commit this change.
6. Press **Run**. The first time, the iPad asks you to trust the developer in **Settings → General → VPN & Device Management**.

To see the page's console and network requests, open Safari on the Mac and use **Develop → (the iPad) → Project6581**. The iPad needs **Settings → Apps → Safari → Advanced → Web Inspector** on.

### Check the iPad app by hand

| Check | Pass when |
| --- | --- |
| Engine files | In Safari's Web Inspector, `dist/residfp.wasm`, every `src/…-worklet.js` module and `src/sid-render-worker.js` load with no error |
| Version | The footer build line shows this version and ends with `· iPad` |
| Sound | Notes play with the silent switch on and off |
| Threaded render | Prefs → Audio engine → Threaded render works, or its existing fallback message shows |
| Layout | Landscape both ways; no rotation to portrait; nothing under the Home indicator |
| Resume | Switch to another app and back: sound still works, or the "Enable audio" cover returns and works |
| Background | Drums running, press Home: the drums keep playing in time for two minutes; Control Centre can pause them, if the system shows a control |
| Interruption | Start a timer alarm or a call while the drums run; afterwards sound comes back, or the cover returns and works |
| Saving | Each of these opens the share sheet, and **Save to Files** saves a file with the right name that opens correctly: Prefs → Diagnostics download; an exported preset bank, drum kit, drum groove and game sequence; a WAV recording |
| Saving, cancelled | Closing the share sheet without choosing anything shows no error |
| MIDI input | With the Launchkey on the iPad's USB-C port: Prefs → MIDI lists it; keys play; the pitch wheel and knobs work; pads play drums on channel 10. The input checks in [MIDI controllers](midi-controllers.md) apply |
| MIDI hot-plug | Unplug the Launchkey and plug it back in: it leaves the port list, returns, and plays again |
| MIDI after relaunch | With MIDI input on, close the app from the app switcher and reopen it: MIDI input is on again without a prompt |
| MIDI clock | Clock from another app or device is followed and stays in time (check with a diagnostics export) |
| Launchkey DAW mode | DAW mode turns on; the pad lights follow the drum sequencer; with Prefs → MIDI's screen option on, the Launchkey screen shows text. Every check in [MIDI controllers](midi-controllers.md) applies |
| DAW mode after leaving | Switch to another app and back: DAW mode, the pad lights and the screen text are still right |
| Bluetooth MIDI | Prefs → MIDI controller → Connection → **Bluetooth devices** opens the system's Bluetooth MIDI devices sheet (the first time, iPadOS asks to allow Bluetooth). Connect a Bluetooth MIDI keyboard there and tap **Done**: it appears in **MIDI input port** and plays |
| Virtual port, from another app | With MIDI input on, choose **Other apps on this iPad** in **MIDI input port**. In a sequencer or keyboard app on the same iPad, choose the MIDI destination **Project6581** and play: Project6581 sounds, also while it is in the background |
| Virtual port after relaunch | Close the app from the app switcher and reopen it: **MIDI input port** still shows **Other apps on this iPad** as the chosen port, and the other app still plays it |
| Virtual port, outputs | **Project6581** does not appear among the app's own MIDI outputs; Launchkey DAW mode still finds its DAW port |
| Backup, restore | Save a user preset and wait 5 seconds. In Safari's Web Inspector console run `localStorage.clear()`, then close the app from the app switcher and reopen it: the preset is back, and so are the Prefs settings |
| Backup, leaving at once | Save another user preset and press Home straight away. Reopen the app, run `localStorage.clear()` in the console, close the app from the app switcher and reopen it: that preset is back too |
| Backup, no message | Prefs → Audio engine shows no backup message under the SID engine status line |

If part of the app stops or drifts in the background while the drums carry on, note which part. That part is still timed from the page, and the fix is moving its timing into the audio worklet, not a change to the shell.

### How saving works in the iPad app

An iPad web view ignores a download link. In the iPad app, `src/platform/ipad-save.js` catches every click on a download link (`<a download>` with a `blob:` or `data:` address), on the page or from code, and saves the file through the share sheet instead. The website and the desktop app do not run this code.

| Step | How |
| --- | --- |
| 1. Catch the click | One capturing `click` listener on the document, installed by `src/studio-bootstrap.js` before the UI mounts |
| 2. Write the file | Into the app's cache folder, `exports/<name>`, in base64 pieces of 3 MiB (Capacitor Filesystem `writeFile`, then `appendFile`) |
| 3. Share it | Capacitor Share opens the share sheet on that file. Closing the sheet is not an error |
| 4. Clean up | The `exports` folder is emptied each time the app starts |

A save that fails shows an alert with the reason.

### How MIDI works in the iPad app

An iPad web view has no Web MIDI. In the iPad app, `src/platform/ipad-midi.js` defines `navigator.requestMIDIAccess` on top of a native Core MIDI plugin, so the app's MIDI code runs unchanged. The website and the desktop app do not run this code.

```
controller ─▶ Core MIDI ─▶ MidiPlugin.swift ─▶ Capacitor ─▶ ipad-midi.js ─▶ src/midi-input.js
              (packet words)  (bytes + host time)  (event)     (Web MIDI shape)

controller ◀─ Core MIDI ◀─ MidiPlugin.swift ◀─ Capacitor ◀─ ipad-midi.js ◀─ src/launchkey-daw.js
              (packet words)  send({id, data})                output.send(bytes)
```

| Part | What it does |
| --- | --- |
| `MidiPlugin.swift` | `open()` starts Core MIDI and connects every source. Each incoming packet becomes MIDI 1.0 bytes with its Core MIDI time stamp, sent to the page as a `midiMessage` event. A device coming or going sends `portsChanged` |
| `MidiPlugin.swift`, sending | `send({id, data})` turns whole MIDI 1.0 messages into packet words and sends them to that output at once, in the order the page sent them. A sysex message becomes packets of six bytes. Sysex is refused unless MIDI was opened with it |
| `MidiBytes.swift` | The pure conversion between packet words and bytes, both ways. An incoming sysex message that arrives over several packets is joined per source; one longer than 64 KiB is dropped |
| `ipad-midi.js` | Builds the access object: `inputs` and `outputs` as Maps, `onmidimessage`, `addEventListener('midimessage')`, `output.send(bytes)`, `onstatechange`. As in Web MIDI, `send` throws for sysex unless access was asked for with sysex, and incoming sysex reaches only such an access. Answers a MIDI permission query with "granted", so a remembered MIDI input turns back on at launch |
| Time stamps | Clock sync reads `event.timeStamp`. The module measures the gap between the native clock and `performance.now()` (five round trips, the fastest wins) and adds it to each native time, so bridge delay changes when a message arrives but not its time stamp. It measures again each time the app returns to the foreground |

`output.send` ignores its optional time stamp and always sends now; the app never passes one.

Two more ways in, both only in the iPad app:

| Part | What it does |
| --- | --- |
| Virtual port | `MidiPlugin.swift` creates a Core MIDI destination named `Project6581` (`MIDIDestinationCreateWithProtocol`) when MIDI opens. Other apps on the iPad send to it. The page gets it as one more input, marked `virtual`, which `ipad-midi.js` lists as **Other apps on this iPad**. Its unique ID is kept in `UserDefaults` (`midi.virtualPortUniqueID`) and asked for again at the next launch, so a remembered port still matches. It is never listed as an output |
| Bluetooth MIDI | `ipad-midi.js` adds a **Bluetooth devices** row to Prefs → MIDI controller → Connection. Its button calls `showBluetooth({title})`, which presents the system's `CABTMIDICentralViewController` as a sheet with a **Done** button. A device connected there is an ordinary Core MIDI source, so it joins the port list through `portsChanged`. `Info.plist` carries `NSBluetoothAlwaysUsageDescription` |

### How the backup of saved sounds works in the iPad app

Presets, drum kits, grooves, game sequences and Prefs settings live in the web view's `localStorage`. iPadOS can clear that storage when the iPad runs short of space. In the iPad app, `src/platform/ipad-backup.js` keeps a copy in a file that iPadOS does not clear. The website and the desktop app do not run this code.

| Part | How |
| --- | --- |
| What is copied | Every `localStorage` key that starts with `project6581.` (all the app's keys do) |
| Where | The app's Library folder, `backup/project6581-storage-v1.json`: one JSON object of key and value. Device backups (iCloud, Finder) include it |
| When it is written | 2 seconds after the last change, and at once when the app leaves the screen. Changes during a write make one more write. Data saved by a build without backups gets its first backup 2 seconds after launch |
| How it is written | To `…-v1.json.tmp` first, then renamed over the file (Capacitor Filesystem `writeFile`, `rename`) |
| When it is put back | At launch, only if `localStorage` holds no `project6581.` key. `src/studio-bootstrap.js` waits for this before the studio starts. If the file is missing, the temporary copy is read instead |
| Noticing changes | The module wraps `Storage.prototype.setItem`, `removeItem` and `clear`, and acts only for `localStorage` |

If a backup cannot be written, a message appears once under the SID engine status line (Prefs → Audio engine); saved sounds stay in `localStorage`. If the backup cannot be read at launch, a message says so and nothing overwrites the file until the app restarts.

## The app icon

The icon is the SID chip lettered 6581, in the app's own colours, with the audio output pin (pin 27) in orange. It is one design drawn at three levels of detail, so that it holds from 16 px to 1024 px.

| Size | What is drawn |
| --- | --- |
| 256 px and larger | The chip with all 28 pins, pins 1, 14 and 27 numbered, the lead from pin 27, a centre line and a dimension line |
| 128 px | The chip and the orange lead only |
| 64 px and smaller | Pixels placed by hand. 64 px is the 32 px drawing doubled, and 48 px the 24 px drawing doubled. At 16 px there is no room for the number: the chip and the orange pin only |

`design/app-icon/draw-icon.py` draws every size and writes the files the apps ship. It needs Python with Pillow, and `rsvg-convert` (the `librsvg2-bin` package on Debian, Ubuntu and Mint). Run it from the repository folder after changing the drawing, and commit the files it writes:

```sh
python3 design/app-icon/draw-icon.py install
```

| File it writes | For |
| --- | --- |
| `apps/ipad/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` | The iPad app. A full square with no transparency; iPadOS rounds the corners |
| `apps/desktop/build/icon.icns` | The Mac app, on Apple's 824 px tile |
| `apps/desktop/build/icon.ico` | The Windows app, 16 to 256 px |
| `apps/desktop/build/icons/` | The Linux packages, one PNG a size |
| `apps/desktop/build/icon.png` | The 1024 px drawing, for anything that wants one file |

To look at every size on one sheet before installing, run `python3 design/app-icon/draw-icon.py sheet /tmp/icon-sheet` and open `project6581-icon-sizes.png` there. `test/app-icons.test.js` checks the sizes each file must hold.

## Build and publish with GitHub Actions

The `apps` workflow (`.github/workflows/apps.yml`) builds the desktop app on GitHub's Linux, Windows and Mac machines and the iPad app on a Mac machine, so no Mac or Windows computer is needed. It runs when started by hand.

### Start a run

1. On GitHub, open **Actions → apps → Run workflow**.
2. Pick the branch or tag to build.
3. Pick **target**: `desktop` (the default), `ipad` or `all`.
4. Leave **publish** off for a test build. Turn it on to sign the Mac build, push the desktop builds to itch.io, and upload the iPad build to TestFlight.
5. Download the finished builds from the run's **Artifacts** list: `desktop-linux`, `desktop-windows` and `desktop-mac`. A run that does not upload the iPad build also lists `ipad-unsigned`, kept for 14 days.

`ipad-unsigned` holds `Project6581-<version>-unsigned.ipa`. Sideloadly or AltStore can sign it with a free Apple Account and install it on your own iPad; such an install stops opening after 7 days. Running from Xcode, above, is the simpler way on sigint.

A publishing run stops for approval at the `stores` environment before each job that uses its secrets: the Mac build, the iPad build and the itch.io upload. Jobs that are waiting at the same time can be approved together.

The iPad build is signed and uploaded only when **publish** is on and all four of its secrets are in the `stores` environment: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` and `APPLE_TEAM_ID`. With any of them missing, the run warns, names the missing ones, and builds the unsigned `.ipa` instead. Nothing is uploaded.

A pull request that changes the workflow file, `apps/`, `scripts/stage-app.mjs` or the shared WASM build step also runs every build, unsigned and without uploading.

### What each run checks

| Job | Builds | Checks |
| --- | --- | --- |
| SID engine (WASM) | `dist/` for the other jobs | Restored from the cache or built with emsdk; the WASM imports check |
| desktop (Linux) | `.deb`, `.AppImage` | Smoke tests from source and on the packaged app |
| desktop (Windows) | `.zip`, setup `.exe` | Smoke tests on the packaged app |
| desktop (Mac) | universal `.zip`, `.dmg` | Smoke tests on the packaged app; when signed, `spctl` reports it notarized |
| iPad | an Xcode archive. Unsigned runs package it as an unsigned `.ipa`; a signed publishing run uploads it to App Store Connect | The MIDI byte conversion tests (`swift test`). The built app is iPad only and landscape only, has this version and bundle ID, iPadOS 16.4, the `audio` background mode, the privacy manifest, the SID engine and the iPad-stamped `index.html` |
| push to itch.io | — | `butler status` lists the new builds |

The SID engine is compiled once on Linux and handed to the desktop and iPad jobs. `.github/actions/build-sid-wasm` holds those steps, with the same cache keys as `pages.yml`.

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
   | `ASC_KEY_P8` | The API key's `.p8` file, base64. For the iPad upload the key needs the Admin role |
   | `APPLE_TEAM_ID` | Your 10-character Apple team ID. Only the iPad upload uses it |

3. **Secrets and variables → Actions → Variables → New repository variable** named `ITCH_PROJECT`, set to your itch.io account and project, for example `someone/project6581`.

Without the certificate or API key, a publishing run still finishes but warns that the Mac build is unsigned. Without the API key or the team ID, it warns that the iPad build is unsigned and not uploaded. The Windows build is unsigned until Azure Artifact Signing is set up. The release steps are in the [app release checklist](release-checklist-apps.md).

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
| The iPad launch screen | A free-licence photo of a 6581, with its credit in Prefs → About and licenses |
| A website icon | `index.html` names none yet |
| Listing Electron and Chromium in Prefs → About and licenses | Their licence files already ship beside the program (`LICENSE.electron.txt`, `LICENSES.chromium.html`) |
| A strict Content Security Policy | `index.html` still has inline scripts, styles and handlers to move out first |
| Electron fuses | Hardening switches set at packaging time; add before the first public release |
| iPad: the first TestFlight upload | The workflow is ready. It needs the Apple Developer Program, the app record, the four secrets above and a launch screen: see [Before the first iPad upload](release-checklist-apps.md#before-the-first-ipad-upload) |
| iPad: the hands-on checks | Nothing has run on a real iPad yet: [Check the iPad app by hand](#check-the-ipad-app-by-hand) |
