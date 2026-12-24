import { PROVIDERS, PROVIDER_MAP, DEFAULT_ORDER, KEYLESS_IDS } from './catalog.mjs';

/**
 * Kora's router.
 *
 * Every request is stateless: credentials arrive with the request, are used in
 * memory for this call only, and are never written to disk or logs.
 *
 * Provider health (cooldowns and latency) is the only server-side state.
 */

const health = new Map();

export class RouteError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'RouteError';
    this.code = options.code || 'route_failed';
    this.status = options.status || 502;
    this.attempts = options.attempts || [];
    this.retryAfter = options.retryAfter || 0;
    this.partialContent = options.partialContent || '';
    this.meta = options.meta || null;
  }
}

class UpstreamError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.status = options.status || 0;
    this.code = options.code || 'upstream';
    this.retryAfter = options.retryAfter || 0;
    this.cooldownMs = options.cooldownMs || 0;
    this.modelLevel = Boolean(options.modelLevel);
    this.authLevel = Boolean(options.authLevel);
  }
}

/* ------------------------------------------------------------------ */
/* Health                                                              */
/* ------------------------------------------------------------------ */

function cooldownLeft(providerId) {
  const until = health.get(providerId)?.cooldownUntil || 0;
  return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

function setCooldown(providerId, ms, reason) {
  if (!ms || ms <= 0) return;
  const current = health.get(providerId) || {};
  health.set(providerId, {
    ...current,
    cooldownUntil: Math.max(current.cooldownUntil || 0, Date.now() + ms),
    lastError: reason || '',
  });
}

function markOk(providerId, latencyMs) {
  health.set(providerId, {
    cooldownUntil: 0,
    lastOk: Date.now(),
    lastMs: latencyMs || 0,
    lastError: '',
  });
}

export function getProviderStatus() {
  return KEYLESS_IDS.map((id) => {
    const provider = PROVIDER_MAP.get(id);
    const entry = health.get(id) || {};
    return {
      id,
      name: provider.name,
      cooldownLeft: cooldownLeft(id),
      lastOk: entry.lastOk || null,
      lastMs: entry.lastMs || null,
      lastError: entry.lastError || '',
    };
  });
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function sanitizeErrorMessage(message) {
  return String(message || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

function extractText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text || part?.content || ''))
      .join('');
  }
  return '';
}

function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text || '').length / 4));
}

function contentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((part) => part && part.type === 'text')
    .map((part) => (typeof part.text === 'string' ? part.text : ''))
    .join('\n');
}

function contentHasImage(content) {
  return Array.isArray(content) && content.some((part) => part?.type === 'image_url' && part?.image_url?.url);
}

function normalizeUsage(raw, messages, content) {
  const prompt = Number(raw?.prompt_tokens) || estimateTokens(messages.map((m) => contentText(m.content)).join(' '));
  const completion = Number(raw?.completion_tokens) || estimateTokens(content);
  return {
    prompt_tokens: prompt,
    completion_tokens: completion,
    total_tokens: Number(raw?.total_tokens) || prompt + completion,
  };
}

function parseRetryAfter(res, fallbackSeconds) {
  const raw = res.headers.get('retry-after');
  if (!raw) return fallbackSeconds;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(Math.ceil(seconds), 3600);
  const date = Date.parse(raw);
  if (!Number.isNaN(date)) return Math.min(Math.max(1, Math.ceil((date - Date.now()) / 1000)), 3600);
  return fallbackSeconds;
}

function formatContext(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

function prettifyModelName(name) {
  let text = String(name || '').replace(/\s*\(free\)\s*/i, '').trim();
  const idx = text.indexOf(': ');
  if (idx > 0) text = text.slice(idx + 2);
  return text.slice(0, 80);
}

function prettifyModelId(id) {
  let text = String(id || '').split(':')[0];
  if (text.includes('/')) text = text.split('/').pop();
  text = text
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .replace(/\bGpt\b/g, 'GPT')
    .replace(/\bOss\b/g, 'OSS')
    .replace(/\bQwen(\d)/g, 'Qwen $1')
    .replace(/\bLfm/g, 'LFM')
    .replace(/\bGlm\b/g, 'GLM');
  return text.slice(0, 80);
}

/* ------------------------------------------------------------------ */
/* Input normalization                                                 */
/* ------------------------------------------------------------------ */

const MAX_IMAGES = 3;
const MAX_IMAGE_CHARS = 2_500_000;
const IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

function cleanText(value) {
  return String(value || '').replace(/\u0000/g, '').trim();
}

function contentTextLength(content) {
  return contentText(content).length;
}

function truncateContent(content, max) {
  if (typeof content === 'string') return content.slice(-max);
  const text = contentText(content).slice(-max);
  const images = content.filter((part) => part.type === 'image_url');
  return [{ type: 'text', text }, ...images];
}

/**
 * Accepts plain text messages plus OpenAI-style multimodal user messages.
 * Images must be small data URLs, only on user turns, and at most three per
 * request. Every upstream request is rebuilt from these clean messages.
 */
export function sanitizeMessages(input) {
  if (!Array.isArray(input)) return [];
  const cleaned = [];
  let imageCount = 0;

  for (const raw of input.slice(-80)) {
    if (!raw || typeof raw !== 'object') continue;
    if (!['system', 'user', 'assistant'].includes(raw.role)) continue;

    let text = '';
    const images = [];
    if (typeof raw.content === 'string') {
      text = cleanText(raw.content);
    } else if (Array.isArray(raw.content)) {
      let pendingNewline = false;
      for (const part of raw.content.slice(0, 16)) {
        if (!part) continue;
        if (typeof part === 'string') {
          text += (pendingNewline ? '\n' : '') + part;
          pendingNewline = true;
          continue;
        }
        if (part.type === 'text' && typeof part.text === 'string') {
          text += (pendingNewline ? '\n' : '') + part.text;
          pendingNewline = true;
          continue;
        }
        if (part.type === 'image_url' && raw.role === 'user') {
          const value = typeof part.image_url === 'string' ? part.image_url : part.image_url?.url;
          if (typeof value !== 'string') continue;
          const url = value.trim();
          if (imageCount >= MAX_IMAGES || url.length > MAX_IMAGE_CHARS || !IMAGE_DATA_URL.test(url)) continue;
          imageCount += 1;
          images.push({ type: 'image_url', image_url: { url } });
        }
      }
      text = cleanText(text);
    }

    if (images.length && !text) text = 'Look at the attached image.';
    if (!text && !images.length) continue;
    text = text.slice(0, 32000);
    const content = images.length
      ? [{ type: 'text', text }, ...images]
      : text;
    cleaned.push({ role: raw.role, content });
  }

  // Keep the system prompt and the newest turns within a safe character budget.
  // Image bytes are not counted here; at most three small images are kept.
  const MAX_CHARS = 48000;
  const system = cleaned.filter((m) => m.role === 'system');
  const rest = cleaned.filter((m) => m.role !== 'system');
  let budget = MAX_CHARS - system.reduce((total, m) => total + contentTextLength(m.content), 0);
  const kept = [];
  for (let i = rest.length - 1; i >= 0; i -= 1) {
    const message = rest[i];
    const length = contentTextLength(message.content);
    if (length > budget) {
      if (kept.length === 0 && budget > 500) {
        kept.unshift({ ...message, content: truncateContent(message.content, budget) });
      }
      break;
    }
    kept.unshift(message);
    budget -= length;
  }
  return [...system, ...kept];
}

export function normalizeOrder(input) {
  if (!Array.isArray(input)) return [...DEFAULT_ORDER];
  const valid = new Set([...PROVIDER_MAP.keys(), 'custom']);
  const seen = new Set();
  const out = [];
  for (const id of input) {
    if (typeof id === 'string' && valid.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function isPrivateHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  // Reject IPv6 literals (including private, link-local and IPv4-mapped forms).
  if (host.includes(':')) return true;
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
  }
  return false;
}

export function validateCustomBaseUrl(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    throw new RouteError('Enter a valid HTTPS base URL for your custom endpoint.', { status: 400, code: 'invalid_custom_url' });
  }
  const allowPrivate = process.env.KORA_ALLOW_PRIVATE_CUSTOM === '1';
  if (url.protocol !== 'https:' && !(allowPrivate && url.protocol === 'http:')) {
    throw new RouteError('Custom endpoints must use HTTPS.', { status: 400, code: 'invalid_custom_url' });
  }
  if (url.username || url.password) {
    throw new RouteError('Do not put usernames or passwords in the custom endpoint URL.', { status: 400, code: 'invalid_custom_url' });
  }
  if (!allowPrivate && isPrivateHost(url.hostname)) {
    throw new RouteError('Custom endpoints must use a public HTTPS address.', { status: 400, code: 'invalid_custom_url' });
  }
  return url.toString().replace(/\/+$/, '');
}

export function normalizeCustomCredential(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new RouteError('Add your custom endpoint details first.', { status: 400, code: 'invalid_custom' });
  }
  const baseUrl = validateCustomBaseUrl(raw.baseUrl);
  const model = typeof raw.model === 'string' ? raw.model.trim().slice(0, 200) : '';
  if (!model) throw new RouteError('Add a model ID for your custom endpoint.', { status: 400, code: 'invalid_custom' });
  const name = (typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Custom endpoint').slice(0, 60);
  const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, 500) : '';
  const vision = raw.vision === true;
  return { apiKey, baseUrl, model, name, vision };
}

export function normalizeCredentials(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const provider of PROVIDERS) {
    if (provider.keyless) continue;
    const cred = raw[provider.id];
    if (cred && typeof cred.apiKey === 'string' && cred.apiKey.trim()) {
      out[provider.id] = { apiKey: cred.apiKey.trim().slice(0, 500) };
    }
  }
  if (raw.custom) out.custom = normalizeCustomCredential(raw.custom);
  return out;
}

/* ------------------------------------------------------------------ */
/* Candidate groups                                                    */
/* ------------------------------------------------------------------ */

function customProvider(cred) {
  const first = cred.name.trim().charAt(0).toUpperCase() || 'C';
  return {
    id: 'custom',
    name: cred.name,
    shortName: cred.name.slice(0, 18),
    mark: first,
    accent: '#23211C',
    keyless: false,
    custom: true,
    baseUrl: cred.baseUrl,
    description: 'Your OpenAI-compatible endpoint.',
    models: [{ id: cred.model, name: cred.model, desc: 'Custom endpoint', context: null, vision: Boolean(cred.vision) }],
  };
}

function buildGroups({ providerOrder, credentials, pinned, requiresVision = false }) {
  if (pinned) {
    const providerId = String(pinned.providerId || '');
    const modelId = String(pinned.modelId || '');
    if (!modelId) throw new RouteError('Pick a model first.', { status: 400, code: 'invalid_model' });

    if (providerId === 'custom') {
      const cred = credentials.custom;
      if (!cred) throw new RouteError('Add your custom endpoint in Pool first.', { status: 400, code: 'missing_custom' });
      if (requiresVision && !cred.vision) {
        throw new RouteError('This custom endpoint is not marked to read images. Turn on "Accepts images" in Pool if it supports them.', { status: 400, code: 'vision_unsupported' });
      }
      const provider = customProvider(cred);
      return [{
        provider,
        apiKey: cred.apiKey,
        baseUrl: cred.baseUrl,
        models: [{ id: cred.model, name: cred.model, desc: 'Custom endpoint', context: null, vision: Boolean(cred.vision) }],
      }];
    }

    const provider = PROVIDER_MAP.get(providerId);
    if (!provider) throw new RouteError('That model source is not available.', { status: 400, code: 'invalid_model' });
    const apiKey = credentials[providerId]?.apiKey || '';
    if (!provider.keyless && !apiKey) {
      throw new RouteError(`Add your ${provider.name} key in Pool to use this model.`, { status: 400, code: 'missing_key' });
    }
    const known = provider.models.find((model) => model.id === modelId);
    const model = {
      id: modelId,
      name: (pinned.modelName && String(pinned.modelName).slice(0, 120)) || known?.name || modelId,
      desc: known?.desc || '',
      vision: Boolean(pinned.vision ?? known?.vision),
    };
    if (requiresVision && !model.vision) {
      throw new RouteError(`${provider.name} · ${model.name} cannot read images. Choose Auto or a model marked Images.`, { status: 400, code: 'vision_unsupported' });
    }
    return [{ provider, apiKey, baseUrl: provider.baseUrl, models: [model] }];
  }

  const groups = [];
  for (const id of providerOrder) {
    if (id === 'custom') {
      const cred = credentials.custom;
      if (!cred) continue;
      if (requiresVision && !cred.vision) continue;
      groups.push({
        provider: customProvider(cred),
        apiKey: cred.apiKey,
        baseUrl: cred.baseUrl,
        models: [{ id: cred.model, name: cred.model, desc: 'Custom endpoint', context: null, vision: Boolean(cred.vision) }],
      });
      continue;
    }
    const provider = PROVIDER_MAP.get(id);
    if (!provider) continue;
    const apiKey = credentials[id]?.apiKey || '';
    if (!provider.keyless && !apiKey) continue;
    const count = provider.keyless ? 1 : Math.max(1, provider.autoCount || 1);
    const pool = requiresVision ? provider.models.filter((model) => model.vision) : provider.models;
    const models = pool.slice(0, count);
    if (!models.length) continue;
    groups.push({ provider, apiKey, baseUrl: provider.baseUrl, models });
  }
  return groups;
}

/* ------------------------------------------------------------------ */
/* Upstream call                                                       */
/* ------------------------------------------------------------------ */

function classifyHttpError(status, message, retryAfterSeconds) {
  const text = message.toLowerCase();

  if (status === 401 || status === 403) {
    return new UpstreamError(message, { status, code: 'auth', authLevel: true });
  }

  if (status === 429 || status === 402) {
    const cooldownSeconds = status === 402
      ? Math.max(retryAfterSeconds || 45, 5)
      : Math.max(retryAfterSeconds || 60, 5);
    return new UpstreamError(message, {
      status,
      code: 'rate_limited',
      retryAfter: cooldownSeconds,
      cooldownMs: cooldownSeconds * 1000,
    });
  }

  if (status === 404) {
    return new UpstreamError(message, { status, code: 'model_missing', modelLevel: true });
  }

  if (status === 400 || status === 413 || status === 422) {
    return new UpstreamError(message, { status, code: 'bad_request', modelLevel: true });
  }

  if (status === 408 || status === 504) {
    return new UpstreamError(message, { status, code: 'timeout', cooldownMs: 15000 });
  }

  if (status >= 500) {
    return new UpstreamError(message, { status, code: 'upstream', cooldownMs: 15000 });
  }

  return new UpstreamError(message, { status, code: 'upstream', cooldownMs: 10000 });
}

async function readHttpError(res, provider) {
  let text = '';
  try {
    text = (await res.text()).slice(0, 4000);
  } catch {
    // Ignore unreadable bodies.
  }
  let message = '';
  if (text) {
    try {
      const json = JSON.parse(text);
      const err = json.error;
      if (typeof err === 'string') message = err;
      else if (err && typeof err === 'object') {
        message = err.message || err.detail || err.code || '';
        if (!message && Array.isArray(err.errors)) {
          message = err.errors.map((item) => item?.message || '').filter(Boolean).join('; ');
        }
      }
      if (!message) message = json.message || json.detail || '';
    } catch {
      if (!/<!doctype|<html/i.test(text)) message = text;
    }
  }
  message = sanitizeErrorMessage(message);
  if (!message || /<!doctype|<html/i.test(message)) {
    message = `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`;
  }
  return message;
}

function friendlyPinnedError(provider, err, modelId, cooldownSeconds) {
  switch (err.code) {
    case 'auth':
      return `${provider.name} rejected that API key. Update it in Pool and try again.`;
    case 'rate_limited': {
      const wait = Math.max(1, err.retryAfter || cooldownSeconds || 30);
      return `${provider.name} is rate-limited for about ${wait}s. Choose Auto or another model while it rests.`;
    }
    case 'cooling':
      return `${provider.name} is rate-limited for about ${Math.max(1, cooldownSeconds)}s. Choose Auto or another model while it rests.`;
    case 'model_missing':
      return `${provider.name} does not have "${modelId}" available right now. Pick another model.`;
    case 'bad_request':
      return `${provider.name} could not use that request: ${sanitizeErrorMessage(err.message)}`;
    case 'timeout':
      return `${provider.name} took too long to answer. Try again or switch to Auto.`;
    case 'empty':
      return `${provider.name} returned an empty answer. Try again or switch to Auto.`;
    case 'network':
      return `Could not reach ${provider.name}. Check your connection or try Auto.`;
    case 'upstream':
      return `${provider.name} had a temporary problem. Try again or switch to Auto.`;
    default:
      return `Could not get an answer from ${provider.name}. Try again or switch to Auto.`;
  }
}

function friendlyTestError(provider, err, cooldownSeconds) {
  switch (err.code) {
    case 'auth':
      return `That key was rejected by ${provider.name}. Check that you copied the full key.`;
    case 'rate_limited': {
      const wait = Math.max(1, err.retryAfter || cooldownSeconds || 30);
      return `${provider.name} rate-limited the test. Try again in about ${wait}s.`;
    }
    case 'model_missing':
      return `${provider.name} did not accept the default model for this key. Try refreshing the model list.`;
    case 'bad_request':
      return `${provider.name} refused the test request: ${sanitizeErrorMessage(err.message)}`;
    case 'timeout':
      return `${provider.name} took too long to answer the test. Try again.`;
    case 'network':
      return `Could not reach ${provider.name}. Check your connection and try again.`;
    case 'upstream':
      return `${provider.name} had a temporary problem. Try again in a moment.`;
    case 'empty':
      return `${provider.name} returned an empty test answer. The key may still be valid.`;
    default:
      return `The test failed: ${sanitizeErrorMessage(err.message) || 'unknown error'}`;
  }
}

async function callProvider({ provider, model, credentials, messages, clientSignal, onMeta, onDelta }) {
  const baseUrl = String(credentials.baseUrl || provider.baseUrl || '').replace(/\/+$/, '');
  const url = `${baseUrl}/chat/completions`;
  const headers = {
    'content-type': 'application/json',
    accept: 'text/event-stream',
    'user-agent': 'Kora/1.0',
  };
  if (provider.id === 'openrouter') headers['X-Title'] = 'Kora';
  if (credentials.apiKey) headers.authorization = `Bearer ${credentials.apiKey}`;

  const body = { model: model.id, messages, stream: true };
  const attempt = new AbortController();
  let idleTimer = null;
  const armIdle = (ms) => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => attempt.abort(new Error('idle-timeout')), ms);
  };
  const signal = clientSignal ? AbortSignal.any([clientSignal, attempt.signal]) : attempt.signal;

  const start = Date.now();
  armIdle(30000);

  let res;
  try {
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
  } catch {
    clearTimeout(idleTimer);
    if (clientSignal?.aborted) throw new UpstreamError('Cancelled', { code: 'aborted' });
    const timedOut = attempt.signal.aborted;
    throw new UpstreamError(timedOut ? 'The provider took too long to respond.' : 'Could not reach the provider.', {
      code: timedOut ? 'timeout' : 'network',
      cooldownMs: 15000,
    });
  }

  if (!res.ok) {
    clearTimeout(idleTimer);
    // OVH sometimes sends a multi-day Retry-After on its anonymous tier even
    // though its limit is per-minute. Keep that cooldown short so Auto can use
    // it again soon.
    const rawRetryAfter = parseRetryAfter(res, 0);
    const retryAfterSeconds = provider.id === 'ovh' ? Math.min(rawRetryAfter, 65) : rawRetryAfter;
    const message = await readHttpError(res, provider);
    throw classifyHttpError(res.status, message, retryAfterSeconds);
  }

  const ttfbMs = Date.now() - start;
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  onMeta?.({ latencyMs: ttfbMs, status: res.status, contentType });

  let content = '';
  let usage = null;
  let finishReason = 'stop';
  let resolvedModel = model.id;

  const handleJson = (data) => {
    if (data?.error) {
      const raw = typeof data.error === 'string' ? data.error : data.error.message || 'The provider returned an error.';
      throw new UpstreamError(sanitizeErrorMessage(raw), {
        status: 502,
        code: 'upstream',
        cooldownMs: content ? 0 : 10000,
      });
    }
    if (data?.model) resolvedModel = String(data.model);
    if (data?.usage) usage = data.usage;
    const choice = data?.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta || choice.message || {};
    const text = extractText(delta.content) || extractText(choice.text);
    if (text) {
      content += text;
      onDelta?.(text);
    }
  };

  try {
    if (!res.body) throw new UpstreamError('The provider returned an empty answer.', { code: 'empty' });
    if (contentType.includes('application/json')) {
      const data = await res.json();
      handleJson(data);
    } else {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let sawData = false;
      let rawFallback = '';
      armIdle(45000);

      const processLine = (line) => {
        if (!line.startsWith('data:')) return;
        sawData = true;
        rawFallback = '';
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        let data;
        try {
          data = JSON.parse(payload);
        } catch {
          return;
        }
        handleJson(data);
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        if (!sawData && rawFallback.length < 4000 && /^\s*[{[]/.test(chunk)) rawFallback += chunk;
        buffer += chunk;
        let newline;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).replace(/\r$/, '');
          buffer = buffer.slice(newline + 1);
          processLine(line);
        }
        armIdle(45000);
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        const line = buffer.trim().replace(/\r$/, '');
        if (line.startsWith('data:')) processLine(line);
      }
      if (!sawData && rawFallback.trim()) {
        try {
          handleJson(JSON.parse(rawFallback));
        } catch (err) {
          if (err instanceof UpstreamError) throw err;
        }
      }
    }
  } catch (err) {
    clearTimeout(idleTimer);
    if (err instanceof UpstreamError) throw err;
    if (clientSignal?.aborted) throw new UpstreamError('Cancelled', { code: 'aborted' });
    const timedOut = attempt.signal.aborted;
    throw new UpstreamError(content ? 'The provider stopped mid-answer.' : 'The provider connection dropped.', {
      code: timedOut ? 'timeout' : 'network',
      cooldownMs: content ? 0 : 10000,
    });
  }

  clearTimeout(idleTimer);
  if (!content.trim()) {
    throw new UpstreamError('The provider returned an empty answer.', { code: 'empty', cooldownMs: 5000 });
  }

  return {
    content,
    usage: normalizeUsage(usage, messages, content),
    finishReason,
    resolvedModel,
    ttfbMs,
    totalMs: Date.now() - start,
  };
}

/* ------------------------------------------------------------------ */
/* Public router                                                       */
/* ------------------------------------------------------------------ */

export async function routeChat({ messages, providerOrder, credentials = {}, pinned = null, signal, onEvent, ignoreCooldown = false }) {
  const clean = sanitizeMessages(messages);
  if (!clean.some((message) => message.role === 'user')) {
    throw new RouteError('Add a message first.', { status: 400, code: 'empty' });
  }

  const requiresVision = clean.some((message) => contentHasImage(message.content));
  const order = normalizeOrder(providerOrder);
  const groups = buildGroups({ providerOrder: order, credentials, pinned, requiresVision });
  if (!groups.length) {
    if (requiresVision) {
      throw new RouteError('No image-capable model is ready. Add a free Google AI Studio key in Pool, pick a vision model, or mark your custom endpoint as image-ready.', { status: 400, code: 'no_vision' });
    }
    throw new RouteError('No free sources are ready. Turn one on in Pool, or add an optional key.', { status: 400, code: 'no_sources' });
  }

  const auto = !pinned;
  const attempts = [];
  let attemptNo = 0;

  for (const group of groups) {
    const { provider } = group;
    if (!ignoreCooldown) {
      const left = cooldownLeft(provider.id);
      if (left > 0) {
        attempts.push({
          providerId: provider.id,
          providerName: provider.name,
          status: 'cooling',
          error: `Cooling down for ${left}s`,
          retryAfter: left,
        });
        if (!auto) {
          throw new RouteError(
            `${provider.name} is rate-limited for about ${left}s. Choose Auto or another model while it rests.`,
            { status: 429, code: 'cooling', retryAfter: left, attempts },
          );
        }
        continue;
      }
    }

    for (let i = 0; i < group.models.length; i += 1) {
      if (signal?.aborted) {
        throw new RouteError('Stopped.', { status: 499, code: 'aborted', attempts });
      }
      const model = group.models[i];
      attemptNo += 1;
      onEvent?.({
        type: 'routing',
        data: {
          attempt: attemptNo,
          providerId: provider.id,
          providerName: provider.name,
          modelId: model.id,
          modelName: model.name,
          auto,
        },
      });

      let emitted = '';
      let meta = null;

      try {
        const result = await callProvider({
          provider,
          model,
          credentials: group,
          messages: clean,
          clientSignal: signal,
          onMeta: (info) => {
            meta = {
              providerId: provider.id,
              providerName: provider.name,
              modelId: model.id,
              modelName: model.name,
              latencyMs: info.latencyMs,
              auto,
            };
            onEvent?.({ type: 'meta', data: meta });
          },
          onDelta: (text) => {
            emitted += text;
            onEvent?.({ type: 'delta', data: { text } });
          },
        });

        markOk(provider.id, result.ttfbMs);
        attempts.push({ providerId: provider.id, providerName: provider.name, modelId: model.id, status: 'ok' });
        return {
          ...(meta || {
            providerId: provider.id,
            providerName: provider.name,
            modelId: model.id,
            modelName: model.name,
            latencyMs: result.ttfbMs,
            auto,
          }),
          providerId: provider.id,
          providerName: provider.name,
          modelId: model.id,
          modelName: model.name,
          auto,
          content: result.content,
          usage: result.usage,
          finishReason: result.finishReason,
          resolvedModel: result.resolvedModel,
          latencyMs: result.ttfbMs,
          totalMs: result.totalMs,
          attempts,
        };
      } catch (err) {
        if (err?.code === 'aborted' || signal?.aborted) {
          throw new RouteError('Stopped.', {
            status: 499,
            code: 'aborted',
            attempts,
            partialContent: emitted,
            meta,
          });
        }

        const upstream = err instanceof UpstreamError
          ? err
          : new UpstreamError('Unexpected provider error', { code: 'upstream' });

        if (upstream.cooldownMs > 0) setCooldown(provider.id, upstream.cooldownMs, upstream.message);

        attempts.push({
          providerId: provider.id,
          providerName: provider.name,
          modelId: model.id,
          status: upstream.code,
          error: sanitizeErrorMessage(upstream.message).slice(0, 180),
          retryAfter: upstream.retryAfter || undefined,
        });

        // The user already saw part of this answer. Never restart silently.
        if (emitted.trim()) {
          throw new RouteError('The connection dropped before the answer finished.', {
            status: 502,
            code: 'partial',
            attempts,
            partialContent: emitted,
            meta,
          });
        }

        if (!auto) {
          const left = cooldownLeft(provider.id);
          const message = friendlyPinnedError(provider, upstream, model.id, left);
          const status = upstream.code === 'rate_limited'
            ? 429
            : upstream.code === 'auth'
              ? 401
              : upstream.code === 'model_missing'
                ? 404
                : upstream.code === 'bad_request'
                  ? 400
                  : 502;
          throw new RouteError(message, {
            status,
            code: upstream.code,
            retryAfter: upstream.retryAfter || left || 0,
            attempts,
            meta,
          });
        }

        const hasMoreModels = i < group.models.length - 1;
        const providerWide = upstream.authLevel
          || upstream.code === 'rate_limited'
          || upstream.code === 'upstream'
          || upstream.code === 'timeout'
          || upstream.code === 'network'
          || upstream.cooldownMs > 0;
        const willContinue = !providerWide && hasMoreModels;

        onEvent?.({
          type: 'fallback',
          data: {
            attempt: attemptNo,
            providerId: provider.id,
            providerName: provider.name,
            modelId: model.id,
            error: sanitizeErrorMessage(upstream.message),
            code: upstream.code,
            retryAfter: upstream.retryAfter || cooldownLeft(provider.id) || undefined,
            next: willContinue ? 'model' : 'provider',
          },
        });

        if (willContinue) continue;
        break; // Try the next provider group.
      }
    }
  }

  const cooling = groups
    .map((group) => cooldownLeft(group.provider.id))
    .filter((seconds) => seconds > 0);
  const retryAfter = cooling.length ? Math.min(...cooling) : 0;
  const allCooling = attempts.length > 0
    && attempts.every((attempt) => attempt.status === 'cooling' || attempt.status === 'rate_limited');

  if (allCooling) {
    const wait = Math.max(retryAfter, 5);
    throw new RouteError(
      `Every free source is resting right now. Try again in about ${wait}s, or add your own free key in Pool.`,
      { status: 429, code: 'all_cooling', retryAfter: wait, attempts },
    );
  }

  const authOnly = attempts.length > 0 && attempts.every((attempt) => attempt.status === 'auth');
  let message = 'All free sources are busy right now. Try again in a moment, or add a free key in Pool for more headroom.';
  if (authOnly) {
    message = 'Your saved keys were rejected. Check them in Pool, or keep a no-key source turned on.';
  } else if (retryAfter > 0) {
    message = `Free sources are busy. Try again in about ${retryAfter}s, or add a free key in Pool for more headroom.`;
  }
  throw new RouteError(message, { status: 502, code: 'all_failed', retryAfter, attempts });
}

/* ------------------------------------------------------------------ */
/* Key testing + model discovery                                       */
/* ------------------------------------------------------------------ */

function testProviderFromInput(input) {
  const providerId = String(input?.providerId || '');
  if (providerId === 'custom') {
    const cred = normalizeCustomCredential(input);
    const provider = customProvider(cred);
    return {
      provider,
      credential: { apiKey: cred.apiKey, baseUrl: cred.baseUrl },
      models: [{ id: cred.model, name: cred.model }],
    };
  }
  const provider = PROVIDER_MAP.get(providerId);
  if (!provider) throw new RouteError('Unknown provider.', { status: 400, code: 'invalid_provider' });
  const key = typeof input?.apiKey === 'string' ? input.apiKey.trim().slice(0, 500) : '';
  if (!provider.keyless && !key) throw new RouteError('Paste a key first.', { status: 400, code: 'missing_key' });
  const requestedModel = typeof input?.modelId === 'string' && input.modelId.trim() ? input.modelId.trim() : '';
  const models = requestedModel
    ? [{ id: requestedModel, name: requestedModel }]
    : provider.models.slice(0, Math.max(1, Math.min(3, provider.autoCount || 2))).map((model) => ({ id: model.id, name: model.name }));
  return {
    provider,
    credential: { apiKey: key, baseUrl: provider.baseUrl },
    models,
  };
}

export async function testCredential(input) {
  const { provider, credential, models } = testProviderFromInput(input);
  let lastError = null;

  for (const model of models) {
    try {
      const result = await callProvider({
        provider,
        model,
        credentials: credential,
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
        clientSignal: null,
      });
      markOk(provider.id, result.ttfbMs);
      return {
        providerId: provider.id,
        providerName: provider.name,
        modelId: model.id,
        modelName: model.name,
        latencyMs: result.ttfbMs,
        totalMs: result.totalMs,
        reply: result.content.trim().slice(0, 80),
      };
    } catch (err) {
      lastError = err;
      if (!(err instanceof UpstreamError)) break;
      if (err.code === 'model_missing' || err.code === 'bad_request') continue;
      break;
    }
  }

  if (lastError instanceof UpstreamError) {
    throw new RouteError(friendlyTestError(provider, lastError, cooldownLeft(provider.id)), {
      status: 400,
      code: lastError.code,
      retryAfter: lastError.retryAfter || 0,
    });
  }
  throw new RouteError('The test failed. Try again.', { status: 400, code: 'test_failed' });
}

export async function listProviderModels(input) {
  const providerId = String(input?.providerId || '');
  let provider;
  let baseUrl;
  let apiKey = typeof input?.apiKey === 'string' ? input.apiKey.trim().slice(0, 500) : '';

  if (providerId === 'custom') {
    const cred = normalizeCustomCredential(input);
    provider = customProvider(cred);
    baseUrl = cred.baseUrl;
    apiKey = cred.apiKey;
  } else {
    provider = PROVIDER_MAP.get(providerId);
    if (!provider) throw new RouteError('Unknown provider.', { status: 400, code: 'invalid_provider' });
    if (!provider.keyless && !apiKey) throw new RouteError('Save a key first.', { status: 400, code: 'missing_key' });
    baseUrl = provider.baseUrl;
  }

  // OpenRouter's /models list is public and ignores a bad bearer token, so a
  // refresh would look successful with an invalid key. Check the key first.
  if (providerId === 'openrouter' && apiKey) {
    try {
      const check = await fetch(`${String(baseUrl).replace(/\/+$/, '')}/key`, {
        headers: { accept: 'application/json', authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8000),
      });
      if (check.status === 401 || check.status === 403) {
        throw new RouteError(`That key was rejected by ${provider.name}.`, { status: 400, code: 'auth' });
      }
    } catch (err) {
      if (err instanceof RouteError) throw err;
      // A missing /key endpoint or a network glitch must not block model refresh.
    }
  }

  const url = `${String(baseUrl).replace(/\/+$/, '')}/models`;
  const headers = { accept: 'application/json' };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;

  let res;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  } catch {
    throw new RouteError(`Could not reach ${provider.name} to list models.`, { status: 502, code: 'network' });
  }

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const json = await res.json();
      message = json.error?.message || json.message || message;
    } catch {
      // Keep the status text.
    }
    if (res.status === 401 || res.status === 403) {
      throw new RouteError(`That key was rejected by ${provider.name}.`, { status: 400, code: 'auth' });
    }
    throw new RouteError(`Could not list models from ${provider.name}: ${sanitizeErrorMessage(message)}`, { status: 502, code: 'upstream' });
  }

  let json;
  try {
    json = await res.json();
  } catch {
    throw new RouteError(`${provider.name} returned an unexpected model list.`, { status: 502, code: 'upstream' });
  }

  const raw = Array.isArray(json) ? json : Array.isArray(json.data) ? json.data : Array.isArray(json.models) ? json.models : [];
  let models = raw
    .map((item) => {
      if (typeof item === 'string') return { id: item, name: null, context: null, pricing: null };
      let id = String(item.id || item.name || item.model || '').trim();
      if (id.startsWith('models/')) id = id.slice(7);
      const rawModality = item.architecture?.input_modalities
        || item.architecture?.modalities
        || item.architecture?.modality
        || '';
      const modalityText = Array.isArray(rawModality) ? rawModality.join(' ') : String(rawModality);
      const vision = /image/i.test(modalityText) || /(?:^|\/)(?:gemini|.*vl|.*vision|.*pixtral|.*llava)/i.test(id);
      return {
        id,
        name: item.display_name || item.displayName || (typeof item.name === 'string' ? item.name : null),
        context: item.context_length || item.context_window || item.top_provider?.context_length || item.max_input_tokens || null,
        pricing: item.pricing || null,
        architecture: item.architecture || null,
        vision,
      };
    })
    .filter((model) => model.id);

  const EXCLUDE = /(embed|embedding|moderation|rerank|whisper|tts|speech|transcribe|audio|dall-e|image-generation|imagen|veo|aqa|guard|safeguard|prompt-guard|playai|lyria|realtime|search-preview)/i;

  if (providerId === 'openrouter') {
    models = models.filter((model) => model.pricing
      && Number(model.pricing.prompt) === 0
      && Number(model.pricing.completion) === 0
      && !EXCLUDE.test(model.id));
  } else if (providerId === 'google') {
    models = models.filter((model) => /^(gemini|gemma)/i.test(model.id) && !EXCLUDE.test(model.id));
  } else {
    models = models.filter((model) => !EXCLUDE.test(model.id));
  }

  const seen = new Set();
  models = models
    .filter((model) => {
      if (seen.has(model.id)) return false;
      seen.add(model.id);
      return true;
    })
    .slice(0, 30)
    .map((model) => ({
      id: model.id,
      name: model.name && model.name !== model.id ? prettifyModelName(model.name) : prettifyModelId(model.id),
      desc: 'Available on your account',
      context: formatContext(model.context),
      vision: providerId === 'google' ? /^gemini/i.test(model.id) : Boolean(model.vision),
    }));

  if (!models.length) {
    throw new RouteError(`No compatible free chat models were found for ${provider.name}.`, { status: 400, code: 'no_models' });
  }

  return { providerId, models, fetchedAt: Date.now() };
}
