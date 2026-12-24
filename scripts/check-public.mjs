// Check a deployed Kora address: app shell, public pages, HTTPS redirect and,
// with --share, one shared-page round trip through the data folder.
//
// Usage:
//   node scripts/check-public.mjs https://your-kora.onrender.com
//   node scripts/check-public.mjs https://your-kora.onrender.com --share
//
// Local check (needs a production build, not `npm run dev`):
//   npm run build && PORT=3000 node server/index.mjs
//   node scripts/check-public.mjs http://127.0.0.1:3000 --local --share
//
// --share  Create one test shared page, check its link card, sandbox, report
//          link and report form, then delete it. This proves that the server
//          can write to its data folder.
// --local  Allow a plain http:// address on localhost or 127.0.0.1.
//
// Needs Node 20 or newer. Exit code 0 means no check failed; the last line
// says whether any warnings remain.

import { readFileSync } from 'node:fs';

const PUBLIC_PAGES = JSON.parse(readFileSync(new URL('../shared/public-pages.json', import.meta.url), 'utf8'));

// Page checks: path, name in the output, and text that must be in the page.
// Keep these markers in step with public/*.html.
const PAGES = [
  ['/privacy', 'privacy', 'Your chats are yours'],
  ['/terms', 'terms', 'Share your work. <em>Respect people.</em>'],
  ['/welcome', 'welcome', 'Say it.<br>See it.'],
  ['/report', 'report', 'Report a shared page'],
  ['/license', 'license', 'MIT License'],
];

// The shared-page wrapper adds this to the page title (server/shares.mjs).
const SHARE_TITLE_SUFFIX = 'Shared with Kora';

const TEST_ID = 'koraDeployCheck0001';
const TIMEOUT_MS = 15_000;
const TEST_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Kora deploy check</title>
<meta name="description" content="Temporary test page from the Kora deploy check.">
</head>
<body>
<h1>Kora deploy check</h1>
<p>This page comes from the public address check and is removed right after the test.</p>
</body>
</html>`;

const args = process.argv.slice(2);
const flags = new Set(args.filter((arg) => arg.startsWith('--')));
const address = args.find((arg) => !arg.startsWith('--'));
const unknownFlags = [...flags].filter((flag) => flag !== '--share' && flag !== '--local');

if (!address || unknownFlags.length) {
  if (unknownFlags.length) console.error(`Unknown option: ${unknownFlags.join(', ')}`);
  console.error('Usage: node scripts/check-public.mjs <https://your-kora-address> [--share] [--local]');
  console.error('  --share  Also create, check and delete one test shared page (tests the data folder).');
  console.error('  --local  Allow http:// on localhost or 127.0.0.1 only.');
  process.exit(1);
}

let parsed;
try {
  parsed = new URL(address);
} catch {
  console.error(`Not a valid URL: ${address}`);
  process.exit(1);
}
const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname);
const isHttps = parsed.protocol === 'https:';
if (!isHttps && !(parsed.protocol === 'http:' && flags.has('--local') && isLocal)) {
  console.error('Use the public https:// address, for example https://kora.onrender.com.');
  console.error('Plain http:// is allowed only with --local on localhost or 127.0.0.1.');
  process.exit(1);
}
const base = parsed.origin;

let passed = 0;
let failed = 0;
let warned = 0;
const notes = [];

class Skip extends Error {}

function ok(name, detail = '') {
  passed += 1;
  console.log(`  OK    ${name.padEnd(18)} ${detail}`.trimEnd());
}
function fail(name, detail) {
  failed += 1;
  console.log(`  FAIL  ${name.padEnd(18)} ${detail}`);
}
function warn(name, detail) {
  warned += 1;
  console.log(`  WARN  ${name.padEnd(18)} ${detail}`);
}
function check(condition, message) {
  if (!condition) throw new Error(message);
}
async function run(name, fn, hint = '') {
  try {
    const detail = await fn();
    ok(name, detail || '');
    return true;
  } catch (err) {
    if (err instanceof Skip) {
      warn(name, err.message);
      return false;
    }
    fail(name, `${errorText(err)}${hint ? ` ${hint}` : ''}`);
    return false;
  }
}
async function request(path, options = {}) {
  const target = /^https?:\/\//.test(path) ? path : `${base}${path}`;
  return fetch(target, {
    method: options.method || 'GET',
    headers: { 'user-agent': 'kora-public-check/1.0', ...(options.headers || {}) },
    body: options.body,
    redirect: options.redirect || 'follow',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}
function errorText(err) {
  return err?.cause?.code ? `${err.message} (${err.cause.code})` : err?.message || String(err);
}

console.log(`\nKora public check — ${base}`);
console.log(`Mode: ${flags.has('--share') ? 'pages + shared-page round trip' : 'pages only (add --share to test the data folder)'}\n`);

/* ------------------------------------------------------------------ */
/* App and API                                                         */
/* ------------------------------------------------------------------ */

await run('health', async () => {
  const res = await request('/api/health');
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    // Not JSON.
  }
  check(res.status === 200, `HTTP ${res.status}`);
  check(data && data.ok === true, 'response is not JSON with ok: true');
  return `HTTP 200, version ${data.version || 'unknown'}`;
});

await run('config', async () => {
  const res = await request('/api/config');
  const data = await res.json().catch(() => null);
  check(res.status === 200 && data, `HTTP ${res.status}`);
  check(typeof data.keylessCount === 'number' && typeof data.shareTtlDays === 'number', 'missing keylessCount or shareTtlDays');
  return `${data.keylessCount} keyless sources, shares last ${data.shareTtlDays} days, /v1 API ${data.apiLocked ? 'locked' : 'open'}`;
});

let appShell = '';
await run('app shell', async () => {
  const res = await request('/');
  appShell = await res.text();
  check(res.status === 200, `HTTP ${res.status}`);
  check((res.headers.get('content-type') || '').includes('text/html'), 'content type is not HTML');
  check(appShell.includes('id="root"'), 'no app root element');
  check(appShell.includes('manifest.webmanifest'), 'no manifest link');
  return `HTTP 200, ${appShell.length} characters`;
});

await run('app bundle', async () => {
  const hit = appShell.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/);
  check(hit, 'no built script tag found in the app shell');
  const res = await request(hit[1]);
  const body = await res.text();
  check(res.status === 200, `HTTP ${res.status} for ${hit[1]}`);
  check((res.headers.get('content-type') || '').includes('javascript'), 'script has the wrong content type');
  check(body.length > 1000, 'script is empty');
  return `${hit[1]} (${Math.round(body.length / 1024)} KB)`;
});

await run('manifest', async () => {
  const res = await request('/manifest.webmanifest');
  const data = await res.json().catch(() => null);
  check(res.status === 200 && data, `HTTP ${res.status}`);
  check(data.name || data.short_name, 'manifest has no name');
  return data.name || data.short_name;
});

await run('service worker', async () => {
  const res = await request('/sw.js');
  const body = await res.text();
  check(res.status === 200, `HTTP ${res.status}`);
  check((res.headers.get('content-type') || '').includes('javascript'), 'wrong content type');
  check(body.length > 100, 'file is empty');
  return 'sw.js served';
});

/* ------------------------------------------------------------------ */
/* Public pages                                                        */
/* ------------------------------------------------------------------ */

let privacyHtml = '';
for (const [pagePath, name, marker] of PAGES) {
  await run(name, async () => {
    const res = await request(pagePath);
    const text = await res.text();
    check(res.status === 200, `HTTP ${res.status}`);
    const type = res.headers.get('content-type') || '';
    if (pagePath === '/license') {
      check(type.includes('text/plain'), `content type is ${type || 'empty'}`);
      check(text.includes(marker), 'license text not found');
      return 'MIT License';
    }
    check(type.includes('text/html'), `content type is ${type || 'empty'}`);
    check(text.includes('<title>') && text.includes('Kora'), 'not a Kora page');
    check(!text.includes('{{'), 'unfilled placeholder in page');
    check(text.includes(marker), `expected page text not found: ${marker}`);
    if (pagePath === '/privacy') privacyHtml = text;
    if (pagePath === '/report') check((res.headers.get('x-robots-tag') || '').includes('noindex'), 'report page is not noindex');
    return 'HTTP 200';
  });
}

if (privacyHtml) {
  const mail = privacyHtml.match(/href="mailto:([^"]+)"/);
  if (mail) {
    notes.push(`Contact email shown on the public pages: ${mail[1]}`);
  } else if (isHttps) {
    fail('contact email', 'not shown on /privacy or /report. Set KORA_CONTACT_EMAIL to your public email; Google Play expects a contact on the privacy page.');
  } else {
    warn('contact email', 'not shown on /privacy or /report. Set KORA_CONTACT_EMAIL to your public email; Google Play expects a contact on the privacy page.');
  }
  notes.push(
    privacyHtml.includes('<!--repo-start-->')
      ? 'Repo link shown on the public pages.'
      : 'No repo link shown (optional; add KORA_REPO_URL under Render Environment to show one).'
  );
} else {
  notes.push('Contact email and repo link could not be checked because /privacy did not load.');
}

await run('share image', async () => {
  const res = await request('/og-share.png');
  const buf = Buffer.from(await res.arrayBuffer());
  check(res.status === 200, `HTTP ${res.status}`);
  check((res.headers.get('content-type') || '').includes('image/png'), 'not a PNG image');
  check(buf.length > 28 && buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG', 'file is not a PNG image');
  return `image/png ${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}, ${Math.round(buf.length / 1024)} KB`;
});

await run('missing link', async () => {
  const res = await request(`/s/${TEST_ID}`);
  check(res.status === 404, `HTTP ${res.status}, expected 404`);
  return 'HTTP 404 for an unknown /s/<id>';
});

if (isHttps) {
  await run('https redirect', async () => {
    let res;
    try {
      res = await fetch(`http://${parsed.host}/`, {
        redirect: 'manual',
        headers: { 'user-agent': 'kora-public-check/1.0' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      const code = err?.cause?.code;
      if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ENOTFOUND' || err?.name === 'TimeoutError') {
        throw new Skip(`could not reach port 80 from here (${code || 'timeout'}); open http://${parsed.host}/ in a browser to confirm it redirects`);
      }
      throw err;
    }
    const location = res.headers.get('location') || '';
    check([301, 302, 303, 307, 308].includes(res.status), `HTTP ${res.status}, expected a redirect to https://`);
    check(location.startsWith('https://'), `redirect target is not https:// (${location || 'no Location header'})`);
    return `HTTP ${res.status} to ${location}`;
  });
}

/* ------------------------------------------------------------------ */
/* Shared page round trip (--share)                                    */
/* ------------------------------------------------------------------ */

if (!flags.has('--share')) {
  notes.push('Data folder not tested. Run again with --share to create, check and delete one test shared page.');
} else {
  let share = null;
  await run('share create', async () => {
    const res = await request('/api/share', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        html: TEST_HTML,
        title: 'Kora deploy check',
        acceptTerms: true,
        termsVersion: PUBLIC_PAGES.termsVersion,
      }),
    });
    const data = await res.json().catch(() => null);
    check(res.status === 201 && data?.ok === true && data.id && data.token, `HTTP ${res.status}${data?.error ? `: ${data.error}` : ''}`);
    share = data;
    return `${data.url} saved to the data folder`;
  });

  if (share && share.id && share.token) {
    const sharePath = `/s/${share.id}`;
    const expectedUrl = `${base}${sharePath}`;
    const expectedImage = `${base}/og-share.png`;
    let wrapper = null;

    await run('shared page', async () => {
      const res = await request(sharePath);
      const html = await res.text();
      check(res.status === 200, `HTTP ${res.status}`);
      check((res.headers.get('content-type') || '').includes('text/html'), 'content type is not HTML');
      wrapper = { res, html };
      return `HTTP 200 at ${sharePath}`;
    });

    await run('link card', async () => {
      check(wrapper, 'shared page did not load');
      const { html } = wrapper;
      const ogTitle = (html.match(/<meta property="og:title" content="([^"]*)">/) || [])[1] || '';
      check(ogTitle.includes('Kora deploy check') && ogTitle.includes(SHARE_TITLE_SUFFIX), `og:title is "${ogTitle}"`);
      check(html.includes(`<meta property="og:url" content="${expectedUrl}">`), `og:url is not ${expectedUrl}`);
      check(html.includes(`<meta property="og:image" content="${expectedImage}">`), `og:image is not ${expectedImage}`);
      check(html.includes('name="twitter:card" content="summary_large_image"'), 'twitter card is not summary_large_image');
      return `og:url ${expectedUrl}, image ${expectedImage}`;
    });

    await run('sandbox', async () => {
      check(wrapper, 'shared page did not load');
      const { res, html } = wrapper;
      const csp = res.headers.get('content-security-policy') || '';
      const robots = res.headers.get('x-robots-tag') || '';
      check(html.includes('sandbox="allow-scripts'), 'iframe sandbox is missing');
      check(!html.includes('allow-same-origin'), 'iframe sandbox must not allow same-origin');
      check(html.includes('href="/welcome?ref=share"'), 'Made with Kora badge link is missing');
      check(csp.includes("default-src 'none'"), 'CSP header is missing');
      check(robots.includes('noindex'), 'page is not marked noindex');
      return 'opaque-origin iframe, CSP header kept, noindex';
    });

    await run('report link', async () => {
      check(wrapper, 'shared page did not load');
      const { html } = wrapper;
      check(html.includes(`href="/report?page=${share.id}"`) && html.includes('Report this page'), 'Report this page link is missing from the shared page');
      const form = await request(`/report?page=${encodeURIComponent(share.id)}`);
      const formHtml = await form.text();
      check(form.status === 200, `report form answered HTTP ${form.status}`);
      check(
        formHtml.includes('name="reason"') && PUBLIC_PAGES.reasons.every((reason) => formHtml.includes(`value="${reason.id}"`)),
        'report form is missing reasons'
      );
      check(formHtml.includes('Kora deploy check'), 'report form does not show the page title');
      return `form open with all ${PUBLIC_PAGES.reasons.length} reasons`;
    });

    const removeHint = flags.has('--local')
      ? `Remove shares/${share.id}.json from the data folder by hand.`
      : `Remove /var/data/shares/${share.id}.json by hand in the Render Shell.`;
    await run(
      'share delete',
      async () => {
        const res = await request(`/api/share/${share.id}`, {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token: share.token }),
        });
        check(res.status === 200, `delete answered HTTP ${res.status}`);
        const after = await request(sharePath);
        check(after.status === 404, `link still answers HTTP ${after.status} after delete`);
        return 'test page removed from the data folder';
      },
      removeHint
    );
  }

  if (failed === 0) {
    notes.push('The test page was written to and removed from the data folder. To confirm persistence, restart or redeploy the service, then open a shared link again.');
  }
}

/* ------------------------------------------------------------------ */
/* Summary                                                             */
/* ------------------------------------------------------------------ */

console.log('');
for (const note of notes) console.log(`  Note: ${note}`);
console.log(`\n${passed} passed, ${failed} failed, ${warned} warning${warned === 1 ? '' : 's'}`);
if (failed) {
  console.log('Some checks failed. Read the FAIL lines above.');
  process.exit(1);
}
if (warned) {
  console.log(isHttps ? 'Checks passed with warnings. Read the WARN lines before you go live.' : 'Local checks passed with warnings. Read the WARN lines above.');
} else {
  console.log(isHttps ? 'All checks passed. The public address is ready.' : 'All local checks passed.');
}
