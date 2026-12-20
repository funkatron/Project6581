# project6581.com: the Project6581 website

Status: **planned, not scheduled.** Edward, 2026-12-20: "Write the website plan, after reviewing marketing chats we've had." Nothing here is built.

Shared rules, including "art board everything first, with options": [Meade Street marketing sites guide](https://github.com/funkatron/meadestreet-handbook/blob/main/marketing-sites.md) (the "handbook"). This plan holds only what is specific to Project6581. Where the two disagree, the handbook wins. Say so, and fix this plan.

ROADMAP entry: "Planned: a website for SID Studio (not scheduled)" (the site itself uses the name Project6581; see R5).

## 1. Goal

A one-page static website at **https://project6581.com/** that shows what Project6581 is, lets people hear it, and sends them to the free web app. Before paid apps exist it also collects email signups ("Hear about new releases").

## 2. Product intake (Edward, 2026-12-20)

The handbook's intake questions, answered. Don't ask these again.

| Topic | Answer |
| --- | --- |
| Name on the page | **Project6581**, everywhere. (The app's header says "SID Studio"; see risk R5.) |
| Domain | **project6581.com**, already bought in Cloudflare. The site sits at the root. |
| Pricing | **Free web app now; paid apps later.** The main button opens the free app. Paid apps show as "coming soon" with **no price**. |
| Where it sells | Free: the web app at https://funkatron.github.io/Project6581/ (until it moves, see 3). Paid stores: open. |
| Status and dates | **Not scheduled.** No launch date. |
| Audience | **C64 music fans and chiptune makers, and musicians who want the SID as a playable instrument** (iPad or desktop, MIDI in). One-line draft for the copy pass: "The Commodore 64's SID chip, as an instrument you can play." DRAFT. |
| Headline | **"Real C64 sound. A full studio. On iPad and desktop."** DRAFT (Edward, 2026-12-20, S3). The three points as one line. No "in your browser": the apps are the long-term target, so the line must stay true once they ship. |
| Six SIDs | **Six SID chips: three for synths, three for drums** (Edward, 2026-12-20). A real C64 has one SID, so its three voices are shared between melody, bass and drums. Project6581 gives the synth three whole chips and the drums three more, which brings out more from the SID. Its own block (3b), right under the hero; not the headline (Edward, S3: a producer may not know what a SID is). DRAFT line: "A C64 has one SID. Project6581 gives you six: three play your synths, three play your drums. Nothing is shared." |
| Three points | 1. **Real SID emulation:** the 6581 and 8580 models, emulated with reSIDfp. 2. **A full studio:** synth, phrase sequencer, drum machine and effects chains. 3. **Factory sounds and drums:** ready-made bass, leads, drums and sound effects to start from. |
| Must not claim | Nothing beyond the handbook rules: no "the only", "the best", "the most accurate", no "official", and no Commodore logo. Don't claim the iPad dropout-free (see ROADMAP: rare short system stalls on iPad). |
| Compatibility | Today: iPad Safari and desktop Chrome (the site doesn't mention landscape; Edward, 2026-12-20). MIDI keyboards over Web MIDI on desktop. iPad MIDI: don't claim it (ROADMAP Step G is open). Planned apps (Edward, 2026-12-20): **iPad, Mac, Windows and Linux**, shown as "Coming" with no date or price. |
| Proof and assets | **App screen recordings and screenshots** (made by an agent in a browser), **audio samples** (factory sounds and drum kits; some exist in `docs/listening-samples/`), **tester quotes** (Edward supplies, with permission). |
| License and source | **GPL v2** (`LICENSE`); source at https://github.com/funkatron/Project6581. |
| AI line | **Not on this site** (Edward, 2026-12-20, S3). An exception to the handbook's AI disclosure rule, noted in the handbook. No hardware line either: Edward finds "tested by hand" unpersuasive. |
| Why we made it | DRAFT, in the studio's "we" (Edward, 2026-12-20): "We've loved the SID's sound since elementary school. This is the instrument we always wanted." Names no person (handbook). |
| Languages | English only (handbook default; not asked). |
| Mailing list | The shared Buttondown list, no tag (handbook decision 3). |

Still open (handbook decisions, shared by all sites): decision 2 (repositories) and decision 4 ("who made this"). This plan uses the handbook defaults: **one repo per site**, and an **"about the studio" line with no personal name**. If Edward decides otherwise, change 4.1 and block 9.

## 3. Out of scope

- Moving the app itself to project6581.com. The app stays at https://funkatron.github.io/Project6581/. Every "Open Project6581" link points there. To move it later, change one constant (`APP_URL` in 5.3) and add a redirect on the GitHub Pages side.
- A user guide, a docs site, a changelog page or a blog. (The README and in-app help cover usage.)
- Store buttons and prices. They come at paid launch; the handbook's "At launch" step covers it.
- Social media, comments, analytics beyond Cloudflare Web Analytics (and that only if Edward asks).
- A meadestreetllc.com home page (handbook: after two products are live).
- Playing the real SID engine inside the website. Samples are recorded WAV/MP3 files.

## 4. Assumptions

1. **Hosting is Workers Static Assets with Workers Builds.** Cloudflare's docs (read 2026-12-20) say: "For new static sites and full-stack applications, start with Cloudflare Workers", and "For new Git-connected web applications, use Workers Builds, which supports ... static assets, and preview URLs." Pages is the older path. This settles the handbook's "Not verified: which Cloudflare static-hosting product" item; update the handbook.
2. **Buttondown username is not known yet.** Step S5 needs it. Until then the form `action` uses the placeholder `BUTTONDOWN_USER` and the form is hidden (see 5.5).
3. **Audio can be recorded from the app** with its own recorder (Prefs → Recording → WAV), or with the existing Node scripts (`npm run drum-audio:record`). Files are encoded to MP3 128 kbps for the site; the WAVs stay out of the site repo.
4. **The app design system (SID Studio v2) supplies the look:** black panels, the per-SID tints, the app's fonts if their license allows self-hosting. The site has its own repo, so the tokens are **copied**, not imported, into `css/site.css`.

## 5. Design

### 5.1 Repository

- New repo **`funkatron/project6581-site`**, private until go-live, created from **`funkatron/project-template`** (handbook). Only Edward can create it (the agent offers it with the new-repository form).
- Layout, all plain files, no build step:

```
project6581-site/
  README.md            what this is, how to preview locally (python3 -m http.server)
  LICENSE              site code: MIT; media: © Meade Street LLC (state both in README)
  AGENTS.md            from project-template, plus "follow the handbook" link
  wrangler.jsonc       Workers Static Assets config (5.2)
  package.json         pins wrangler (Workers Builds uses this version); scripts: check
  public/
    index.html         the page (5.4)
    privacy.html       privacy note (handbook "Privacy and legal")
    404.html           short "not found" page with a link home
    _headers           cache and security headers (5.2); not served as a file
    css/site.css       all styles (5.6)
    js/samples.js      sample player (5.7), the only script
    fonts/             self-hosted WOFF2 files
    media/             hero.mp4, hero-poster.avif/.webp, screenshots, og.png
    audio/             samples as .mp3, plus samples.json (5.7)
    favicon.svg, favicon.ico, apple-touch-icon.png
  scripts/
    check.mjs          size and link checks (5.8)
```

### 5.2 Cloudflare

Checked against Cloudflare's docs on 2026-12-20 (Workers static assets, Workers Builds, Worker Previews, Custom Domains, limits).

`wrangler.jsonc`:

```jsonc
{
  "name": "project6581-site",
  "compatibility_date": "<the day S2 runs>",
  "workers_dev": true,
  "previews": {},
  "assets": {
    "directory": "./public",
    "not_found_handling": "404-page",
    "html_handling": "auto-trailing-slash"
  }
}
```

How it serves:
- **No Worker script, assets only.** Static asset requests are free and unlimited on every plan, and storage is free. The free plan allows 20,000 files per version and 25 MiB per file; the site is far under both.
- **Clean URLs.** With `auto-trailing-slash` (the default), `privacy.html` is served at **`/privacy`**, and a request for `/privacy.html` is redirected there. So every internal link uses `/privacy`, never the `.html` name. `check.mjs` (5.8) enforces it.
- **404.** `not_found_handling: "404-page"` serves `public/404.html` with status 404 for any path with no file.
- **Caching.** Cloudflare's default for assets is `Cache-Control: public, max-age=0, must-revalidate` with an `ETag`, so browsers revalidate every file. `public/_headers` sets long caching only for files whose names change when their content changes (put a short hash or version in media, font, audio and CSS file names, for example `site.3f2a.css`), and adds basic security headers:

```txt
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/media/*
  Cache-Control: public, max-age=31536000, immutable
/audio/*
  Cache-Control: public, max-age=31536000, immutable
/css/*
  Cache-Control: public, max-age=31536000, immutable
https://:sub.:subdomain.workers.dev/*
  X-Robots-Tag: noindex
```

HTML keeps the default (always revalidated), so a merge shows up at once. The last rule keeps the workers.dev and Preview hosts out of search results.
- **Video needs care: no byte ranges.** Workers static assets ignore the `Range` header: they return `200` with the whole file, never `206 Partial Content`. Cloudflare's docs name Safari video playback as a client that needs ranges, so the hero clip may not play or loop on iPad Safari. **Chosen: option 2, R2 (Edward, 2026-12-20).** Test on Edward's iPad in S7. The options were:
  1. A tiny Worker for `/media/*.mp4` only. Add `"main": "src/worker.js"`, `"binding": "ASSETS"` and `"run_worker_first": ["/media/*.mp4"]`. The Worker fetches the file with `env.ASSETS.fetch()` and answers a `Range` request with `206`, `Content-Range` and `Accept-Ranges: bytes` (about 40 lines plus a test). Every other path stays a free static request. Video requests count toward the free plan's 100,000 Worker requests a day; past that they get `429`, so the poster image must look right on its own.
  2. **Chosen.** Put the clip in an R2 bucket on a `media.project6581.com` custom domain (R2 serves ranges). No code, but a second product and a second place to upload files. In S2: create bucket `project6581-media`, connect the custom domain `media.project6581.com` (R2 → bucket → Settings → Custom Domains), and keep the `r2.dev` public URL off. Upload with `npx wrangler r2 object put project6581-media/<file> --file <path> --remote`, using hashed file names. Add a CORS rule only if the page ever fetches the clip from script; a plain `<video src>` does not need one. The hero's `<video>` points at `https://media.project6581.com/<file>`. Check: `curl -sI -H 'Range: bytes=0-1' https://media.project6581.com/<file>` returns `206`.
  3. No video: an animated AVIF/WebP, or the poster image plus the **Hear it** button. Simplest, but a weaker hero.

Deploying (Workers Builds):
- Connect the GitHub repo to the Worker in the dashboard. Production branch `main`. **Build command: none.** **Deploy command:** `npx wrangler deploy` (the default). Each merge to `main` deploys at once, so merging is the deploy, and Edward OKs every merge (handbook).
- **Previews:** turn on **Enable Preview Builds** (Settings → Build → Branch control). New Workers use Worker Previews: the preview command is `npx wrangler preview`, which needs **Wrangler 4.135.0 or later** pinned in `package.json` (Workers Builds uses that version). Each branch gets a stable Preview URL, and Cloudflare posts it on the pull request. `wrangler preview` refuses to run unless `wrangler.jsonc` has a `"previews"` block, even an empty one (found in S2: the first preview build failed without it). A Preview needs a host: `workers_dev: true` puts Preview URLs on `workers.dev`. They are public to anyone with the link; protect them with Cloudflare Access only if Edward wants.
- **Custom domain:** the domain was bought through Cloudflare, so its zone and DNS are already there. Add **project6581.com** as a Custom Domain on the Worker (Settings → Domains & Routes). Cloudflare creates the DNS record and the certificate. It fails if the hostname already has a CNAME record, so check DNS first.
- **www:** Custom Domains match one exact hostname, so `www` needs its own setup: a proxied DNS `A` record `www → 192.0.2.1` (a placeholder address; Cloudflare answers before any origin) and a Single Redirect rule: hostname equals `www.project6581.com` → `concat("https://project6581.com", http.request.uri.path)`, status 301, keep the query string.
- **Analytics:** off. Cloudflare Web Analytics only if Edward asks (S9), and then the privacy page changes too.

### 5.3 Constants used in the page

Literal values in `public/index.html`. Change them here, then in the HTML.

| Name | Value |
| --- | --- |
| `APP_URL` | `https://funkatron.github.io/Project6581/` |
| `SOURCE_URL` | `https://github.com/funkatron/Project6581` |
| `CONTACT` | `info@meadestreetllc.com` |
| `BUTTONDOWN_FORM` | `https://buttondown.com/api/emails/embed-subscribe/BUTTONDOWN_USER` |
| Canonical | `https://project6581.com/` |

### 5.4 Page outline (handbook standard, filled in)

Every block holds something to look at. All copy is DRAFT until S6.

| # | Block | Content | Visual |
| --- | --- | --- | --- |
| 1 | Headline | Black bar with the "PROJECT6581" wordmark ("6581" in accent) and an "Open the app" link. Poster headline (intake), three lines: ink, `--l2`, `--l3`. The six SID tint stripes. One line of intro ("a synth studio built on six emulated SID chips…"), "Free in your browser today. iPad and desktop apps are coming.", **Open Project6581** (`APP_URL`, new tab off) and **Hear it**. | Hero clip under it, full content width (block 2) |
| 2 | Hero clip | ~10 s, muted, looping: the SYNTH page with a preset playing, the scopes moving, then DRUMS stepping. A visible **Hear it** button plays the matching audio (never autoplay sound). | `media/hero.mp4` + poster |
| 3 | Try it / sign up | Module with an orange band "Try it now". Left: "Free in your browser today. The iPad and desktop apps are coming. Hear when they're out.", **Open Project6581** (again), the email form (5.5). Right: the DRUMS page in an iPad frame (plain rounded rectangle, not an Apple device image). | DRUMS screenshot |
| 3b | Six SIDs | Big heading "Six SIDs.", the intake line, then six solid colour columns (SID 1–6 tints), each with "SID n" in large display type, its role (Synth, Kick, Snare, Cymbals) and that SID's real card underneath (multiply blend). "← Synth / Drums →" under the columns. Phone: 3 × 2 grid. | Six card crops: SYNTH oscillator columns, DRUMS SID 4–6 columns |
| 4 | Three points | Module "What's inside". Alternating rows: big number (01–03 in SID 1–3 tints), title in display type, one line; the screenshot switches sides each row, with a hard ink offset shadow. (1) Real C64 sound: the 6581/8580 choice; (2) A full studio: the SEQ page; (3) Factory sounds and drums: the preset library (see R9). | Three screenshots |
| 5 | Hear it | Module "Hear it", "Nothing plays until you press." Grid of cards, three per row on desktop: round play button, title, length · chip model, waveform under. The playing card has an accent outline. 6–8 samples (bass, lead, arp phrase, drum kit groove, sound effect, 6581 vs 8580 of the same patch). | Waveform image per sample (5.7) |
| 6 | Works on | Module "Works on". Table, one row per platform, columns **App** and **Try it now**: iPad · Coming · Safari; Mac · Coming · Chrome; Windows · Coming · Chrome; Linux · Coming · Chrome. Under it: "MIDI keyboards work in the desktop browser today. Hear when the apps are out." (links to the form). | Icon-free text table |
| 7 | Proof | Module "From testers": two quote cards with an accent left rule, name and what they make under each. Hidden until there is at least one quote (Edward supplies, with permission). | Quote cards |
| 8 | How it's made | Module "How it's made": a wide crop of the FX page, then three columns: **reSIDfp** (the SID emulation, compiled to WebAssembly), **Open source** (GPL v2, `SOURCE_URL`), **Why we made it** (the intake line). No AI line and no hardware line (intake). | FX page, wide crop |
| 9 | About | Inside the tall footer: the six tint stripes, then "Made by Meade Street, a small studio in Indiana." in large display type (handbook decision 4 default, DRAFT). | none |
| 10 | Footer | Same dark band as block 9: © Meade Street LLC · `CONTACT` · Source and license (`SOURCE_URL`) · Privacy (`/privacy`) · "Commodore 64 is a trademark of its owner; Project6581 is not affiliated." | none |

`404.html`: the bar, a label "404", the display heading "This page / is silent." over a flat orange line, "There's nothing at this address.", **Go to the home page**, then the footer. `privacy.html`: the bar, a "Privacy" heading and three modules (This site, Email signup, The app), then the footer; its text is DRAFT and must say only what the site really does.

Art boards: https://claude.ai/artifact/KdzzFciFLwshXJRPE3cbjJ (the "Chosen" boards, 2026-12-20). Rounds 1 and 2 are on the same canvas.

### 5.5 Signup form

Plain HTML, no script:

```html
<form action="BUTTONDOWN_FORM" method="post" target="_blank" class="signup">
  <label for="email">Email address</label>
  <input id="email" name="email" type="email" autocomplete="email" required>
  <input type="hidden" name="embed" value="1">
  <button type="submit">Notify me</button>
  <p class="signup__note">One email when apps are out. Unsubscribe any time. <a href="/privacy">Privacy</a></p>
</form>
```

Until `BUTTONDOWN_USER` is known, the form has the `hidden` attribute and block 3 shows only the app button. No tags (handbook decision 3).

### 5.6 Look

Chosen on the S3 art boards (Edward, 2026-12-20): the poster hero, six colour columns and fonts of the "print poster" option, on the "studio panel" option's app colours and module style, with a C64-blue dark mode. Art boards: https://claude.ai/artifact/KdzzFciFLwshXJRPE3cbjJ

- **Light mode: the app's C64C light tokens** (Project6581 `design/ui2/tokens.json`), copied into `:root` in `css/site.css` with a comment naming that file: `--bg #e9e1d3`, `--card #ded4c3`, `--ink #2a2622`, `--muted #5f574e`, `--rule #c9531f` (module outlines), `--band #c64a17` / `--band-ink #fff6ec` (module header bands), `--bar #2a2622` / `--bar-ink #f3ebe2`, `--accent #e2571c`, headline line colours `--l2 #c64a17` and `--l3 #2f8f7a`, buttons `--btn #2a2622` / `--btn-ink #f3ebe2`.
- **Dark mode: C64 blue** (`@media (prefers-color-scheme: dark)`), the site's own blue, not the C64 palette: `--bg #1d2470`, `--card #262f86`, `--ink #e3e8ff`, `--muted #a9b3f0`, `--rule #5a6ae0`, `--band #4a6fe3`, `--band-ink #ffffff`, `--bar #141a55`, `--bar-ink #e3e8ff`, `--accent #8fa6ff`, `--link #b9c6ff`, `--l2 #8fa6ff`, `--l3 #f0b93a`, `--btn #e3e8ff`, `--btn-ink #1d2470`. Check AA contrast for every pair in S4.
- **SID tints, both modes:** `--sid1 #d6452f`, `--sid2 #e0a526`, `--sid3 #2f8f7a`, `--sid4 #3d6f5f`, `--sid5 #8b5e48`, `--sid6 #6a5d82`. Text on SID 2 (amber) is ink, not white.
- **Fonts (all OFL, self-hosted WOFF2, latin subset only):** **Big Shoulders Display** 800/900 for headings, big numbers and buttons (uppercase); **Work Sans** 400/600/700 for text; **IBM Plex Mono** 500/600 for small labels, sample lengths and the DRAFT tag. Files from the `@fontsource` npm packages (`big-shoulders-display`, `work-sans`, `ibm-plex-mono`); copy each `OFL.txt` into `fonts/`.
- **Page style:** below the hero, each block is a module like the app's: 1 px `--rule` outline, a full-width `--band` header with the block name in Big Shoulders, uppercase. The hero and the six-SID block are open poster blocks with no outline. No shadows except the offset shadow on block 4's screenshots.
- The app screenshots stay in the light theme in both modes (Edward: no dark-theme screenshots).
- Works at 320 px with no sideways scroll. Tap targets 44 px or more. Visible focus. AA contrast.
- No carousels, no autoplaying sound, no pop-ups.

### 5.7 Sample player (`public/js/samples.js`)

- `public/audio/samples.json`: `[{ "id": "bass-1", "title": "Bass: Filter pluck", "file": "bass-1.mp3", "seconds": 6, "model": "6581" }, ...]`.
- The HTML lists every sample as a `<button type="button" data-sample="bass-1" aria-pressed="false">` with the title and length, so the list reads without script.
- `samples.js` (≈60 lines, no libraries): one shared `Audio` element. Pressing a button sets `src`, plays, sets `aria-pressed="true"` on it and `false` on the others. Pressing it again pauses. `ended` resets the button. Errors set the button's text to "Couldn't play" for 3 s.
- Each button shows a static waveform image (`audio/<id>.svg`), made once by a Node script in S7. Nothing is drawn at runtime.
- Total audio under 1.5 MB (8 × ~6 s at 128 kbps ≈ 0.8 MB).

### 5.8 Checks (`scripts/check.mjs`)

Run with `node scripts/check.mjs`; exits non-zero on failure. CI runs it on every PR (GitHub Actions, `node-version: 22`).
- Every `href`/`src` under `public/` that points inside the site resolves to a file.
- The `public/` total is under 5 MB; `media/hero.mp4` is under 3 MB.
- Every `<img>` has `alt`, `width` and `height`; the page has `lang`, `<title>`, meta description, canonical and Open Graph tags.
- No file contains `DRAFT` once S6 is done (flag `--final`).
- The page mentions the six-SID lead message ("six SID" appears in `index.html`, case-insensitive).
- No internal link ends in `.html` (Cloudflare serves `/privacy`; 5.2).
- Every file under `media/`, `fonts/`, `audio/` and `css/` has a hash or version in its name, since `_headers` caches them for a year.

## 6. Steps

One pull request each, in the site repo unless stated. Commits as Edward, no agent attribution (Project6581 AGENTS.md). Ask Edward before every merge.

**S0. Write down intake (this plan).** Done: this file is on `main` and ROADMAP links it. Also update the handbook's "Product site plans" table: Project6581 → this file. Also update the "Not verified" Cloudflare line, citing 4.1. That is a PR in `funkatron/meadestreet-handbook`.

**S1. Repo.** Edward creates `funkatron/project6581-site` from `funkatron/project-template` (agent offers the form). PR: README, LICENSE, AGENTS.md link to handbook, `public/index.html` placeholder ("Project6581: coming soon" + `APP_URL` link), `public/404.html`. Done when `python3 -m http.server -d public` serves both pages locally.

**S2. Cloudflare.** **Done 2026-12-20** (site repo PRs #2 and #3). The site serves at https://project6581.com/ and https://project6581-site.funkatron.workers.dev/, `www` redirects with a 301, PRs get Preview URLs, and R2 bucket `project6581-media` serves https://media.project6581.com/ (test file `range-test.txt`; delete it once the hero clip is up). Not yet checked from a browser: `/nope` returning 404 on the live domain, and a range request to media returning `206`; check both in S7. Add `wrangler.jsonc`, `package.json` (Wrangler 4.135.0 or later) and `public/_headers` (5.2). In the Cloudflare dashboard (Edward, or the agent through the Cloudflare connector where it can): create the Worker from the repo with Workers Builds, production branch `main`, no build command, Preview Builds on. Attach the Custom Domain `project6581.com`; add the `www` DNS record and redirect rule. Create the R2 bucket `project6581-media` on `media.project6581.com` (5.2). Done when https://project6581.com/ serves the placeholder over HTTPS, `/privacy` serves the privacy page and its `.html` name redirects there, an unknown path returns the 404 page with status 404, `curl -sI https://www.project6581.com/x` returns a 301 to `https://project6581.com/x`, a test PR shows a Preview URL in its comments, and a range request to a test file on `media.project6581.com` returns `206`.

**S3. Art boards (everything first, with options).** Handbook rule: nothing is built that hasn't been chosen on an art board. Make Design artifacts that draw the whole page, every block in 5.4, plus `privacy.html` and `404.html`, at 390 px (phone) and 1280 px (desktop), in light and dark, with real app screenshots. Show **two or three options for each choice**, side by side:
- overall direction (for example: dark studio panel look, light print-poster look, C64 blue-screen nod),
- display and text font pairs (5.6),
- colour use from the app tokens,
- the hero (block 2) and the six-SID block (3b) layouts,
- each other block's layout.

Edward picks or mixes. Repeat rounds until every block has a pick. Done when Edward has chosen an option for every block, and 5.6 and 5.4 of this plan record the choices (fonts, tokens, layout per block) with the art board link. **Done 2026-12-20** in two rounds: https://claude.ai/artifact/KdzzFciFLwshXJRPE3cbjJ. The mockups' HTML is a reference only; S4 writes the site's own markup.

**S4. Page skeleton**, built to the chosen art boards (S3) and nothing else. `index.html`, `privacy.html`, `css/site.css` with all ten blocks (5.4), DRAFT copy, placeholder images at the final sizes, the hidden form (5.5), `scripts/check.mjs` and its CI job. Done when `node scripts/check.mjs` passes, the W3C validator shows no errors, a 320 px Playwright screenshot has no sideways scroll (`document.documentElement.scrollWidth <= 320`), and Lighthouse mobile accessibility is 95+.

**S5. Signup.** Edward gives the Buttondown username. Set `BUTTONDOWN_FORM`, remove `hidden`. Done when a test address gets Buttondown's confirmation email and shows in the list after confirming.

**S6. Copy pass.** Edward approves each block's text, one block at a time, in a Doc or in the PR. Done when `node scripts/check.mjs --final` passes (no `DRAFT`).

**S7. Real assets.** Work in the Project6581 repo checkout, on desktop Chromium with Playwright:
- Screenshots at 2× of SYNTH (synth SID 1–3 cards), DRUMS (drum SID 4–6 cards), the six-SID image for block 3b, FX and the preset library, in the light theme, saved as AVIF + WebP.
- Hero clip: a screen capture of SYNTH playing a factory preset then DRUMS running, 10 s, 1280×720, H.264, muted, `ffmpeg -crf 28`, under 3 MB; poster from its first frame.
- Audio: record each sample from the app (Prefs → Recording → WAV), trim to ~6 s with a 50 ms fade, encode `ffmpeg -b:a 128k` to MP3, then make the waveform SVGs.
- OG image 1200×630 from the hero poster with the name.
- Done when the hero plays muted inline on Edward's iPad, every sample plays on iPad Safari and desktop Chrome, and `public/` is under 5 MB.

**S8. Share preview.** Done when pasting https://project6581.com/ (preview URL first) into iMessage or Slack shows the right title, description and OG image.

**S9. Go live.** With Edward's OK: merge to `main`, make the repo public if Edward wants (the site source is not secret), turn on Cloudflare Web Analytics only if Edward asks. Done when the live page matches the last preview and every link resolves (`node scripts/check.mjs` plus a manual click-through of external links).

**After S9, in the Project6581 repo:** add a project6581.com link to the README and to the app's Studio menu (small JS/UI change, patch bump). Mark the ROADMAP item done.

## 7. Risks

- **R1. Cloudflare product changes.** If Workers Builds can't make Preview URLs for this repo, use Pages with Git integration instead (same `public/` folder, build command `exit 0`, output `public`). Check first: the Preview URL in S2. Cloudflare's docs change often (Worker Previews arrived in September 2026), so re-read 5.2's pages at S2.
- **R2. Buttondown embed blocked or changed.** If the form post fails, check the current embed docs before adding any script. The form must stay plain HTML.
- **R3. Fonts.** The display face must allow self-hosting and web embedding. Check the license file before adding it to `fonts/`.
- **R4. Trademarks.** "Commodore", "C64" and "SID" only describe what it emulates. Never in the logo, the product name styling or the domain. The footer disclaimer stays.
- **R5. Two names.** The site says Project6581; the app header says SID Studio. Visitors who click through see a different name. Decide before S6 whether the app header changes to Project6581 (a Project6581-repo change), or the site explains "Project6581 opens as SID Studio". Ask Edward at the start of S6.
- **R6. iPad stalls.** Rare short dropouts on iPad are parked as a system issue (ROADMAP). Copy must not promise flawless iPad playback.
- **R7. Large media.** If the page goes over 5 MB, shorten the hero first, then drop the AVIF fallback sizes, then cut samples to 6.
- **R8. The six-SID claim.** Say what is true: six emulated SID chips running together, three for the synth and three for the drums, with nothing shared. Don't say a real C64 "can't" do drums and synths together (trackers do it with one chip). The point is that you don't have to share.
- **R9. Real names in screenshots.** The preset library lists factory presets named after real composers. Before S7, crop the library shot so no person's name shows, or ask Edward whether naming them is fine.
- **R10. Video on iPad.** Static assets don't serve byte ranges, and Safari needs them for video (5.2); the clip is served from R2, which does. Until the chosen fix is tested on Edward's iPad, the hero must look right as a still poster.

## 8. Still to do (checklist)

Tick items here as they are done, in the PR that does them. Edward reviews every item marked **(Edward)**.

### Decisions

- [ ] Buttondown username, for the signup form (S5). **(Edward)**
- [ ] R5: does the app header change from "SID Studio" to "Project6581", or does the site explain the two names? Before S6. **(Edward)**
- [ ] R9: crop real composer names out of the preset library shot, or confirm they may show. Before S7. **(Edward)**
- [ ] The "we" voice in "Why we made it" and the about line: confirm it settles handbook decision 4 ("who made this") for this site. **(Edward)**
- [ ] Tester quotes, with each tester's permission. Block 7 stays hidden until there is one. **(Edward)**
- [ ] Which 6–8 samples go in "Hear it". **(Edward)**
- [ ] Make the site repo public at go-live, or keep it private (S9). **(Edward)**
- [x] Hero video on iPad: R2 on `media.project6581.com` (Edward, 2026-12-20; 5.2, R10).
- [ ] Preview URLs: public on workers.dev (default), or behind Cloudflare Access. **(Edward)**

### Copy to approve (S6, one block at a time)

Every line on the art boards is DRAFT.

- [ ] Hero: headline, intro line, "Free in your browser today. iPad and desktop apps are coming.", button labels. **(Edward)**
- [ ] Try it now, and the signup note ("One email when the apps are out…"). **(Edward)**
- [ ] Six SIDs line, checked against R8 (say "nothing is shared", never "a C64 can't"). **(Edward)**
- [ ] The three points: titles and one-liners. **(Edward)**
- [ ] Hear it: intro and every sample title. **(Edward)**
- [ ] Works on: table rows and the MIDI line. Nothing about iPad MIDI until ROADMAP Step G is done. **(Edward)**
- [ ] How it's made: reSIDfp, Open source and "Why we made it". **(Edward)**
- [ ] About, footer and trademark line. **(Edward)**
- [ ] Privacy page: every sentence must match what the built site really does (no cookies, no analytics unless S9 turns them on, Buttondown for email, Cloudflare request logs). **(Edward)**
- [ ] 404 text. **(Edward)**

### Screenshots and media to review (S7)

The art boards use placeholder screenshots of the current app on the Init preset. Every final image is retaken and shown to Edward before it goes in.

- [ ] Retake SYNTH, SEQ, DRUMS, FX and the preset library from the app version current at S7, light theme, 2×, with a real factory preset and kit loaded (not Init), so the cards show interesting settings. **(Edward reviews each)**
- [ ] The six SID card crops for block 3b: same height, none cut through a control, each on its own tint. **(Edward)**
- [ ] The DRUMS shot in the iPad frame (block 3) and the wide FX crop (block 8). **(Edward)**
- [ ] The library shot with R9 settled. **(Edward)**
- [ ] Hero clip: 10 s, muted, loops, under 3 MB; plays inline on Edward's iPad; the "Hear it" audio matches it. **(Edward watches it)**
- [ ] Audio samples: Edward listens to each; levels matched; each under ~200 KB. **(Edward)**
- [ ] Waveform SVGs match their samples.
- [ ] OG image 1200×630; check how it looks in an iMessage or Slack preview (S8). **(Edward)**

### Build checks (S4, S8)

- [ ] Built page matches the "Chosen" art boards in light and C64-blue dark, at 390 and 1280 px. **(Edward compares)**
- [ ] AA contrast for every text and background pair in both modes, including links on blue and ink text on the amber SID 2 column.
- [ ] No sideways scroll at 320 px; tap targets 44 px or more; visible focus.
- [ ] Lighthouse mobile accessibility 95 or more; W3C validator clean; `node scripts/check.mjs` passes.
- [ ] Each font's `OFL.txt` is in `fonts/` (R3).
- [ ] Checked on Edward's iPad and a phone, light and dark. **(Edward)**
- [ ] Privacy page and 404 checked in dark mode (the art boards show privacy in light only).
- [ ] Hero clip plays and loops on Edward's iPad from the live site, not just locally (R10). **(Edward)**
- [ ] Response headers checked with `curl -sI`: long cache on hashed files, `max-age=0` on HTML, `X-Robots-Tag: noindex` on workers.dev.

### After go-live

- [ ] Add a project6581.com link to the Project6581 README and the app's Studio menu (patch bump).
- [ ] Mark the ROADMAP website item done.
