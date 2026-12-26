# The studio on Cloudflare (app.project6581.com)

Status: **prepared, not live.** Nothing is deployed until the switch in step 3 is on.

The studio stays at https://funkatron.github.io/Project6581/. This adds a second copy of the same build at **https://app.project6581.com**, served by a Cloudflare Worker with static assets (`workers/app/`). The marketing site at https://project6581.com/ is a different repository and is not touched.

## Why a second address

- Cloudflare can send the two headers that make the page cross-origin isolated (`workers/app/_headers`). GitHub Pages cannot. Shared memory for threaded render needs them (`agents/shared-memory-render-plan.md`).
- It is the address the app can keep when it has its own domain.

## What to know first

- **Saved sounds do not carry over.** Browsers keep saved sounds, kits and settings per address. A browser that opens app.project6581.com starts empty; the GitHub Pages address keeps what it has. Export from one and import in the other to move them.
- **The name is long-lived** for the same reason: changing it later empties everyone's saved sounds again.
- **Send to support** needs the diagnostics Worker to accept the new address. `ALLOWED_ORIGINS` in `workers/diagnostics-mail/src/index.js` lists it; that Worker must be deployed again (`npx wrangler deploy` in `workers/diagnostics-mail`) for the change to take effect.

## How a deploy runs

The `cloudflare` job in `.github/workflows/pages.yml` runs after `build` on every push to `main`. It takes the `_site` folder that GitHub Pages gets, adds `_headers`, and runs `wrangler deploy --config workers/app/wrangler.jsonc`. The first deploy creates the Worker, the DNS record for `app.project6581.com` and its certificate (`custom_domain: true`).

## One-time setup

1. Cloudflare dashboard → My Profile → API Tokens → Create Token → template **Edit Cloudflare Workers**; limit it to the account and to the zone `project6581.com`.
2. GitHub → repository Settings → Secrets and variables → Actions → **Secrets**: add `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID`.
3. Same page → **Variables**: add `CLOUDFLARE_APP_DEPLOY` with the value `on`. The job is skipped without it.
4. Run the **Deploy SID Studio** workflow (or merge anything to `main`).

Done when:

```sh
curl -sI https://app.project6581.com/ | grep -i -E "^HTTP|cross-origin"
```

shows `200` and both `Cross-Origin-` headers, the studio plays a note there, and Diagnostics → Send to support returns "sent" (after the diagnostics Worker is deployed again).

## Turning it off

Delete the variable `CLOUDFLARE_APP_DEPLOY` to stop deploys. To take the address down, delete the Worker `project6581-app` in the Cloudflare dashboard; its DNS record goes with it.
