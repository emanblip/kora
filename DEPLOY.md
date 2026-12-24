# Put Kora on a public HTTPS address

Kora is a Node server that saves shared pages and reports as files in a data folder, so the host must keep that folder on a **persistent disk**. This repo includes a ready Render Blueprint, [`render.yaml`](render.yaml). Render builds the app from Git, serves it over HTTPS, and mounts a 1 GB disk at `/var/data`.

Everything that can be done without an account is already prepared: the Blueprint, the build and start commands, the health check, the data folder setting, and a checker script. The steps below need your GitHub and Render accounts (and later, optionally, a domain and the Play Console).

## What is already prepared

- `render.yaml` — one Render web service: `npm ci --include=dev && npm run build`, `npm start`, health check `/api/health`, Node pinned to `24.22.1`, `KORA_DATA_DIR=/var/data`, a 1 GB disk mounted at `/var/data`, one instance, deploy on each push, and a prompt for `KORA_CONTACT_EMAIL`.
- `scripts/check-public.mjs` — checks a deployed address: health, config, app shell, built script, manifest, service worker, the five public pages, share image, a missing-link 404, the HTTP-to-HTTPS redirect, and whether a contact email is shown. With `--share` it also creates one test shared page, checks its link card, sandbox, **Report this page** link and report form, then deletes it.
- The server already listens on `PORT`, reads `KORA_DATA_DIR`, trusts one HTTPS proxy hop (so link cards use the public `https://` address and request limits see the visitor), answers `/api/health`, and serves the built app even when a parent folder starts with a dot.
- Helpers to point the showcase buttons and the Play privacy link at the new address are in step 4.

## Choices only you can make

| Choice | Prepared default | What to know |
| --- | --- | --- |
| Git host for the code | none (this checkout has no remote) | Render deploys from a GitHub, GitLab or Bitbucket repo. GitHub also runs the Android release workflow. Push the repo first. |
| Render plan | `0.5c-512mb` ($7/month) | A persistent disk needs a paid web service. The Free plan cannot attach a disk. |
| Disk size | 1 GB ($0.25/month) | Holds far more than the caps of 500 shared pages and 2,000 reports. You can grow it later; you cannot shrink it. |
| Region | `oregon` | Also `ohio`, `virginia`, `frankfurt` or `singapore`. Pick the one nearest your users. You cannot move a service to another region later. |
| Service name | `kora` → `https://kora.onrender.com` | Names on onrender.com are global. If `kora` is taken, pick another name (for example `kora-chat`). Always copy the exact service URL from the Render service page; it becomes the app URL, the Play privacy URL and `KORA_URL`. |
| Custom domain | none | Optional. The onrender.com address works on its own. |
| Public contact email | prompt in Render | Shown on `/privacy`, `/terms`, `/welcome` and `/report`. Google Play expects a contact on the privacy page. |
| Public repo link | hidden | Optional. Add `KORA_REPO_URL` later under Environment to show a “public code page” link. |
| Lock the `/v1` API | open | Web chat never uses `/v1`. To lock it, add `KORA_API_KEY` with a random value under Environment. |

Costs are from Render’s pricing page on December 24, 2026: Hobby workspace $0/month, `0.5c-512mb` web service $7/month, disk $0.25/GB/month, and 5 GB bandwidth included per month (then $0.15/GB). Check the pricing page before you start.

## 1. Put the code on GitHub

Create an empty repository on GitHub. Commit all work first so `render.yaml`, `scripts/check-public.mjs` and the public pages are in the commit, then push to the default branch. Render uses the default branch of that repo. Do not commit `.env`, `data/` or `store/website/dist/`; `.gitignore` already excludes them.

## 2. Create the Render service from the Blueprint

1. Sign in at <https://dashboard.render.com> (GitHub sign-in is simplest).
2. Select **+ New → Blueprint**.
3. Pick the repository that holds Kora. Render reads `render.yaml` and shows one web service named `kora`.
4. If you want a different address or region, edit `name` or `region` in `render.yaml`, push, then pick the repo again.
5. Enter your public email for `KORA_CONTACT_EMAIL` when Render asks.
6. Select **Apply**. Render creates the service, runs the build, starts the server, and waits for `GET /api/health` to return 200.
7. Copy the exact service URL from the top of the service page (Render may add a suffix, or ask for another name, if `kora` is taken). Open `<service URL>/api/health`; it should show `{"ok":true,"version":"1.0.0",...}`.

The Blueprint sets `autoDeployTrigger: commit`, so each push to the connected branch deploys again. To change `KORA_CONTACT_EMAIL` later, or to add `KORA_REPO_URL` or `KORA_API_KEY`, use the service’s **Environment** page in Render. Saving restarts the service.

## 3. Check the public address

Use the exact service URL from the Render service page (shown as `<your-name>.onrender.com` below). From this repo folder:

```bash
node scripts/check-public.mjs https://<your-name>.onrender.com --share
```

The exit code is 0 only if every check passes. The `--share` run writes one file in `/var/data/shares` for a moment, then deletes it. It fails if the link card does not use your `https://` address, the sandbox is open, or the report form is missing.

Then check on a phone:

1. Open `https://<your-name>.onrender.com`, send a chat message, and build a page in Agent mode.
2. Select **Share link**, accept the page terms, and open the link in the phone browser.
3. On the shared page select **Report this page**, pick a reason, and send it. In Render open the service’s **Shell** and run `ls /var/data/reports` to see the report file. Remove the test report with `rm /var/data/reports/<id>.json`.
4. Deploy again (Manual Deploy → Deploy latest commit) or restart the service from the dashboard. Open the shared link again. It must still work; that proves the disk keeps data across restarts and deploys.
5. Send one test report from an answer (**Report** in the chat) and see the new file in `/var/data/reports`. Remove it after you check it.

## 4. Use the address everywhere

After step 3 passes, use `https://<your-name>.onrender.com` in each place that needs it:

1. **Showcase buttons and legal links** (four “Open Kora” buttons plus Privacy, Terms and License):

   ```bash
   node store/website/build/set-urls.mjs --site https://kora-dkb3wl.freebuff.site --app https://<your-name>.onrender.com
   node store/website/build/stage.mjs
   ```

   Then deploy `deploy.json` to the showcase production environment and publish it. Until then, the buttons still point to `http://127.0.0.1:3000/`.
2. **Google Play privacy policy URL:** `https://<your-name>.onrender.com/privacy`. The page terms are at `/terms`. Replace `[your site]` in `store/listing.md` with the address.
3. **Android build:** in GitHub set the Actions variable `KORA_URL` to `https://<your-name>.onrender.com` (Settings → Secrets and variables → Actions → Variables). The release workflow and local `-PkoraStartUrl=` builds use it.
4. **Repo link (optional):** add `KORA_REPO_URL` under Render’s Environment if the repo is public.

## Custom domain (optional)

1. In Render open the service → **Settings → Custom Domains → Add Custom Domain**, enter the host (for example `kora.example.com`), and copy the target Render shows.
2. At your domain registrar, add the record type Render shows: a CNAME for a subdomain, or an A/ALIAS record for a bare domain. Render issues and renews the TLS certificate.
3. When Render shows the domain as verified, run step 4 again with the new address: `set-urls.mjs --site https://kora-dkb3wl.freebuff.site --app https://kora.example.com`, stage and publish the showcase, update `KORA_URL`, and use `https://kora.example.com/privacy` for Play.

## Data folder, backups and moderation

- **What is stored:** `/var/data/shares/<id>.json` (each public page) and `/var/data/reports/<id>.json` (each report). Nothing else is written; chats, keys and prompts stay in the browser or pass through memory (see `/privacy`).
- **Persistence:** the disk survives deploys, restarts and instance moves. Data outside `/var/data` is lost on each deploy.
- **Limits of a disk:** one instance only; do not enable autoscaling. Each deploy stops the old instance before it starts the new one, so expect a few seconds of downtime. The disk is not available during the build; Kora only writes to it at run time.
- **Snapshots:** Render snapshots the disk every 24 hours and keeps snapshots for 7 days (service → **Disk**). A restore replaces the whole disk and loses later changes.
- **Moderation and cleanup:** open the service’s **Shell** in Render.
  - `ls -lt /var/data/reports` lists reports (newest first).
  - Take down a reported page at once with `rm /var/data/shares/<pageId>.json`, using the `pageId` from the report. No restart or creator token is needed.
  - After review, remove the report: `rm /var/data/reports/<id>.json`.
  - Count files: `ls /var/data/shares | wc -l` and `ls /var/data/reports | wc -l`.
- **Backups:** Render’s daily snapshots cover the last 7 days. For an extra copy, use Render’s SSH/SCP (see Render’s “Persistent Disks” docs) to copy `/var/data`, or copy files from the Shell.
- **Capacity:** 1 GB fits the built-in caps (500 shares, 2,000 reports, each at most about 210 KB). If the disk gets full, increase its size in Render without downtime.

## If something fails

| Symptom | Check |
| --- | --- |
| Build fails | Read the build log. `render.yaml` uses `npm ci --include=dev` so Vite and TypeScript are installed even if `NODE_ENV` is production. The lockfile matches `package.json`. |
| Deploy fails or `/api/health` fails | Use Render’s service log. The server logs `Kora is running at ...` on start and reads `PORT` from the environment. |
| App page returns 404 at `/` | Make sure the build produced `dist/index.html` and the start command is `npm start`. |
| A shared link returns 404 or the disk seems empty | Confirm `KORA_DATA_DIR=/var/data` and the disk mount path is `/var/data` (service settings). |
| `/privacy` has no contact email | Set `KORA_CONTACT_EMAIL` under Environment and save; the page shows it on the next request. |
| `check-public.mjs --share` shows `terms_required` or `terms_outdated` | The terms version in `shared/public-pages.json` differs from the deployed server. Deploy the latest commit. |
| Link card has no image or an `http://` URL | Re-run `check-public.mjs --share`. Render forwards `X-Forwarded-Proto`, and the server trusts one proxy hop. |

## Other hosts

Render is the prepared path. Kora can run on any host that gives a Node 20.19+ (or 22.12+/24) web service, HTTPS, and a writable persistent folder:

- Build: `npm ci --include=dev && npm run build`
- Start: `npm start` (listens on `PORT`, default 3000)
- Environment: `KORA_DATA_DIR` = the mount path, `KORA_CONTACT_EMAIL`, optional `KORA_REPO_URL` and `KORA_API_KEY`
- Health check: `/api/health`
- Data folder: the server creates `shares/` and `reports/` under `KORA_DATA_DIR` and needs write access.
- HTTPS proxy: keep the proxy’s `X-Forwarded-Proto` and `Host` headers so link cards use the public `https://` address and request limits see the visitor’s address.
- Keep exactly one instance; the data folder is local files.
