# App release checklist

Use these steps to release a new version of the desktop app.

Before the first release, add the settings listed in [App builds → Settings to add before the first publishing run](app-builds.md#settings-to-add-before-the-first-publishing-run), and finish the items under [Not done yet](app-builds.md#not-done-yet) that the release needs.

## Release a version

1. **Approve the version.** Edward approves the release and its version number. Push the version tag, for example `v0.171.0`.
2. **Start the build.** On GitHub, open **Actions → apps → Run workflow**. Pick the tag and turn **publish** on.
3. **Approve the run.** It stops at the `stores` environment before the Mac build and the itch.io upload. Approve each.
4. **Check the builds as a buyer would.** From the itch.io page, download each build and open it:
   - Linux: the AppImage and the `.deb`
   - Windows: the zip and the setup program
   - Mac: the zip and the disk image

   In each, play a few notes, start the drums, save a recording, quit, reopen, and check that a saved preset is still there.

5. **Check with a controller.** On each system you have hardware for, work through the hands-on table in [App builds → Check a Linux build by hand](app-builds.md#check-a-linux-build-by-hand-raiden).

The first time, also check on the itch.io page that the itch.io app installs the `linux`, `windows` and `mac` builds, and that the page offers the `.deb`, setup program and disk image as downloads.

## Known limits

- The Windows build is unsigned until Azure Artifact Signing is set up, so Windows warns people who open it. Even signed builds can show a SmartScreen warning until the certificate builds a reputation.
- A Mac build is signed and notarized only when the `CSC_LINK` and `ASC_KEY_P8` secrets are present. Otherwise the run warns, and macOS will not open the app normally.
- Hardware MIDI on Mac and Windows is untested until those machines exist. Do not sell a build for a system it has not been played on.
- Project6581 is GPL-2.0-or-later. Every release must come from a pushed tag, so the matching source is public.
