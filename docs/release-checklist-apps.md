# App release checklist

Use these steps to release a new version of the desktop app and the iPad app.

Before the first release, add the settings listed in [App builds → Settings to add before the first publishing run](app-builds.md#settings-to-add-before-the-first-publishing-run), and finish the items under [Not done yet](app-builds.md#not-done-yet) that the release needs.

## Before the first iPad upload

These are done once, by Edward. Until all of them are done, leave **target** at `desktop` for a release.

1. **Join the Apple Developer Program** at [developer.apple.com/programs](https://developer.apple.com/programs/) ($99 a year). Apple can take a day or more to approve it.
2. **Register the bundle ID.** At [developer.apple.com/account](https://developer.apple.com/account), open **Certificates, Identifiers & Profiles → Identifiers** and add an App ID with the explicit bundle ID `com.funkatron.project6581`. It cannot be changed after the first upload.
3. **Create the app record.** In [App Store Connect](https://appstoreconnect.apple.com), open **Apps** and add a new app: platform iOS, name `Project6581`, that bundle ID.
4. **Make the API key.** In App Store Connect, open **Users and Access → Integrations → App Store Connect API**. The first time, press **Request Access** and agree to the terms. Then under **Team Keys**, press **Generate API Key** and give the key the **Admin** role. Download the `.p8` file; Apple offers it once. Note the key ID and the issuer ID shown there.
5. **Add the four secrets** to the `stores` environment: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` and `APPLE_TEAM_ID` ([App builds → Settings to add before the first publishing run](app-builds.md#settings-to-add-before-the-first-publishing-run)). On a Mac, `base64 -i AuthKey_XXXXXXXXXX.p8 | pbcopy` copies the key in the form `ASC_KEY_P8` needs. The team ID is under **Membership details** at developer.apple.com/account.
6. **Replace the placeholder icon and launch screen** in `apps/ipad/ios/App/App/Assets.xcassets` (`AppIcon.appiconset` and `Splash.imageset`).
7. **Pass the hands-on table** in [App builds → Check the iPad app by hand](app-builds.md#check-the-ipad-app-by-hand), from Xcode on sigint.
8. **Write to the reSIDfp maintainer.** Send the courtesy note before the first submission for review. Project6581 is GPL-2.0-or-later, so the App Store listing must link to the public source, as Prefs → About and licenses does in the app.

## Release a version

1. **Approve the version.** Edward approves the release and its version number. Push the version tag, for example `v0.171.0`.
2. **Start the build.** On GitHub, open **Actions → apps → Run workflow**. Pick the tag, set **target** to `all` (or `desktop`, until the iPad upload is set up) and turn **publish** on.
3. **Approve the run.** It stops at the `stores` environment before the Mac build, the iPad build and the itch.io upload. Approve each; jobs waiting together can be approved together.
4. **Check the desktop builds as a buyer would.** From the itch.io page, download each build and open it:
   - Linux: the AppImage and the `.deb`
   - Windows: the zip and the setup program
   - Mac: the zip and the disk image

   In each, play a few notes, start the drums, save a recording, quit, reopen, and check that a saved preset is still there.

5. **Check with a controller.** On each system you have hardware for, work through the hands-on table in [App builds → Check a Linux build by hand](app-builds.md#check-a-linux-build-by-hand-raiden).

6. **Check the iPad build in TestFlight.** The iPad job's log ends with "Uploaded build" and the build number. Once Apple has processed the upload (often 10 to 30 minutes), install it from TestFlight and check:
   - with Airplane Mode on, the app opens and plays notes, with the silent switch on and off;
   - the footer build line shows this version and ends with `· iPad`;
   - a user preset saved before the update is still there;
   - Prefs → Diagnostics download opens the share sheet, and **Save to Files** saves the file;
   - with the drums running, pressing Home leaves them playing;
   - with the Launchkey on the iPad's USB-C port, keys play and DAW mode turns on.

   For a release that changes the iPad shell, MIDI, saving or the backup, work through the matching rows of [App builds → Check the iPad app by hand](app-builds.md#check-the-ipad-app-by-hand) as well.

7. **Submit the iPad build.** Edward submits it for review in App Store Connect. In the review notes, say that Project6581 is a musical instrument with sequencers, which is why it keeps sounding in the background.

The first time, also check on the itch.io page that the itch.io app installs the `linux`, `windows` and `mac` builds, and that the page offers the `.deb`, setup program and disk image as downloads.

## Known limits

- The Windows build is unsigned until Azure Artifact Signing is set up, so Windows warns people who open it. Even signed builds can show a SmartScreen warning until the certificate builds a reputation.
- A Mac build is signed and notarized only when the `CSC_LINK` and `ASC_KEY_P8` secrets are present. Otherwise the run warns, and macOS will not open the app normally.
- The iPad build is signed and uploaded only when its four secrets are present. Otherwise the run warns and builds the unsigned `.ipa`; nothing reaches TestFlight.
- Apple accepts uploads built with the newest Xcode each April. By March 2027, check that the iPad job's runner image has that year's Xcode and that the Capacitor release supports it, or uploads stop being accepted in April 2027.
- Hardware MIDI on Mac and Windows is untested until those machines exist. Do not sell a build for a system it has not been played on.
- Project6581 is GPL-2.0-or-later. Every release must come from a pushed tag, so the matching source is public.
