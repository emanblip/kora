import express from 'express';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID, timingSafeEqual } from 'node:crypto';

import { PROVIDERS, PROVIDER_MAP, DEFAULT_ORDER, MODEL_COUNT } from './catalog.mjs';
import {
  RouteError,
  routeChat,
  sanitizeMessages,
  normalizeCredentials,
  normalizeCustomCredential,
  getProviderStatus,
  testCredential,
  listProviderModels,
} from './router.mjs';
import {
  ShareError,
  SHARE_CSP,
  SHARE_TTL_DAYS,
  createShare,
  getShare,
  deleteShare,
  renderShareHtml,
} from './shares.mjs';
import {
  ReportError,
  createAnswerReport,
  createPageReport,
} from './reports.mjs';
import { renderReportErrorPage, renderReportPage } from './report-page.mjs';
import { escapeHtml } from './html.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const isDev = process.argv.includes('--dev');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const VERSION = '1.0.0';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
// Images travel as small compressed data URLs. Text is capped separately.
app.use(express.json({ limit: '12mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function envCredentials() {
  const creds = {};
  const add = (id, value) => {
    if (typeof value === 'string' && value.trim()) creds[id] = { apiKey: value.trim() };
  };
  add('groq', process.env.GROQ_API_KEY);
  add('google', process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  add('openrouter', process.env.OPENROUTER_API_KEY);
  add('cerebras', process.env.CEREBRAS_API_KEY);
  add('mistral', process.env.MISTRAL_API_KEY);

  if (process.env.KORA_CUSTOM_BASE_URL && process.env.KORA_CUSTOM_MODEL) {
    try {
      creds.custom = normalizeCustomCredential({
        baseUrl: process.env.KORA_CUSTOM_BASE_URL,
        model: process.env.KORA_CUSTOM_MODEL,
        apiKey: process.env.KORA_CUSTOM_API_KEY || '',
        name: process.env.KORA_CUSTOM_NAME || 'Custom endpoint',
        vision: process.env.KORA_CUSTOM_VISION === '1',
      });
    } catch (err) {
      console.warn('[kora] Ignoring invalid custom endpoint environment variables:', err.message);
    }
  }
  return creds;
}

function envOrder(creds) {
  const order = [...DEFAULT_ORDER];
  if (creds.custom) order.push('custom');
  return order;
}

function apiAuthOk(req) {
  const required = process.env.KORA_API_KEY;
  if (!required) return true;
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const a = Buffer.from(token);
  const b = Buffer.from(required);
  return a.length === b.length && timingSafeEqual(a, b);
}

function sendOpenAIError(res, status, message, type = 'api_error', code = null) {
  if (res.headersSent) return;
  res.status(status).json({ error: { message, type, param: null, code } });
}

function isAbortLike(err) {
  return err?.code === 'aborted' || err?.name === 'AbortError';
}

function sseHeaders() {
  return {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  };
}

/* ------------------------------------------------------------------ */
/* Request limits (in memory, per network address)                    */
/* ------------------------------------------------------------------ */

function envInt(name, fallback, min, max) {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

const RATE_WINDOW_MS = envInt('KORA_RATE_WINDOW_SEC', 300, 10, 86_400) * 1000;
const RATE_LIMITS = {
  chat: { limit: envInt('KORA_RATE_CHAT', 60, 1, 100_000), windowMs: RATE_WINDOW_MS },
  keys: { limit: envInt('KORA_RATE_KEYS', 40, 1, 100_000), windowMs: RATE_WINDOW_MS },
  share: { limit: envInt('KORA_RATE_SHARE', 8, 1, 100_000), windowMs: 60 * 60 * 1000 },
  report: { limit: envInt('KORA_RATE_REPORT', 20, 1, 100_000), windowMs: 60 * 60 * 1000 },
};
const rateBuckets = new Map();

/**
 * Fixed-window, in-memory request limit per IP. Restarting the server clears
 * it. We keep no IP history on disk and write no IP addresses to logs.
 */
function allowRequest(bucket, req, res, openai = false, html = false) {
  const config = RATE_LIMITS[bucket];
  if (!config) return true;
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  let entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + config.windowMs };
    rateBuckets.set(key, entry);
  }
  entry.count += 1;

  if (rateBuckets.size > 5000) {
    for (const [entryKey, item] of rateBuckets) {
      if (item.resetAt <= now) rateBuckets.delete(entryKey);
    }
    if (rateBuckets.size > 20_000) rateBuckets.clear();
  }

  res.setHeader('X-RateLimit-Limit', String(config.limit));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, config.limit - entry.count)));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

  if (entry.count > config.limit) {
    const wait = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(wait));
    const message = `Too many requests from this network. Try again in ${wait}s.`;
    if (openai) sendOpenAIError(res, 429, message, 'rate_limit_error', 'rate_limited');
    else if (html) res.status(429).type('html').send(renderPublicPage(renderReportErrorPage(message)));
    else res.status(429).json({ error: message, retryAfter: wait, code: 'rate_limited' });
    return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* App API                                                             */
/* ------------------------------------------------------------------ */

app.get('/api/health', (req, res) => {
  res.json({ ok: true, version: VERSION, providers: getProviderStatus() });
});

app.get('/api/config', (req, res) => {
  const creds = envCredentials();
  res.json({
    version: VERSION,
    apiLocked: Boolean(process.env.KORA_API_KEY),
    apiBase: '/v1',
    modelCount: MODEL_COUNT,
    keylessCount: PROVIDERS.filter((provider) => provider.keyless).length,
    serverKeys: Object.keys(creds),
    apiModels: Object.keys(creds),
    shareTtlDays: SHARE_TTL_DAYS,
  });
});

app.get('/api/status', (req, res) => {
  res.json({ providers: getProviderStatus() });
});

app.post('/api/test-key', (req, res, next) => {
  if (allowRequest('keys', req, res)) next();
}, async (req, res) => {
  try {
    const result = await testCredential(req.body || {});
    res.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof RouteError) {
      res.json({ ok: false, error: err.message, code: err.code, retryAfter: err.retryAfter || 0 });
      return;
    }
    console.error('[test-key] unexpected error:', err?.message || err);
    res.json({ ok: false, error: 'The test failed unexpectedly. Try again.', code: 'test_failed' });
  }
});

app.post('/api/provider-models', (req, res, next) => {
  if (allowRequest('keys', req, res)) next();
}, async (req, res) => {
  try {
    const result = await listProviderModels(req.body || {});
    res.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof RouteError) {
      res.json({ ok: false, error: err.message, code: err.code });
      return;
    }
    console.error('[provider-models] unexpected error:', err?.message || err);
    res.json({ ok: false, error: 'Could not load the model list. Try again.', code: 'models_failed' });
  }
});

app.post('/api/chat', (req, res, next) => {
  if (allowRequest('chat', req, res)) next();
}, async (req, res) => {
  const body = req.body || {};
  const messages = sanitizeMessages(body.messages);
  if (!messages.some((message) => message.role === 'user')) {
    res.status(400).json({ error: 'Add a message first.' });
    return;
  }

  let credentials;
  let providerOrder;
  try {
    credentials = normalizeCredentials(body.credentials || {});
    providerOrder = body.providerOrder;
  } catch (err) {
    res.status(err instanceof RouteError ? err.status : 400).json({ error: err?.message || 'Invalid request.' });
    return;
  }

  let pinned = null;
  if (body.mode === 'pinned') {
    const providerId = typeof body.providerId === 'string' ? body.providerId.slice(0, 40) : '';
    const modelId = typeof body.modelId === 'string' ? body.modelId.slice(0, 200) : '';
    if (!providerId || !modelId) {
      res.status(400).json({ error: 'Pick a model first.' });
      return;
    }
    pinned = {
      providerId,
      modelId,
      modelName: typeof body.modelName === 'string' ? body.modelName.slice(0, 120) : undefined,
      vision: body.vision === true,
    };
  }

  res.writeHead(200, sseHeaders());
  res.flushHeaders?.();

  const controller = new AbortController();
  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
      controller.abort();
    }
  });

  const send = (event, data) => {
    if (closed || res.writableEnded) return;
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      closed = true;
    }
  };

  try {
    const result = await routeChat({
      messages,
      providerOrder,
      credentials,
      pinned,
      signal: controller.signal,
      onEvent: (event) => send(event.type, event.data),
    });
    send('done', {
      providerId: result.providerId,
      providerName: result.providerName,
      modelId: result.modelId,
      modelName: result.modelName,
      latencyMs: result.latencyMs,
      totalMs: result.totalMs,
      usage: result.usage,
      attempts: result.attempts,
      auto: result.auto,
    });
  } catch (err) {
    if (closed || isAbortLike(err)) return;
    if (err instanceof RouteError) {
      send('error', {
        message: err.message,
        code: err.code,
        attempts: err.attempts,
        retryAfter: err.retryAfter,
        partial: Boolean(err.partialContent),
        meta: err.meta || null,
        hint: err.code === 'missing_key' || err.code === 'missing_custom' || err.code === 'no_vision' ? 'add_source' : undefined,
      });
    } else {
      console.error('[chat] unexpected error:', err?.message || err);
      send('error', { message: 'Something went wrong on the relay. Try again.' });
    }
  } finally {
    if (!closed && !res.writableEnded) {
      try {
        res.end();
      } catch {
        // The client is already gone.
      }
    }
  }
});

/* ------------------------------------------------------------------ */
/* OpenAI-compatible API                                               */
/* ------------------------------------------------------------------ */

app.use('/v1', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'X-Routed-Via');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

function resolveModelForApi(modelParam, creds) {
  const raw = typeof modelParam === 'string' ? modelParam.trim() : '';
  if (!raw || raw === 'auto' || raw === 'kora-auto' || raw === 'fusion') return null;

  const colon = raw.indexOf(':');
  if (colon > 0) {
    const prefix = raw.slice(0, colon);
    if (PROVIDER_MAP.has(prefix)) {
      const provider = PROVIDER_MAP.get(prefix);
      const id = raw.slice(colon + 1);
      const known = provider.models.find((entry) => entry.id === id);
      return { providerId: prefix, modelId: id, modelName: known?.name || id };
    }
  }

  for (const provider of PROVIDERS) {
    const known = provider.models.find((entry) => entry.id === raw);
    if (known) return { providerId: provider.id, modelId: raw, modelName: known.name };
  }
  if (creds.custom && raw === creds.custom.model) {
    return { providerId: 'custom', modelId: raw, modelName: raw };
  }
  return { error: `The model '${raw}' is not in Kora's pool. Use 'auto' or check /v1/models.` };
}

app.get('/v1/models', (req, res) => {
  if (!apiAuthOk(req)) {
    sendOpenAIError(res, 401, 'Invalid API key. Send it as "Authorization: Bearer <KORA_API_KEY>".', 'authentication_error', 'invalid_api_key');
    return;
  }
  const creds = envCredentials();
  const data = [{ id: 'auto', object: 'model', created: 0, owned_by: 'kora' }];
  for (const provider of PROVIDERS) {
    for (const model of provider.models) {
      data.push({
        id: model.id,
        object: 'model',
        created: 0,
        owned_by: provider.id,
        name: `${provider.shortName} · ${model.name}`,
      });
    }
  }
  if (creds.custom) {
    data.push({ id: creds.custom.model, object: 'model', created: 0, owned_by: 'custom', name: creds.custom.name });
  }
  res.json({ object: 'list', data });
});

app.post('/v1/chat/completions', async (req, res) => {
  if (!allowRequest('chat', req, res, true)) return;
  if (!apiAuthOk(req)) {
    sendOpenAIError(res, 401, 'Invalid API key. Send it as "Authorization: Bearer <KORA_API_KEY>".', 'authentication_error', 'invalid_api_key');
    return;
  }

  const body = req.body || {};
  const messages = sanitizeMessages(body.messages);
  if (!messages.some((message) => message.role === 'user')) {
    sendOpenAIError(res, 400, 'messages must include at least one user message.', 'invalid_request_error', 'invalid_messages');
    return;
  }

  const creds = envCredentials();
  const resolved = resolveModelForApi(body.model, creds);
  if (resolved?.error) {
    sendOpenAIError(res, 404, resolved.error, 'invalid_request_error', 'model_not_found');
    return;
  }

  const order = envOrder(creds);
  const wantsStream = body.stream === true;

  if (!wantsStream) {
    try {
      const result = await routeChat({ messages, providerOrder: order, credentials: creds, pinned: resolved });
      res.setHeader('X-Routed-Via', `${result.providerId}/${result.modelId}`);
      res.json({
        id: `chatcmpl-${randomUUID()}`,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: resolved ? resolved.modelId : result.modelId,
        choices: [{
          index: 0,
          message: { role: 'assistant', content: result.content },
          finish_reason: result.finishReason || 'stop',
        }],
        usage: result.usage,
      });
    } catch (err) {
      if (isAbortLike(err)) return;
      const status = err instanceof RouteError && err.status >= 400 && err.status < 600 && err.status !== 499 ? err.status : 502;
      sendOpenAIError(res, status, err?.message || 'The request could not be completed.', 'api_error', err?.code || 'route_failed');
    }
    return;
  }

  // Streaming: open the SSE stream only when the first token or meta arrives,
  // so early failures can still return a real HTTP error.
  const controller = new AbortController();
  let closed = false;
  let streamOpen = false;
  let streamModel = resolved?.modelId || 'auto';
  let routedVia = '';
  const id = `chatcmpl-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);

  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
      controller.abort();
    }
  });

  const openStream = () => {
    if (streamOpen || closed) return;
    const headers = {
      ...sseHeaders(),
      'Access-Control-Allow-Origin': '*',
    };
    if (routedVia) headers['X-Routed-Via'] = routedVia;
    res.writeHead(200, headers);
    res.flushHeaders?.();
    streamOpen = true;
  };

  const write = (payload) => {
    if (closed || res.writableEnded) return;
    try {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      closed = true;
    }
  };

  const chunk = (delta, finishReason = null, extra = {}) => ({
    id,
    object: 'chat.completion.chunk',
    created,
    model: streamModel,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    ...extra,
  });

  try {
    const result = await routeChat({
      messages,
      providerOrder: order,
      credentials: creds,
      pinned: resolved,
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === 'meta') {
          streamModel = event.data.modelId;
          routedVia = `${event.data.providerId}/${event.data.modelId}`;
          openStream();
          write(chunk({ role: 'assistant', content: '' }));
        } else if (event.type === 'delta') {
          openStream();
          write(chunk({ content: event.data.text }));
        }
      },
    });
    openStream();
    write(chunk({}, result.finishReason || 'stop', { usage: result.usage }));
    if (!closed) res.write('data: [DONE]\n\n');
  } catch (err) {
    if (closed || isAbortLike(err)) return;
    if (!streamOpen) {
      const status = err instanceof RouteError && err.status >= 400 && err.status < 600 && err.status !== 499 ? err.status : 502;
      sendOpenAIError(res, status, err?.message || 'The request could not be completed.', 'api_error', err?.code || 'route_failed');
      return;
    }
    write({
      error: {
        message: err?.message || 'The stream stopped early.',
        type: 'api_error',
        code: err?.code || 'stream_failed',
      },
    });
    if (!closed) res.write('data: [DONE]\n\n');
  } finally {
    if (streamOpen && !closed && !res.writableEnded) {
      try {
        res.end();
      } catch {
        // Client is gone.
      }
    }
  }
});

app.post('/api/share', (req, res, next) => {
  if (allowRequest('share', req, res)) next();
}, (req, res) => {
  try {
    const result = createShare(req.body || {});
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof ShareError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    console.error('[share] unexpected error:', err?.message || err);
    res.status(500).json({ error: 'Could not make a share link right now. Try again.' });
  }
});

app.delete('/api/share/:id', (req, res, next) => {
  if (allowRequest('keys', req, res)) next();
}, (req, res) => {
  const result = deleteShare(req.params.id, req.body?.token);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/report', (req, res, next) => {
  if (allowRequest('report', req, res)) next();
}, (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const saved = createAnswerReport({ ...body, appVersion: VERSION });
    res.status(201).json({ ok: true, ...saved });
  } catch (err) {
    if (err instanceof ReportError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    console.error('[report] unexpected error:', err?.message || err);
    res.status(500).json({ error: 'Could not send the report right now. Try again.' });
  }
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

app.use('/v1', (req, res) => {
  sendOpenAIError(res, 404, 'Not found. Try /v1/chat/completions or /v1/models.', 'invalid_request_error', 'not_found');
});

/* ------------------------------------------------------------------ */
/* Public pages + shared Agent pages                                  */
/* ------------------------------------------------------------------ */

function renderPublicPage(html) {
  const email = String(process.env.KORA_CONTACT_EMAIL || '').trim();
  const repoUrl = String(process.env.KORA_REPO_URL || '').trim();
  const safeEmail = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email) ? email : '';
  const safeRepo = /^https?:\/\//i.test(repoUrl) ? repoUrl : '';

  let out = html;
  const stripBlock = (name) => {
    out = out.replace(new RegExp(`<!--${name}-start-->[\\s\\S]*?<!--${name}-end-->`, 'g'), '');
  };
  if (safeEmail) out = out.replaceAll('{{CONTACT_EMAIL}}', escapeHtml(safeEmail));
  else stripBlock('contact');
  if (safeRepo) out = out.replaceAll('{{REPO_URL}}', escapeHtml(safeRepo));
  else stripBlock('repo');
  return out;
}

function sendPublicHtml(res, fileName) {
  const base = isDev ? path.join(rootDir, 'public') : distDir;
  try {
    const html = readFileSync(path.join(base, fileName), 'utf8');
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(renderPublicPage(html));
  } catch {
    res.status(404).type('text/plain').send('That page was not found.');
  }
}

function publicOrigin(req) {
  const host = String(req.get('host') || '');
  if (!/^[A-Za-z0-9.\-:\[\]]+$/.test(host)) return '';
  return `${req.protocol}://${host}`;
}

app.get(['/welcome', '/welcome.html'], (req, res) => sendPublicHtml(res, 'welcome.html'));
app.get(['/privacy', '/privacy.html'], (req, res) => sendPublicHtml(res, 'privacy.html'));
app.get(['/terms', '/terms.html'], (req, res) => sendPublicHtml(res, 'terms.html'));
app.get(['/license', '/LICENSE'], (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('text/plain; charset=utf-8').send(readFileSync(path.join(rootDir, 'LICENSE'), 'utf8'));
  } catch {
    res.status(404).type('text/plain').send('No license file found.');
  }
});

// Shared pages run inside a sandboxed iframe with an opaque origin (no
// allow-same-origin), so page scripts cannot read Kora's stored chats or keys.
// The CSP header adds a second layer for deployments that keep headers.
app.get(['/report', '/report/'], (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const pageId = typeof req.query.page === 'string' ? req.query.page : '';
  if (!pageId) {
    res.type('html').send(renderPublicPage(renderReportPage()));
    return;
  }
  const record = getShare(pageId);
  if (!record) {
    res.status(404).type('html').send(renderPublicPage(renderReportPage({ notFound: true })));
    return;
  }
  res.type('html').send(renderPublicPage(renderReportPage({ pageId: record.id, title: record.title })));
});

app.post('/report', (req, res, next) => {
  if (allowRequest('report', req, res, false, true)) next();
}, express.urlencoded({ extended: false, limit: '64kb' }), (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const pageId = typeof body.page === 'string' ? body.page : '';
  const record = getShare(pageId);
  if (!record) {
    res.status(404).type('html').send(renderPublicPage(renderReportPage({ notFound: true })));
    return;
  }
  const reason = typeof body.reason === 'string' ? body.reason : '';
  const details = typeof body.details === 'string' ? body.details : '';
  try {
    createPageReport({ pageId: record.id, title: record.title, html: record.html, reason, details, appVersion: VERSION });
    res.type('html').send(renderPublicPage(renderReportPage({ done: true })));
  } catch (err) {
    if (err instanceof ReportError) {
      res.status(err.status).type('html').send(renderPublicPage(renderReportPage({ pageId: record.id, title: record.title, reason, details, error: err.message })));
      return;
    }
    console.error('[report] unexpected error:', err?.message || err);
    res.status(500).type('html').send(renderPublicPage(renderReportPage({ pageId: record.id, title: record.title, reason, details, error: 'Could not send the report right now. Try again.' })));
  }
});

app.get('/s/:id', (req, res) => {
  const record = getShare(req.params.id);
  if (!record) {
    res.status(404).type('text/plain').send('This shared page was not found, or it expired.');
    return;
  }
  res.setHeader('Content-Security-Policy', SHARE_CSP);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.type('html').send(renderShareHtml(record, { origin: publicOrigin(req) }));
});

/* ------------------------------------------------------------------ */
/* Frontend                                                            */
/* ------------------------------------------------------------------ */

if (isDev) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: rootDir,
    server: { middlewareMode: true, hmr: false },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else if (!existsSync(path.join(distDir, 'index.html'))) {
  app.use((req, res) => {
    res.status(503).type('text/plain').send('Kora is not built yet. Run "npm run build" first.');
  });
} else {
  app.use(express.static(distDir, {
    index: false,
    maxAge: '1h',
    setHeaders(res, filePath) {
      if (/(?:^|\/)(?:index\.html|sw\.js|manifest\.webmanifest)$/.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }));

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    if (req.path.startsWith('/api') || req.path.startsWith('/v1')) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    // dotfiles: allow keeps the built app working when a parent folder of the
    // checkout starts with a dot (for example a worktree under .freebuff).
    res.sendFile(path.join(distDir, 'index.html'), { dotfiles: 'allow' });
  });
}

const server = app.listen(PORT, HOST, () => {
  console.log(`\n  Kora is running at http://localhost:${PORT}${isDev ? ' (dev)' : ''}`);
  console.log(`  ${PROVIDERS.filter((p) => p.keyless).length} no-key sources · ${MODEL_COUNT} models · OpenAI API at /v1\n`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Set PORT to use another port.`);
  } else {
    console.error('Server error:', err.message);
  }
  process.exit(1);
});
