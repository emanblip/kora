# Kora — every free AI, one calm chat

Kora is a **mobile-first, free alternative to self-hosted LLM routers** like FreeLLMAPI. It works the moment you open it: four no-signup AI sources are pooled behind one chat, and Kora fails over automatically when a source is busy or rate-limited. No account. No card. No paid catalog.

Ask for a website in plain words and Agent mode builds a real, working page with a live preview. Then share that page with a public link, turn a chat into a picture, or send an image or file to a vision model. Kora ships as an installable PWA, with an Android wrapper and store launch kit in this repo.

## What works right now

- **Zero-setup chat** — four keyless free sources, 14 ready models:
  - [Kilo Gateway](https://kilo.ai/gateway) — anonymous free pool, 200 requests/hour
  - [OVHcloud AI Endpoints](https://endpoints.ai.cloud.ovh.com/) — GPT-OSS 120B and friends, 2 requests/minute per model
  - [Pollinations](https://pollinations.ai) — OpenAI Fast (Nemotron 3.5 Lightning), 1 reply / 45s, 100/day
  - [ApiAiFree](https://apiaifree.com) — Free AI 35B, keyless daily allowance
- **Smart Auto routing** — tries your enabled sources in order, skips cooling-down ones, moves on after rate limits, timeouts or auth errors, remembers the last good source, and shows which model answered.
- **Agent mode** — on by default. Ask for a website, landing page or small app (even just "idk make a website") and Kora builds a complete single-file HTML page. One-tap starters suggest a portfolio, cafe landing page, quiz app, budget tracker or a surprise. The page appears in a sandboxed live preview with open-full-screen, code view, copy, download and **Share link**. Follow-up messages update the same page. Use the **Agent on/off** switch in the composer to turn it off for plain answers.
- **Public page links** — share a built page at `/s/<id>`. Before the first public link, Kora asks you to accept the Terms for public pages. The page runs in a sandboxed frame with an opaque origin (it cannot read Kora's stored chats or keys), has a "Made with Kora" badge and a **Report this page** link, and expires after 30 days by default. The creator gets a delete link once. Link cards in chat apps show the page title and description.
- **Report an answer or a page** — every AI reply has a **Report** button. Pick a reason, add an optional note, and press **Send report** to send the answer, its prompt, the model name and the app version to the server for review. Every shared page has **Report this page**, which opens a report form that needs no JavaScript. Plain chat and Agent mode also add a short safety baseline to the system prompt, on top of each provider's own filters.
- **Share a chat** — copy a clean text transcript, download a 1080px PNG card, or use the phone's share sheet.
- **Attachments** — attach up to 3 images (PNG, JPG, WebP, GIF up to 5 MB, compressed in the browser) or text-like files (`.txt`, `.md`, `.csv`, `.json`, `.html`, `.css`, `.js`, `.ts`, `.yml`, `.xml`, `.log`, `.svg`; up to 128 KB, first 20,000 characters; SVG files are read as text, not as images). Text files work with every source. Images need an image-capable source: the built-in Gemini models (add a free Google AI Studio key), an OpenRouter free vision model from **Refresh models**, or a custom endpoint marked "This endpoint can read images". The composer warns you when no ready source can read images.
- **Voice input and Android share** — tap the mic to dictate in browsers with the Web Speech API, or through the Android wrapper's system speech dialog. The PWA manifest accepts shared text from other apps and opens it as a draft in Kora.
- **Backup and restore** — export chats and safe settings as a JSON file, then import it on another device. Keys and the custom endpoint are never included and are never overwritten by an import.
- **Optional free keys** — unlock extra headroom with Groq, Google AI Studio, OpenRouter, Cerebras or Mistral. Save & test each key, reorder priority, enable/disable sources, and refresh live model lists from your account.
- **Custom endpoint** — attach any OpenAI-compatible API with a public HTTPS URL (a hosted gateway, or your own server behind an HTTPS tunnel). You can mark it as image-capable.
- **Source health** — Pool shows live status, last reply time and the last error for each source, with a refresh button.
- **Streaming chat** — token-by-token replies, markdown, GFM tables, highlighted code blocks with copy buttons, stop, regenerate, retry with Auto, and copy.
- **Local-first data** — chat history, attachments, settings, share tokens and keys live in `localStorage`. The relay receives keys only in the request body, uses them in memory, and never writes them to disk or logs. The only server-side content is a page you choose to share publicly and a report you choose to send.
- **Mobile-first UI** — bottom tab bar, bottom sheets, thumb-sized controls, safe-area support, installable PWA with offline app shell, light/dark/system themes.
- **Public pages** — `/welcome` (landing page with a CSS demo of Agent mode), `/privacy` (plain-language privacy policy), `/terms` (rules for public pages), `/license` (MIT).
- **OpenAI-compatible API** — `/v1/chat/completions` (streaming + non-streaming) and `/v1/models`, with keys from server environment variables.
- **Android + store kit** — `android/` has a small Kotlin WebView wrapper (file picks, shared text, system speech), and `.github/workflows/android-release.yml` builds signed APK and AAB artifacts. `store/` has icons, a feature graphic, 1080×1920 screenshots, listing copy, a 30-second promo film with English captions (`store/promo/`) and a single-page showcase website (`store/website/`, reserved URL: https://kora-dkb3wl.freebuff.site/).

## Run it

Needs Node 20+.

```bash
npm install
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000). No keys or configuration are needed.

For development with on-the-fly frontend transforms and server restart:

```bash
npm run dev
```

Check types with `npm run typecheck`.

### Environment (optional)

Copy `.env.example` to `.env` and edit it, then start with:

```bash
node --env-file=.env server/index.mjs
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Server port |
| `HOST` | `0.0.0.0` | Bind address |
| `KORA_API_KEY` | empty | Requires `Authorization: Bearer <key>` on `/v1/*` |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `CEREBRAS_API_KEY`, `MISTRAL_API_KEY` | empty | Server-side keys used only by the `/v1` API (`GOOGLE_API_KEY` also works for Gemini) |
| `KORA_CUSTOM_BASE_URL`, `KORA_CUSTOM_MODEL`, `KORA_CUSTOM_API_KEY`, `KORA_CUSTOM_NAME` | empty | Custom endpoint for the `/v1` API |
| `KORA_CUSTOM_VISION=1` | `0` | Marks the server-side custom endpoint as image-capable |
| `KORA_ALLOW_PRIVATE_CUSTOM=1` | `0` | Allow localhost/private `KORA_CUSTOM_*` endpoints on a trusted server install (the web Pool form always requires public HTTPS) |
| `KORA_RATE_CHAT` | `60` | Chat requests per IP per window (`/api/chat` and `/v1/chat/completions`) |
| `KORA_RATE_KEYS` | `40` | Key tests and model-list requests per IP per window |
| `KORA_RATE_SHARE` | `8` | New share links per IP per hour |
| `KORA_RATE_REPORT` | `20` | Reports per IP per hour (`/api/report` and `/report`) |
| `KORA_RATE_WINDOW_SEC` | `300` | Window length for chat and key limits (10–86400 seconds) |
| `KORA_SHARE_TTL_DAYS` | `30` | Days before a public share link expires (1–365) |
| `KORA_SHARE_MAX` | `500` | Maximum stored share files |
| `KORA_REPORT_MAX` | `2000` | Maximum stored report files |
| `KORA_DATA_DIR` | `./data` | Folder for shared pages and reports (`<dir>/shares`, `<dir>/reports`); the Render Blueprint sets `/var/data` |
| `KORA_CONTACT_EMAIL` | empty | Contact email shown on `/welcome`, `/privacy`, `/terms` and `/report`; blocks are hidden when empty |
| `KORA_REPO_URL` | empty | Source/issues URL shown on `/welcome`, `/privacy` and `/terms`; blocks are hidden when empty |

Web chat never uses server env keys. It uses the browser's saved keys plus the four keyless sources.

Over-limit requests get HTTP `429` with `Retry-After`; the `/v1` API uses the OpenAI error shape. Limits are per IP in memory and clear on restart. No IP addresses are written to disk or logs.

## Deploy on a public HTTPS address

Kora needs a Node host that keeps `data/` (shared pages and reports) on a persistent disk. The repo includes a Render Blueprint ([`render.yaml`](render.yaml)) and a full guide in [`DEPLOY.md`](DEPLOY.md). The Blueprint creates one paid web service with HTTPS at `https://<name>.onrender.com`, a 1 GB disk at `/var/data`, `KORA_DATA_DIR=/var/data`, a health check at `/api/health`, and a deploy on each push. After the first deploy, check it from the repo folder:

```bash
node scripts/check-public.mjs https://<name>.onrender.com --share
```

Then point the showcase buttons and the Play privacy link at the address (step 4 of `DEPLOY.md`).

## Use the API

```bash
curl http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "auto",
    "messages": [{"role": "user", "content": "Say hello in five words."}]
  }'
```

- `model: "auto"` routes across the pool (keyless sources plus any server keys you set).
- Any model ID from `GET /v1/models` pins that model, for example `"kilo-auto/free"`.
- Resolve duplicate IDs with a provider prefix: `"cerebras:gpt-oss-120b"`.
- Add `"stream": true` for standard OpenAI SSE chunks.
- JSON and streaming responses include `X-Routed-Via: <provider>/<model>` and token `usage`.
- Image content parts use the standard OpenAI format (`{"type":"image_url","image_url":{"url":"data:image/..."}}`). Server keys for vision-capable Gemini models or `KORA_CUSTOM_VISION=1` are required for image requests on `/v1`.
- If `KORA_API_KEY` is set, add `-H "Authorization: Bearer $KORA_API_KEY"`.

The Developer API card in Settings shows the exact base URL and a copyable curl example for your deployment.

## Public pages, shared links and reports

- `/welcome`, `/privacy`, `/terms` and `/license` are public pages served by the server. `/welcome?ref=share` is the target of the "Made with Kora" badge and shows a short “make your own free page” banner.
- `POST /api/share` saves one small JSON file per shared page under `data/shares/`. `GET /s/<id>` returns a wrapper page: the model-written HTML loads in an `<iframe sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads">` with **no** `allow-same-origin`. Its scripts therefore run in an opaque origin and cannot read Kora's localStorage, cookies or parent page, even if a hosting proxy removes CSP headers. A CSP header adds a second layer on servers that keep it.
- Anyone with the `/s/<id>` link can view the page. Do not share pages that contain private data. Links expire after `KORA_SHARE_TTL_DAYS` (30 by default), and the creator can delete a link from the preview share panel. After a page is edited, older links from this device stay listed under **Other links on this device** in the same panel so they can still be deleted. The delete token is stored only as a SHA-256 hash on the server and in the creator's browser.
- Shared pages allow inline scripts and styles from the generated page, HTTPS images and fonts, and HTTPS requests. Shared pages are not indexed (`X-Robots-Tag: noindex`).
- **Page terms** — `POST /api/share` requires `"acceptTerms": true` and the current `"termsVersion"` (from `shared/public-pages.json`, `2026-12-24` for 1.0.0). The app shows a terms gate before the first public link on a device and stores the agreement in `localStorage` (`kora.terms.v1`). A request without the flag gets `400 terms_required`; an old version gets `400 terms_outdated`. When the terms change, update `termsVersion` in `shared/public-pages.json`; the app then asks again.
- **Reports** — `POST /api/report` accepts answer reports from the app. `GET /report?page=<id>` is a no-JavaScript form for visitors, and its `POST` saves a page report with a copy of the page. `GET /report` without a page ID shows short instructions. Reports are JSON files in `data/reports/`. A report holds the answer (or page copy), the related prompt (or page title and link ID), reason, note, provider and model names, app version and time. No IP address is stored. Both report routes share the `KORA_RATE_REPORT` limit. `/report` and `/s/<id>` send `noindex`.
- **Moderation** — read `data/reports/*.json`. To take down a reported page, delete `data/shares/<pageId>.json` using the `pageId` from the report. No creator token is needed, and the link stops at once. Then delete the report file. The server reads shares from disk on each request, so no restart is needed.
- **Link cards** — `/s/<id>` includes `og:title`, `og:description`, `og:url`, `og:image` (`/og-share.png`, 1200×630) and Twitter card tags. The description comes from the page's description meta tag or its first paragraph, so shared links look right in chat apps.
- For a public deployment, use the Render Blueprint and the steps in [`DEPLOY.md`](DEPLOY.md): HTTPS, a persistent disk for `data/` (`KORA_DATA_DIR`), a health check at `/api/health`, the showcase buttons and Play privacy link from the same address, and `node scripts/check-public.mjs <address> --share` to check it. Any other host needs the same pieces: forward `/s/`, `/api/`, `/v1/`, `/report`, `/welcome`, `/privacy`, `/terms` and `/license` to the Node server, and back up `data/` if you want to keep share links and reports through a server move.

## Routes

| Route | What it does |
| --- | --- |
| `/` | Kora app (PWA) |
| `/share` | Share-target route: reads `title`, `text`, `url` or `share` query params into a new chat draft |
| `/api/chat` | SSE relay used by the chat UI (routing, meta, delta, fallback, done, error events) |
| `/api/test-key` | Tests a provider key with a tiny live completion |
| `/api/provider-models` | Lists live models for a saved key (filters OpenRouter to free models) |
| `/api/status` | Provider health: cooldowns, last reply time and last error |
| `/api/config` | Public config: version, keyless count, API lock status, share TTL |
| `/api/health` | Health check + in-memory cooldown stats for keyless sources |
| `/api/share` | `POST` creates a public page link (rate-limited) |
| `/api/share/:id` | `DELETE` with `{ token }` removes a public page link |
| `/api/report` | `POST` saves an answer report from the app (rate-limited) |
| `/report` | Public report form for a shared page (`?page=<id>`); plain HTML form, no JavaScript |
| `/s/:id` | Public shared page with link-card metadata and a Report this page link |
| `/welcome`, `/privacy`, `/terms`, `/license` | Public landing page, privacy policy, terms for public pages and MIT license |
| `/v1/chat/completions` | OpenAI-compatible chat completions (streaming or JSON) |
| `/v1/models` | OpenAI-compatible model list |

## Android app and store launch

- **Android wrapper:** see [`android/README.md`](android/README.md). It loads a public Kora URL (see [`DEPLOY.md`](DEPLOY.md)) in a WebView, forwards image/file picks, sends shared text to `/share`, connects the mic button to Android's speech recognizer, and saves exported backups, HTML files and chat images to Downloads. No AndroidX or third-party dependencies.
- **Release workflow:** `.github/workflows/android-release.yml` builds a signed APK and AAB with JDK 17 and Android SDK 35. Set the repository variable `KORA_URL` and the secrets `KORA_KEYSTORE_BASE64`, `KORA_KEYSTORE_PASSWORD`, `KORA_KEY_ALIAS`, `KORA_KEY_PASSWORD`. Pushing a `v*` tag also attaches the APK to a GitHub release.
- **Store kit:** [`store/listing.md`](store/listing.md) has the store title, short and long descriptions, asset list, data-safety worksheet and submission checklist. Assets: `store/icon-512.png`, `store/icon.svg`, `store/feature-graphic-1024x500.png`, and five 1080×1920 screenshots in `store/screenshots/`.

Android build status: debug and release builds compile locally with Gradle 8.9, Android Gradle Plugin 8.7.3, Kotlin 2.0.21, JDK 21 and Android SDK 35 (`assembleDebug`, `assembleRelease`, `bundleRelease`). A debug build was installed and opened on an Android 16 phone; the newer status-bar fix still needs a re-install on a device. Release outputs stay unsigned until a signing key is set, and the signed GitHub workflow has not been run yet.

## Project structure

```
server/
  index.mjs      Express app, SSE relay, OpenAI-compatible /v1 endpoints, share + public page routes
  router.mjs     Candidate ordering, cooldowns, failover, vision filtering, key tests, model discovery
  shares.mjs     Share storage, expiry, sandboxed wrapper rendering, link cards and CSP
  reports.mjs    Report storage for answers and shared pages (data/reports)
  report-page.mjs  Plain HTML for the public report form (GET/POST /report)
  html.mjs       HTML escaping helper
  catalog.mjs    Loads the shared catalog
shared/
  catalog.json   Providers, limits, signup links and curated models (web + server)
  public-pages.json  Terms version, report reasons and report limits (web + server)
src/
  App.tsx        App state: chats, settings, streaming, keys, navigation, voice, backups
  components/    ChatView, AgentPreview, ShareChatDialog, ModelPicker, HistoryDrawer, ModelsPage, PoolPage, SettingsPage, Nav
  lib/           SSE client, storage, attachments, share links, chat share image, Agent prompt, helpers
  styles*.css    Design system + page styles
public/          PWA manifest, service worker, icons, favicon, welcome.html, privacy.html
android/         Kotlin WebView wrapper project
store/           Icon, feature graphic, screenshots, listing copy, promo film, showcase website
.github/         Android release workflow
data/            Created at runtime for shared pages and reports (git-ignored)
render.yaml      Render Blueprint: public HTTPS web service + 1 GB persistent disk
DEPLOY.md        Public deploy steps, choices and post-deploy checks
scripts/
  check-public.mjs  Checks a deployed Kora address (pages, HTTPS, share round trip)
deploy.json      Freebuff Sites manifest for the showcase website (store/website/dist)
```

## Notes and limits

- Free tiers are best-effort and change without notice. Limits in the catalog were checked in December 2026. Kora reacts to rate limits and auth failures at request time; use **Refresh models** in Pool if a provider adds or retires models.
- Upstream free providers may log prompts. **Do not send sensitive data to free models.** Attachments are sent to the provider that answers the request.
- Built-in keyless sources do not read images. Use a Gemini key, an OpenRouter free vision model, or a custom endpoint marked "This endpoint can read images".
- A keyless source's cooldown, rate-limit counters and source health are tracked in server memory. Restarting the server clears them.
- Custom endpoints in the web Pool must use public HTTPS URLs, so the relay cannot be used to reach private networks. For a trusted server-side setup with localhost endpoints, use `KORA_CUSTOM_*` with `KORA_ALLOW_PRIVATE_CUSTOM=1` (this affects the `/v1` API, not the Pool form).
- The app shell is cached for offline use. Chats, keys and attachments remain available offline; new answers need internet.
- Attachments count toward browser storage; very long chats with many images can hit the localStorage quota. Export a backup now and then.
- Agent previews and shared pages run in sandboxed frames with no access to Kora or saved keys. Generated pages are model output: do not enter passwords or sensitive data into them. Review the code before sharing a page, and remember that a `/s/<id>` link is public to anyone who has it.
- Pollinations enforces a 45-second gap between anonymous requests. Kora respects its `Retry-After` response and fails over to another source in the meantime.
- Reports are saved on the server until the operator deletes them (files in `data/reports/`). A report can hold the reported answer or a full copy of a shared page, plus the related prompt, model names, reason and note. Do not put personal data in a report note. The server does not store the reporter's IP address with the report.

## License

MIT. Use it, fork it, self-host it, and make it yours.
