import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  readdirSync,
} from 'node:fs';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { escapeHtml } from './html.mjs';

/**
 * Shared Agent pages.
 *
 * Each shared page is one small JSON file on disk. The link is public, the
 * delete token is shown only once to the creator, and we store only its hash.
 * Pages expire automatically after KORA_SHARE_TTL_DAYS (default 30 days).
 * A person must accept the Terms for public pages before a new link is made.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const PUBLIC_PAGES = JSON.parse(readFileSync(new URL('../shared/public-pages.json', import.meta.url), 'utf8'));

/** Version of the Terms for public pages that this server accepts. */
export const SHARE_TERMS_VERSION = PUBLIC_PAGES.termsVersion;

// The shared page runs inside a sandboxed frame (no allow-same-origin), so
// its scripts can never read Kora's stored chats or keys. This header is a
// second layer; the wrapper itself has no scripts and no secrets.
const SHARE_SANDBOX = [
  'allow-scripts',
  'allow-forms',
  'allow-modals',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-downloads',
].join(' ');

export const SHARE_CSP = [
  "default-src 'none'",
  'img-src https: data: blob:',
  'media-src https: data: blob:',
  "style-src 'unsafe-inline' https:",
  'font-src https: data:',
  "script-src 'unsafe-inline' https:",
  'connect-src https:',
  "frame-src 'self' data: blob:",
  "base-uri 'none'",
  'form-action https:',
  'frame-ancestors *',
].join('; ');

const MAX_HTML_CHARS = 200_000;
const ID_PATTERN = /^[A-Za-z0-9_-]{10,24}$/;

function readIntEnv(name, fallback, min, max) {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(raw)));
}

export const SHARE_TTL_DAYS = readIntEnv('KORA_SHARE_TTL_DAYS', 30, 1, 365);
const SHARE_MAX = readIntEnv('KORA_SHARE_MAX', 500, 10, 20_000);

function sharesDir() {
  const base = process.env.KORA_DATA_DIR
    ? path.resolve(process.env.KORA_DATA_DIR)
    : path.join(rootDir, 'data');
  return path.join(base, 'shares');
}

function fileFor(id) {
  return path.join(sharesDir(), `${id}.json`);
}

function ensureDir() {
  mkdirSync(sharesDir(), { recursive: true });
}

export class ShareError extends Error {
  constructor(message, status = 400, code = 'share_error') {
    super(message);
    this.name = 'ShareError';
    this.status = status;
    this.code = code;
  }
}

function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

function cleanTitle(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70);
}

function titleFromHtml(html) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return 'Shared Kora page';
  return cleanTitle(match[1].replace(/<[^>]*>/g, '')) || 'Shared Kora page';
}

function decodeEntities(text) {
  return String(text)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function cleanSummary(value) {
  return String(value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

/**
 * A short line for link cards in chat apps. Uses the page's own description
 * meta tag, then its first paragraph, then a neutral fallback.
 */
export function descriptionFromHtml(html) {
  const source = typeof html === 'string' ? html : '';
  const metas = source.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metas) {
    if (!/\b(?:name|property)\s*=\s*["'](?:description|og:description)["']/i.test(tag)) continue;
    const hit = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (!hit) continue;
    const value = cleanSummary(decodeEntities(hit[1] ?? hit[2] ?? ''));
    if (value) return value;
  }
  const paragraph = source.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
  const fallback = paragraph ? cleanSummary(decodeEntities(paragraph[1].replace(/<[^>]*>/g, ' '))) : '';
  return fallback || 'A page made with Kora. Open it in your browser.';
}

function pruneExpired() {
  let dir;
  try {
    dir = sharesDir();
    ensureDir();
  } catch {
    return;
  }
  let files = [];
  try {
    files = readdirSync(dir).filter((name) => name.endsWith('.json'));
  } catch {
    return;
  }
  const now = Date.now();
  for (const name of files) {
    const file = path.join(dir, name);
    try {
      const record = JSON.parse(readFileSync(file, 'utf8'));
      if (!record || typeof record.expiresAt !== 'number' || record.expiresAt <= now) {
        unlinkSync(file);
      }
    } catch {
      // A broken file cannot be served. Remove it so it stops taking space.
      try {
        unlinkSync(file);
      } catch {
        // Ignore cleanup errors.
      }
    }
  }
}

function countShares() {
  try {
    return readdirSync(sharesDir()).filter((name) => name.endsWith('.json')).length;
  } catch {
    return 0;
  }
}

export function validateShareInput(body) {
  const raw = body && typeof body === 'object' ? body : {};
  const html = typeof raw.html === 'string' ? raw.html.trim() : '';
  if (html.length < 40) {
    throw new ShareError('There is no page to share yet.', 400, 'empty_html');
  }
  if (html.length > MAX_HTML_CHARS) {
    throw new ShareError('This page is too big to share. Keep it under 200,000 characters.', 413, 'too_large');
  }
  if (!/<html[\s>]/i.test(html) || !/<\/html\s*>/i.test(html)) {
    throw new ShareError('Only a complete HTML page can be shared.', 400, 'invalid_html');
  }
  const title = cleanTitle(raw.title) || titleFromHtml(html);
  return { html, title };
}

export function createShare(body) {
  const raw = body && typeof body === 'object' ? body : {};
  // Google Play's user content rules ask for accepted terms before a user
  // makes content public. The app sends this only after the terms screen.
  if (raw.acceptTerms !== true) {
    throw new ShareError('Read and accept the Terms for public pages first.', 400, 'terms_required');
  }
  if (raw.termsVersion !== SHARE_TERMS_VERSION) {
    throw new ShareError('The Terms for public pages changed. Read and accept them again.', 400, 'terms_outdated');
  }
  const { html, title } = validateShareInput(raw);
  ensureDir();
  pruneExpired();
  if (countShares() >= SHARE_MAX) {
    throw new ShareError('Sharing is full right now. Try again later.', 503, 'share_full');
  }

  const id = randomBytes(9).toString('base64url');
  const token = randomBytes(24).toString('base64url');
  const now = Date.now();
  const expiresAt = now + SHARE_TTL_DAYS * 24 * 60 * 60 * 1000;
  const record = {
    id,
    title,
    html,
    createdAt: now,
    expiresAt,
    tokenHash: hashToken(token),
  };

  const file = fileFor(id);
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temp, JSON.stringify(record), { encoding: 'utf8', mode: 0o600 });
  renameSync(temp, file);

  return {
    id,
    url: `/s/${id}`,
    token,
    title,
    createdAt: now,
    expiresAt,
    ttlDays: SHARE_TTL_DAYS,
  };
}

export function getShare(id) {
  if (!ID_PATTERN.test(String(id || ''))) return null;
  let record;
  try {
    record = JSON.parse(readFileSync(fileFor(id), 'utf8'));
  } catch {
    return null;
  }
  if (!record || typeof record.html !== 'string' || typeof record.expiresAt !== 'number') return null;
  if (record.expiresAt <= Date.now()) {
    try {
      unlinkSync(fileFor(id));
    } catch {
      // Ignore cleanup errors.
    }
    return null;
  }
  return record;
}

export function deleteShare(id, token) {
  const record = getShare(id);
  if (!record) return { ok: false, status: 404, error: 'That shared page was not found, or it expired.' };
  if (typeof token !== 'string' || !token) {
    return { ok: false, status: 403, error: 'Only the person who made this link can delete it.' };
  }
  const given = Buffer.from(hashToken(token));
  const expected = Buffer.from(String(record.tokenHash || ''));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, status: 403, error: 'Only the person who made this link can delete it.' };
  }
  try {
    unlinkSync(fileFor(id));
  } catch {
    return { ok: false, status: 404, error: 'That shared page was already removed.' };
  }
  return { ok: true };
}

// Generated pages often use localStorage. Inside the opaque-origin frame it
// throws, so give the page a small in-memory version (same idea as preview).
const STORAGE_SHIM = '<script data-kora-share="storage">(function(){var d=Object.create(null);var s={getItem:function(k){k=String(k);return k in d?d[k]:null},setItem:function(k,v){k=String(k);d[k]=String(v)},removeItem:function(k){delete d[String(k)]},clear:function(){d=Object.create(null)},key:function(i){var ks=Object.keys(d);return i>=0&&i<ks.length?ks[i]:null}};try{Object.defineProperty(s,"length",{get:function(){return Object.keys(d).length}})}catch(e){}try{window.localStorage.getItem("__kora");}catch(e){["localStorage","sessionStorage"].forEach(function(name){try{Object.defineProperty(window,name,{configurable:true,get:function(){return s}})}catch(err){}});}})();</script>';

function prepareSharedDocument(html) {
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (match) => `${match}\n${STORAGE_SHIM}`);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, (match) => `${match}\n<head>${STORAGE_SHIM}</head>`);
  }
  return `<!DOCTYPE html><html><head>${STORAGE_SHIM}</head><body>${html}</body></html>`;
}

/**
 * Public wrapper for a shared page. The model-written HTML loads in a
 * sandboxed iframe with an opaque origin; the wrapper adds only link-card
 * metadata, the "Made with Kora" badge and the "Report this page" link.
 * This stays safe even when a proxy strips the Content-Security-Policy header.
 */
export function renderShareHtml(record, options = {}) {
  const title = escapeHtml(record.title || 'Shared Kora page');
  const description = escapeHtml(descriptionFromHtml(record.html));
  const pageTitle = `${title} — Shared with Kora`;
  const rawOrigin = typeof options.origin === 'string' ? options.origin.replace(/\/+$/, '') : '';
  const origin = /^https?:\/\/[A-Za-z0-9.\-:\[\]]+$/i.test(rawOrigin) ? rawOrigin : '';
  const id = encodeURIComponent(String(record.id || ''));
  const shareUrl = origin ? `${origin}/s/${id}` : `/s/${id}`;
  const imageUrl = origin ? `${origin}/og-share.png` : '';
  const doc = prepareSharedDocument(record.html);

  const metaLines = [
    `<meta name="description" content="${description}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Kora">',
    `<meta property="og:title" content="${pageTitle}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${escapeHtml(shareUrl)}">`,
    imageUrl ? `<meta property="og:image" content="${escapeHtml(imageUrl)}">` : '',
    imageUrl ? '<meta property="og:image:width" content="1200">' : '',
    imageUrl ? '<meta property="og:image:height" content="630">' : '',
    '<meta property="og:image:alt" content="Kora — free AI chat that builds real websites">',
    `<meta name="twitter:card" content="${imageUrl ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${pageTitle}">`,
    `<meta name="twitter:description" content="${description}">`,
    imageUrl ? `<meta name="twitter:image" content="${escapeHtml(imageUrl)}">` : '',
  ].filter(Boolean).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>${pageTitle}</title>
${metaLines}
<style>
html,body{margin:0;height:100%;background:#F3EFE6;overflow:hidden}
iframe{position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff;display:block}
.kora-badge,.kora-report{position:fixed;bottom:14px;z-index:10;display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:999px;background:#F3EFE6;color:#23211C;border:1px solid rgba(35,33,28,.3);font:600 12px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;text-decoration:none;box-shadow:0 4px 16px rgba(0,0,0,.16);letter-spacing:.01em}
.kora-badge{right:14px}
.kora-badge strong{font-weight:800}
.kora-report{left:14px;color:#4B463E}
@media (max-width:330px){.kora-badge,.kora-report{font-size:11px;padding:7px 9px}}
</style>
</head>
<body>
<iframe title="${title}" sandbox="${SHARE_SANDBOX}" referrerpolicy="no-referrer" srcdoc="${escapeHtml(doc)}"></iframe>
<a class="kora-badge" href="/welcome?ref=share" target="_blank" rel="noopener" aria-label="Made with Kora. Open Kora.">Made with <strong>Kora</strong></a>
<a class="kora-report" href="/report?page=${id}" aria-label="Report this shared page">Report this page</a>
</body>
</html>`;
}
