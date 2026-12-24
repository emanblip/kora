# Kora — showcase website

A single-page site that presents the Kora app: what it does, real app screens, the 30-second film, features, free AI sources, privacy, ways to use it and common questions.

- **Hosting:** Freebuff Sites project `Kora` (site id `c7a1f3d2-58b4-4c9e-a1d6-2f7b9e4c8a13`). The `preview` environment holds the latest staged build but is **not published**: the “Open Kora” buttons point to the local app, so a public copy would have dead links until Kora has a public URL.
- **Production URL:** <https://kora-dkb3wl.freebuff.site/> (reserved, not published yet). The page metadata, `robots.txt` and `sitemap.xml` already use this address.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page: semantic HTML, social and search metadata, JSON-LD app data, inline SVG icon sprite. |
| `styles.css` | All styles: brand tokens, layout, responsive rules, reduced-motion support. |
| `app.js` | Header scroll state, reveal-on-scroll, and the film player (play overlay, chapter jumps, progress bar). |
| `assets/fonts/` | Fraunces (normal + italic) and DM Sans, copied from `store/promo/assets/fonts/`. |
| `assets/img/*.webp` | Five app screens from `store/screenshots/` as WebP (307 KB in total; the PNG set is 1.9 MB). |
| `assets/icon.svg`, `assets/apple-touch-icon.png` | Favicon and a 180 × 180 home-screen icon on the brand cream. |
| `assets/film.mp4` | The 30-second promo film with English captions inside the file (soft `mov_text` track). Copy of `store/promo/kora-promo-30s.mp4`; `stage.mjs` stops if the two differ. |
| `assets/film.vtt`, `assets/poster.jpg` | Caption track (copy of `store/promo/kora-promo-30s.vtt`) for the player and the poster image. |
| `assets/og.png` | Share image, 1200 × 630, rendered by `build/og-render.mjs` from `build/og.html`. |
| `robots.txt`, `sitemap.xml` | Crawler rules and the one-page sitemap. |
| `worker.mjs` | Cloudflare Worker entry for hosting: serves the static files and adds byte-range support (206, 416, `If-Range`) for the film. |
| `build/serve.mjs` | Local preview server with byte-range support. |
| `build/stage.mjs` | Checks that the film and VTT match `store/promo/`, then copies only the public files into `store/website/dist/` for hosting. |
| `build/set-urls.mjs` | Sets the site URL and the app URL in one command. |
| `build/og.html` | Source of the 1200 × 630 share image. |
| `build/og-render.mjs` | Renders `build/og.html` to `assets/og.png` with Playwright. |
| `deploy.json` (repo root) | Freebuff Sites manifest: worker `store/website/worker.mjs`, assets `store/website/dist`. |

Local use needs no build step, no dependencies and no external requests. All fonts, images and video are local. `build/stage.mjs` is only needed before a hosted deploy.

## Preview

```bash
node store/website/build/serve.mjs 4174
# http://127.0.0.1:4174/
```

## Hosting

```bash
node store/website/build/stage.mjs   # check the promo copies, then copy the public files to store/website/dist/
```

Then deploy `deploy.json` (repo root) to the site's `preview` or `production` environment and publish that environment.

- Status: the latest build is deployed to the `preview` environment but **not published**. It was published and checked first, then unpublished because the app buttons need a public Kora URL. Production has not been published.
- To go live: first host Kora at a public HTTPS address (see [`../../DEPLOY.md`](../../DEPLOY.md)), then run `node store/website/build/set-urls.mjs --site https://kora-dkb3wl.freebuff.site --app <public app URL>`, `node store/website/build/stage.mjs`, deploy to `production` and publish it. The reserved production URL is <https://kora-dkb3wl.freebuff.site/>.
- `deploy.json` at the repo root is the Sites manifest. Only `store/website/dist/` is uploaded; `build/`, this README and `worker.mjs` return 404 on the hosted site.
- `worker.mjs` answers byte-range requests itself. Freebuff Sites static assets sent the full 14 MB file for a `Range` request, which left the video non-seekable (chapter jumps did nothing). The worker returns `206 Partial Content` with `Content-Range`, `416` for ranges outside the file, and the full file when an `If-Range` validator is stale. Inside the worker the asset response has no `Content-Length`, so a range request reads the asset once to learn its total size (14 MB, well inside the worker memory limit).
- Share image: `node store/website/build/og-render.mjs 4174 "<chromium executable>"` re-renders `assets/og.png` from `build/og.html` (needs the running local server and Playwright).

## Before you host it (app links)

The four “Open Kora” buttons (header, hero, Get Kora card, footer) and the footer Privacy policy / Terms / License links go to `http://127.0.0.1:3000/` (the local app), because Kora has no public app URL yet. Host Kora first with [`../../DEPLOY.md`](../../DEPLOY.md). The site URL is already set to the reserved production address. Once Kora is online, one command changes every app link:

```bash
node store/website/build/set-urls.mjs --app https://your-kora.example
```

On another host, pass the site URL too: `node store/website/build/set-urls.mjs --site https://your-site.example --app https://your-kora.example`.

- `--site` updates the canonical link, `og:url`, `og:image`, `twitter:image`, JSON-LD `url` and `image`, the `robots.txt` Sitemap line and the `sitemap.xml` `<loc>`.
- `--app` updates every link with `data-kora-path` (the four app buttons and the two legal links). Leave it out to keep the current app links.
- Run `node store/website/build/stage.mjs` again after changing URLs, then deploy.
- A plain copy of `store/website/` (without `dist/`, `build/` and `worker.mjs`) also works on any static host; the preview server and worker are not needed there.

## Page map

| Section | Id | What it shows |
| --- | --- | --- |
| Hero | `#top` | Promise, “Open Kora” and “Watch the film” buttons, four facts, real app screen. |
| How it works | `#how` | Say it. See it. Share it. — three steps. |
| The app | `#app` | Four real screens: live preview, welcome screen, public link, chat card. |
| Agent mode | `#agent` | Starters, a plain-words follow-up example with a “Watch this change in the film · 0:10” link, checklist and a phone screen. |
| Film | `#watch` | 30-second vertical film with a play overlay, progress bar, seven chapter jumps and English captions. |
| Features | `#features` | Eight short features under the fold. |
| Free AI pool | `#sources` | Four keyless sources with their real limits, plus optional keys. |
| Privacy | `#privacy` | What stays on the device and an honest “Worth knowing” note. |
| Get Kora | `#get` | Browser app, Android app (“Signed APK coming soon” chip, no dead link) and OpenAI-compatible API. |
| Questions | `#faq` | Six questions with native `<details>` answers. |
| Footer | — | Dark band with section links, Privacy policy and License (MIT) links on the app URL, and a final call to action. |

## Search, sharing and icons

- `canonical`, `og:url` and the JSON-LD `url` hold the site address; `og:image` / `twitter:image` are absolute URLs (1200 × 630 PNG with width, height and alt text). `twitter:card` is `summary_large_image`.
- JSON-LD `SoftwareApplication`: name Kora, version 1.0.0, category ProductivityApplication, operating systems “Web browser, Android 7.0+”, free offer (price 0 USD), MIT license.
- `robots.txt` allows all pages and points to `sitemap.xml`.
- Share image source: `build/og.html`. Render at 1200 × 630 with `node store/website/build/og-render.mjs 4174 "<chromium executable>"` after changing the brand or screens.
- The four buttons that open the app in a new tab include a screen-reader-only “(opens in a new tab)” note.

## Facts the copy relies on

Keep these true when you edit the text (sources: `README.md`, `shared/catalog.json`, `store/listing.md`):

- **4 keyless sources, 14 free models:** Kilo Gateway (8 models, 200 requests/hour), OVHcloud AI Endpoints (4 models, 2 requests/minute per model), Pollinations (1 model, 1 reply / 45 s, 100 a day) and ApiAiFree (1 model, keyless daily allowance).
- **Optional keys:** Groq, Google AI Studio, OpenRouter, Cerebras, Mistral, or any compatible HTTPS endpoint.
- **Agent mode:** builds a single-file page in a sandboxed live preview; starters are Portfolio, Cafe landing page, Quiz app, Budget tracker and Surprise me. Follow-up messages update the same preview.
- **Sharing:** public page links run sandboxed, expire after 30 days by default, get one delete link and show a “Made with Kora” badge; chats become a 1080 px PNG card, a text transcript or the native share sheet.
- **Images vs text files:** images need an image-capable source (Google AI Studio key, OpenRouter vision model, or a custom endpoint marked image-capable); text files work with every source.
- **Privacy:** history, attachments, settings and keys stay on the device; prompts go to the AI provider that answers them, and free providers may log requests. Do not promise “100% private”.
- **Android:** version 1.0.0, minimum Android 7.0 (API 24). There is no signed APK yet; the card says “Signed APK coming soon”.

## Motion and accessibility

- Reveal-on-scroll uses `IntersectionObserver`; content is visible without JavaScript. On phones the screenshot row is a horizontal snap carousel, and its cards skip the reveal effect so no card can start hidden.
- `prefers-reduced-motion` turns off reveals, floating chips and smooth scrolling.
- The film plays with sound from a big play button; native video controls (with the English caption track) appear after the first play. Chapter buttons and the Agent-mode example link seek and scroll the player into view when needed. Without JavaScript the play overlay is hidden and the native controls work on their own.
- The play overlay's visible label and its `aria-label` change together: “Play with sound” / “Play the film with sound”, “Play again” / “Play the film again”, or “Video unavailable” / “Video unavailable”.
- If the video fails to load, the overlay says “Video unavailable” and does nothing when clicked. This also works when the error happens before the script starts.
- Small text keeps WCAG AA contrast on the cream and dark bands; the Agent example link uses a darker coral (`#B23A0D`, 5.41:1 on the cream tile).
- Semantic landmarks, a skip link, alt text on every screenshot, `:focus-visible` rings, new-tab notes and native `<details>` for the FAQ.

## Verified

An earlier 37-check headless Chromium suite passed on the local server (`http://127.0.0.1:4174/`) and on the hosted preview while it was published: overflow at 1440, 1024, 390 and 320 px; no console errors; WebP images and fonts; metadata and JSON-LD; links and new-tab notes; `robots.txt`, `sitemap.xml`, `og.png`, apple touch icon and `film.vtt` content types; film playback, chapter 0:18, Agent example at 0:10, captions; FAQ; no-JavaScript and reduced-motion views; blocked-video fallback; hidden files return 404.

After the final fixes (metadata set to the production URL, darker example link, overlay `aria-label`, space in the example text, worker `If-Range`), a 22-check suite passed on both the local server and the hosted preview:

- Metadata: `canonical`, `og:url` and JSON-LD `url` are `https://kora-dkb3wl.freebuff.site/`; `og:image`, `twitter:image` and JSON-LD `image` are the absolute `og.png` URL with 1200 × 630; JSON-LD is a free `SoftwareApplication` 1.0.0; apple touch icon and hero WebP preload present; `robots.txt` and `sitemap.xml` use the production URL.
- Links: four app buttons to `http://127.0.0.1:3000/` with the “(opens in a new tab)” note; three footer legal links; the Android card has the “Signed APK coming soon” chip and no link.
- Example card: link contrast 5.41:1; text reads “You “Make …”; the link starts the film at 0:10 in view.
- Layout: no horizontal overflow at 1440, 1024, 390 and 320 px; all six images load as WebP; no console errors or failed requests.
- Film: overlay label / `aria-label` pairs “Play with sound” / “Play the film with sound”, “Play again” / “Play the film again” after the end, “Video unavailable” / “Video unavailable” when blocked; plays unmuted with controls; chapter 0:18 seeks; the example link seeks; no-JavaScript and reduced-motion views keep content visible and the controls usable.
- Worker (curl): full GET is 200 and byte-identical; `Range: bytes=0-99`, the open-ended tail, suffix `-100` and `If-Range` with the current ETag return 206 with the correct `Content-Range` and identical bytes; a range past the end and `bytes=-0` return 416 (`bytes */13863533`); a multi-range header and a stale `If-Range` return the full 200 file; README, worker and build scripts return 404; `robots.txt`, `sitemap.xml`, `film.vtt`, `film.mp4`, `og.png` and the apple icon return 200 with the right type; hosted `og.png` equals the local file.
- Build scripts: `stage.mjs` exits 0 when the promo film and VTT copies match and exits 1 with a message when `store/promo/kora-promo-30s.vtt` differs; `og-render.mjs` reproduced `og.png` (1200 × 630, 208,550 bytes).

Not checked: audio by ear (see `store/promo/README.md`); app links on a public host (they target the local app until `set-urls.mjs --app` is run with a public Kora URL); the published production site.
