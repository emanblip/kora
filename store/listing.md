# Kora — store launch kit

Everything below is a base you can paste into a store console. Replace bracketed placeholders (`[your site]`, `[your email]`) before you submit: `[your site]` is your public HTTPS Kora app address and `[your email]` is your support contact, so neither can be filled in for you. After the app is online, also run `node store/website/build/set-urls.mjs --site <site URL> --app <your public app URL>` so the showcase buttons open it (see `store/website/README.md`). To host Kora itself, follow `DEPLOY.md` at the repo root (Render Blueprint `render.yaml`).

## App identity

- **App name (Play title, 28 chars):** `Kora: Free AI Chat & Builder`
- **Short description (70 chars):** `Free AI chat that builds real websites. No account, no card, no setup.`
- **Package / application ID:** `app.kora.mobile` (change it to your own reverse-domain ID before the first upload; see `android/README.md`)
- **Version:** `1.0.0` (version code `1`)
- **Category:** Productivity (alternative: Tools)
- **Price:** Free, no ads, no in-app purchases
- **Privacy policy URL:** `https://[your site]/privacy`
- **Website:** `https://kora-dkb3wl.freebuff.site/` (showcase site production URL; alternative: `https://[your site]/welcome`)
- **Support email:** `[your email]`
- **Content rating:** Everyone / PEGI 3 (no violence, gambling or ads; there are no user profiles or chat between users, but users can publish pages at public links)
- **Ads:** No ads
- **App access:** No login or account needed; all features are available without credentials (free keyless AI sources work on first open)

## Full description (long)

> **Every free AI. One calm chat.**
>
> Kora pools free AI sources behind one simple chat, then switches automatically when a source is busy. No account. No card. No setup.
>
> **Ask for a website. Watch it appear.**
> Type “idk make a website” or tap a starter. Kora builds a real, working page in seconds: a portfolio, a cafe landing page, a quiz, a budget tracker and more. Ask for changes in plain words and the page updates. Open it full screen, view the code, copy it, or download the HTML.
>
> **Share it**
> • Share a built page with a public link (expires after 30 days; delete it any time from the preview share panel)
> • Turn a chat into a picture card or copy the text
> • Save backups, built HTML and chat images to your phone's Downloads
> • Send a page or chat with your phone's share sheet
>
> **Chat that does more**
> • Image and file input: attach a screenshot, a note, a CSV or JSON, and ask questions. Image reading works with image-capable models (for example a free Google AI Studio key, a free vision model on OpenRouter, or your own compatible endpoint).
> • Voice input: tap the mic and speak your prompt.
> • One-tap Agent starters: portfolio, cafe page, quiz app, budget tracker, or a surprise.
>
> **Free, with no lock-in**
> Four keyless free AI sources are ready at launch, with automatic failover. If you want more headroom, add your own free keys from Groq, Google AI Studio, OpenRouter, Cerebras or Mistral. You can also connect any compatible endpoint with a public HTTPS address.
>
> **Your chats stay on your device**
> Chat history, settings, attachments and optional keys are stored only in your browser or app on this device. The relay uses keys only to make the request. No trackers, no analytics, no account, no ads. You can export a backup file and import it on another device.
>
> **For your peace of mind**
> Free AI sources are best effort and can change or rate-limit without notice. Upstream providers may log prompts, so do not send passwords, financial details or other sensitive data. Built pages are model output and run in a sandbox. Review a page before sharing a public link. Every answer and every shared page has a Report control. Public links need you to accept the page terms first. Kora is open source under the MIT license.
>
> **Works in your browser too**
> Visit [your site] to use the same app as an installable web app.

## What's new — 1.0.0

- First release.
- Agent mode builds live single-file websites and apps with one-tap starters.
- Public share links for built pages, sandboxed and set to expire after 30 days by default.
- Chat share card (PNG), text transcript and native share sheet.
- Image and text-file attachments, voice input and Android text sharing.
- Backup export and import across devices.
- Report controls on AI answers and shared pages, plus a terms step before the first public link.

## Assets

| Asset | File | Notes |
| --- | --- | --- |
| App icon | `store/icon-512.png` (512×512 PNG) | Also `store/icon.svg` and Android mipmaps in `android/app/src/main/res/mipmap-*` |
| Feature graphic | `store/feature-graphic-1024x500.png` | 1024×500 PNG |
| Screenshot 1 | `store/screenshots/01-build-a-site.png` | 1080×1920 — Agent preview of a built site |
| Screenshot 2 | `store/screenshots/02-agent-starters.png` | 1080×1920 — One-tap Agent starters: Portfolio, Cafe landing page, Quiz app, Budget tracker, Surprise me |
| Screenshot 3 | `store/screenshots/03-shared-page.png` | 1080×1920 — Public shared page with “Made with Kora” badge |
| Screenshot 4 | `store/screenshots/04-share-chat.png` | 1080×1920 — Share-chat dialog and image card |
| Screenshot 5 | `store/screenshots/05-welcome.png` | 1080×1920 — Welcome page on a phone |
| Promo video | `store/promo/kora-promo-30s.mp4` | 30 s, 1080×1920 vertical, 30 fps, voiceover + original music, English captions inside the file (soft track) plus `store/promo/kora-promo-30s.srt` and `.vtt`. Poster: `store/promo/poster.jpg`. Showcase page and player: `store/promo/preview.html` |
| Showcase website | `store/website/index.html` | Single-page site for the app: hero, real screens, the film with player, features, free sources, privacy, ways to use it and FAQ. Staged on Freebuff Sites (preview environment, not published yet); production URL reserved: `https://kora-dkb3wl.freebuff.site/`. Local: `node store/website/build/serve.mjs`, then open `http://127.0.0.1:4174/`. The “Open Kora” buttons and footer Privacy/License links point to `http://127.0.0.1:3000/` until you host Kora (see `DEPLOY.md`) and run `node store/website/build/set-urls.mjs --site <site URL> --app <public app URL>`, then `node store/website/build/stage.mjs`, deploy and publish |

Store consoles may ask for 2–8 phone screenshots; upload all five in this order. The listing images were rendered from the real app UI at a 360×640 viewport with 3× density. Screenshot 2 is scrolled to the starter cards so the whole set fits on one phone screen.

## Which file to upload

- **Google Play:** upload the signed `app-release.aab` (required for new apps).
- **Orion Store, APK stores, or direct download:** upload the signed `app-release.apk`.
- In both cases, build with `KORA_URL` set to your public HTTPS Kora address and test the APK on a phone first. The fields in this file (title, short description, full description, icon, feature graphic, screenshots, privacy policy) cover the usual store forms; trim the description to fit any console character limits.

## Permissions and data-safety worksheet

This is a starting point based on how Kora works. Confirm each answer in the console against your final hosting, and get legal advice if you need it.

**Android permissions**

- `INTERNET` — loads the app and calls AI providers.
- No microphone, camera, contacts, location or storage permission is requested. Voice uses the system speech dialog; file picks use the Android system picker.
- No ads SDK, analytics SDK or crash reporter is included in the wrapper.

**Data safety (Google Play) — likely answers**

| Question | Suggested answer |
| --- | --- |
| Does your app collect or share any of the required user data types? | **Be careful here.** Kora's own server does not keep chats. Prompts, attachments and generated pages go to third-party AI providers to produce answers. If the console treats that as collection, declare **App activity → Other user-generated content** and **App activity → Other actions**, purpose **App functionality**, not shared for advertising, not used for tracking, optional? No — sending a prompt is needed for AI replies. |
| Is all user data encrypted in transit? | Yes (HTTPS only; cleartext traffic is blocked in the app). |
| Does the app delete user data on request? | Users can clear chats in the app, and shared page links can be deleted by their creator and expire automatically. Server data: public shared pages and reports sent through the Report controls. Contact `[your email]` for deletion requests. |
| Does the app share data with third parties? | Prompts and attachments are sent to the AI provider that answers the request (Kilo Gateway, OVHcloud, Pollinations, ApiAiFree, or a provider the user adds). No data is sold or used for ads. |
| Is data collected for advertising or tracking? | No. |
| Account required? | No. |
| Family / children? | Not directed at children. |

**Content and privacy notes**

- Do not promise “100% private” in the listing: chats are stored on-device by default, but prompts still go to third-party AI providers.
- Mention that free sources may log prompts and that shared links are public to anyone who has the URL.
- **Reports:** `Report` in a chat and `Report this page` on a shared page send content to your server. It is saved under `data/reports/` (answer or page copy, prompt or link ID, reason, note, model names, app version, time). If the console asks about app activity or other user-generated content, include these reports in that answer, and check the folder so you can act on reports.
- **Google Play policies:** AI apps must offer in-app reporting of offensive output, and apps with public user pages need accepted terms and a report path. Kora has all three: `Report` on answers, the Terms for public pages gate before the first share, and `Report this page` on every shared page. Kora also adds a short safety baseline to the chat system prompt and relies on the AI providers' own filters; it does not run its own content classifier. Test the controls and describe them in your review notes. For the user-content question, say that users can publish pages at public links; there are no accounts, profiles or messages between users.
- Add a real contact email on the hosted `/privacy`, `/terms` and `/report` pages by setting `KORA_CONTACT_EMAIL` and `KORA_REPO_URL`.

## Submission checklist

1. Deploy Kora on public HTTPS with `DEPLOY.md` (`render.yaml` on Render: 1 GB persistent disk, about $7.25/month). Run `node scripts/check-public.mjs <public URL> --share`. Set `KORA_CONTACT_EMAIL` and, for a public repo, `KORA_REPO_URL`.
2. Check `https://[your site]/welcome`, `/privacy`, `/terms`, `/license` and a test `/s/<id>` link on a phone. Open the shared link, select **Report this page**, and send a test report. Check that `data/reports/` gets a file. To take down a reported page, delete `data/shares/<pageId>.json` using the `pageId` from the report; no creator token is needed.
3. Change `applicationId` in `android/app/build.gradle.kts` to your own ID, then bump `versionCode` for every upload.
4. Create and back up a release keystore; add the four signing secrets and `KORA_URL` variable to GitHub.
5. Run the **Android release** workflow. Test the APK on a real phone: chat reply, Agent build, public share link, the terms step, Report on an answer, Report this page, attachment pick, mic, back button, text share into Kora.
6. In the store console, paste the copy above, upload the icon, feature graphic and five screenshots, and link the privacy policy.
7. Fill the content rating questionnaire (no ads, no sensitive permissions; mention that users can publish pages at public links and that there are no accounts, profiles or messages between users) and the data-safety form above.
8. Upload the `.aab` (Google Play) or `.apk` (direct download / APK stores), review the pre-launch report, then roll out.

## Known limits to mention in reviews or support

- Keyless free AI sources can be slow or rate-limited at busy times; Kora fails over automatically.
- Images need an image-capable model; add a free Google AI Studio key or mark a compatible custom endpoint as image-ready.
- Public share links expire after 30 days by default; a server restart does not delete them, but moving servers without `data/` does. Reports are saved on the server until the operator deletes them; review `data/reports/` and remove reported pages that break the page terms.
- Android builds: debug and release compile locally (Gradle 8.9, Android Gradle Plugin 8.7.3, Kotlin 2.0.21, JDK 21, Android SDK 35). Release outputs stay unsigned until a keystore is set, and the signed GitHub workflow has not been run yet. A debug APK was installed and opened on an Android 16 phone; the latest status-bar fix still needs a re-install on a device.
