# Project6581 versioning

| Identifier | Where to check it |
| --- | --- |
| App version | Read the version in [package.json](../package.json). CI checks it against the version resolved from Git history. |
| Browser build | The [build script](../scripts/stamp-build.mjs) stamps the app version and UTC build time into the web assets. |
| Preset format | Exports use v6. Imports accept v3, v4, v5, and v6. See the [preset library](../src/preset-library.js). |

## Check the app version

Run `node scripts/resolve-version.mjs` from a checkout with Git history.

- Documentation-only titles beginning with `docs:` leave the version unchanged.
- The resolver counts `feat:` as a minor increment and ordinary fixes as patch increments. Breaking changes advance the minor version during 0.x development.
- Reserve v1.0.0 for an explicitly approved stability milestone.

[Version resolver rules](../scripts/version-policy.mjs) · [CI workflow](../.github/workflows/test.yml)
