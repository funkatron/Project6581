// Desktop installers. Run `npm run dist --prefix apps/desktop` from the repository folder, with
// `-- --linux`, `-- --win` or `-- --mac`. Output goes to apps/desktop/dist/. See docs/app-builds.md.
module.exports = {
  // The appId cannot change after release.
  appId: 'com.funkatron.project6581',
  productName: 'Project6581',
  copyright: 'Copyright © Ed Finkler',
  // One version for the website and the apps: the repository's package.json (agents/versioning-policy.md).
  extraMetadata: {version: require('../../package.json').version},
  directories: {output: 'dist', buildResources: 'build'},
  // The shell itself. The app is the staged folder, shipped beside it (see main.cjs, APP_ROOT).
  files: ['main.cjs', 'desktop-state.cjs', 'permissions.cjs', 'package.json'],
  extraResources: [{from: 'app-web', to: 'app-web'}],
  // Each system gets icon files with every size drawn for itself (design/app-icon/draw-icon.py).
  icon: 'build/icon.png',
  // ${os} and ${arch} keep the per-system files apart.
  artifactName: 'Project6581-${version}-${os}-${arch}.${ext}',
  // No auto-update feed: the itch.io app updates its own installs.
  publish: null,
  // The itch.io app installs the zip builds; the setup program and the disk image are for people who
  // download from the itch.io page directly. Linux's .deb installs by double-click on Ubuntu, Debian and Mint.
  mac: {
    icon: 'build/icon.icns',
    // itch.io cannot label Intel and Apple silicon builds apart, so ship one universal build.
    target: [{target: 'zip', arch: 'universal'}, {target: 'dmg', arch: 'universal'}],
    category: 'public.app-category.music',
    hardenedRuntime: true,
    extendInfo: {
      // macOS asks before Prefs → Audio engine → Output device can read the outputs' names.
      NSMicrophoneUsageDescription: 'Used only to list your audio outputs by name. The microphone itself is never used.',
    },
  },
  win: {
    icon: 'build/icon.ico',
    // The program file name. Set per system: at the top level it would also rename the Mac app.
    executableName: 'project6581',
    target: [{target: 'zip', arch: 'x64'}, {target: 'nsis', arch: 'x64'}],
  },
  linux: {
    icon: 'build/icons',
    // The command people type and the program file name.
    executableName: 'project6581',
    target: ['deb', 'AppImage'],
    category: 'AudioVideo',
    // Links the running window to its menu entry (package.json desktopName).
    syncDesktopName: true,
    synopsis: 'Commodore 64 SID synthesizer',
    description: 'Play the sound of the Commodore 64. Project6581 emulates the 6581 and 8580 SID chips and adds a keyboard, two sequencers, drums and effects, with MIDI controller support.',
    maintainer: 'Ed Finkler',
  },
};
