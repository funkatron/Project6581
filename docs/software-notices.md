# Software notices and packaging

Project6581 uses libresidfp v1.1.2 under GPL-2.0-or-later. The WebAssembly build statically links the library and the native bridge, which also declares GPL-2.0-or-later. The build script modifies two filter-table routines to use sequential initialization. [Source and license](https://github.com/libsidplayfp/libresidfp/tree/v1.1.2) · [Build script](../scripts/build-residfp.sh) · [Native bridge](../native/sid_bridge.cpp)

The web build uses Emscripten 4.0.15. Prefs links to copies of the upstream GPL text, Emscripten license terms, musl notices and LLVM C++ runtime notices. These are the identified notices for the current browser build. A native wrapper and its compiled dependencies would need a fresh inventory. [License files](../src/licenses/)

## Before distributing a paid build

- [ ] Identify everything in the shipping artifact, including the WebAssembly runtime objects, artwork and any wrapper dependencies. Audit the provenance of the C64 character assets in the repository and decide whether to ship them.
- [ ] Decide and document licensing terms for original Project6581 code with the rights holders. The repository currently has no top-level project license.
- [ ] Supply the complete corresponding source for the distributed GPL-covered binary, including exact dependency revisions, local changes, and the scripts used to build it. Provide a source link matched to the distributed build and retain upstream notices. [GNU GPL v2, §§ 2–3](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html)
- [ ] Review the chosen distribution channel’s terms and any DRM against the GPL’s restriction on further limits. For the Apple App Store, also review the minimum-functionality and intellectual-property guidelines. [GNU GPL v2, § 6](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html) · [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
