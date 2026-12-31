# The studio on Cloudflare (app.project6581.com)

Status: **live since 2026-12-26.**

The studio is at **https://app.project6581.com**, served by a Cloudflare Worker with static assets (`workers/app/`). The marketing site at https://project6581.com/ is a different repository and is not touched.

## Why not GitHub Pages

- Cloudflare can send the two headers that make the page cross-origin isolated (`workers/app/_headers`). GitHub Pages cannot. Shared memory for threaded render needs them (`agents/shared-memory-render-plan.md`).
- It is the address the app can keep when it has its own domain.

## What to know first

- **Saved sounds do not carry over.** Browsers keep saved sounds, kits and settings per address. A browser that opens app.project6581.com starts empty; the GitHub Pages address keeps what it has. Export from one and import in the other to move them.
- **The name is long-lived** for the same reason: changing it later empties everyone's saved sounds again.
- **Send to support** needs the diagnostics Worker to accept the new address. `ALLOWED_ORIGINS` in `workers/diagnostics-mail/src/index.js` lists it. The `cloudflare` job deploys that Worker too, after the app, so a change to the list goes out with the next merge.

## The old address

https://meadestreet.github.io/Project6581/ shows `pages/moved.html`, which sends the browser to app.project6581.com and keeps the query and hash. The same build stays beside it at https://meadestreet.github.io/Project6581/studio.html, because sounds saved at the old address can only be read there. A browser that has saved sounds sees a page with both links instead, until it has opened the new address from there once (`project6581.moved-seen`). Other files, such as `dist/residfp.wasm` and the pull request previews in `pr-*/`, stay where they were.

**The repository moved on 30 December 2026**, from `funkatron/Project6581` to `meadestreet/Project6581`. GitHub Pages addresses are not forwarded, so everything in the paragraph above moved with it. https://funkatron.github.io/Project6581/ no longer works, and sounds saved in a browser at that address can no longer be reached. No `funkatron.github.io` repository was made to keep it alive (Edward, 30 December 2026). Links to the repository itself at `github.com/funkatron/Project6581` are forwarded by GitHub.

To move the sounds: at the old address open System preferences, Saved sounds, **Export all…**; at the new address, **Import all…** and that file (`src/all-sounds.js`; checked by `scripts/all-sounds-smoke.mjs`).

If app.project6581.com is ever taken down, first remove the step "Put the page for the old address in front" and its counterpart in the `cloudflare` job.

## How a deploy runs

The `cloudflare` job in `.github/workflows/pages.yml` runs after `build` on every push to `main`. It takes the `_site` folder that GitHub Pages gets, makes `studio.html` its `index.html` again, adds `_headers`, and runs `wrangler deploy --config workers/app/wrangler.jsonc`. The first deploy creates the Worker, the DNS record for `app.project6581.com` and its certificate (`custom_domain: true`).

## One-time setup

1. Cloudflare dashboard → My Profile → API Tokens → Create Token → template **Edit Cloudflare Workers**; limit it to the account and to the zone `project6581.com`.
2. GitHub → repository Settings → Secrets and variables → Actions → **Secrets**: add `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID`.
3. Same page → **Variables**: add `CLOUDFLARE_APP_DEPLOY` with the value `on`. The job is skipped without it.
4. Run the **Deploy Project6581** workflow (or merge anything to `main`).

Done when:

```sh
curl -sI https://app.project6581.com/ | grep -i -E "^HTTP|cross-origin"
```

shows `200` and both `Cross-Origin-` headers, the studio plays a note there, and Diagnostics → Send to support returns "sent" (after the diagnostics Worker is deployed again).

## Turning it off

First undo the redirect ("The old address"). Delete the variable `CLOUDFLARE_APP_DEPLOY` to stop deploys. To take the address down, delete the Worker `project6581-app` in the Cloudflare dashboard; its DNS record goes with it.
