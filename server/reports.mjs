import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  readdirSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';

/**
 * Reports from users.
 *
 * Two kinds are stored as small JSON files under <KORA_DATA_DIR>/reports:
 * - answer: an AI reply that a user flagged with the in-app Report control.
 * - page: a public shared page that a visitor flagged with Report this page.
 *
 * A report is the only server-side record of an answer or a prompt. It exists
 * only when a person chooses to send it. No IP address or account is stored.
 * The operator reads these files to review reports and remove bad pages.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const PUBLIC_PAGES = JSON.parse(readFileSync(new URL('../shared/public-pages.json', import.meta.url), 'utf8'));

const PAGE_ID_PATTERN = /^[A-Za-z0-9_-]{10,24}$/;

export const REPORT_REASONS = PUBLIC_PAGES.reasons;
export const REPORT_DETAILS_MAX = PUBLIC_PAGES.limits.details;
const REASON_IDS = new Set(REPORT_REASONS.map((reason) => reason.id));

const ANSWER_MAX = PUBLIC_PAGES.limits.answer;
const PROMPT_MAX = PUBLIC_PAGES.limits.prompt;
const PAGE_HTML_MAX = 210_000;

function readIntEnv(name, fallback, min, max) {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(raw)));
}

const REPORT_MAX = readIntEnv('KORA_REPORT_MAX', 2000, 10, 100_000);

function reportsDir() {
  const base = process.env.KORA_DATA_DIR
    ? path.resolve(process.env.KORA_DATA_DIR)
    : path.join(rootDir, 'data');
  return path.join(base, 'reports');
}

function ensureDir() {
  mkdirSync(reportsDir(), { recursive: true });
}

export class ReportError extends Error {
  constructor(message, status = 400, code = 'report_error') {
    super(message);
    this.name = 'ReportError';
    this.status = status;
    this.code = code;
  }
}

function countReports() {
  try {
    return readdirSync(reportsDir()).filter((name) => name.endsWith('.json')).length;
  } catch {
    return 0;
  }
}

/** Keeps line breaks. Removes control characters and caps the length. */
function cleanBlock(value, max) {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]+/g, ' ')
    .trim()
    .slice(0, max);
}

/** One line only: names, IDs and short labels. */
function cleanLine(value, max) {
  return cleanBlock(value, max).replace(/\s+/g, ' ');
}

function checkReason(value) {
  const reason = typeof value === 'string' ? value : '';
  if (!REASON_IDS.has(reason)) {
    throw new ReportError('Pick a reason for the report.', 400, 'bad_reason');
  }
  return reason;
}

function saveReport(report) {
  ensureDir();
  if (countReports() >= REPORT_MAX) {
    throw new ReportError('Reports are full right now. Try again later.', 503, 'reports_full');
  }
  const id = randomBytes(9).toString('base64url');
  const record = { id, ...report };
  const file = path.join(reportsDir(), `${id}.json`);
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temp, JSON.stringify(record), { encoding: 'utf8', mode: 0o600 });
  renameSync(temp, file);
  return { id, createdAt: record.createdAt };
}

/** A report about an AI answer, sent from the chat screen. */
export function createAnswerReport(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const reason = checkReason(raw.reason);
  const answer = cleanBlock(raw.answer, ANSWER_MAX);
  if (!answer) {
    throw new ReportError('There is no answer to report.', 400, 'empty_answer');
  }
  return saveReport({
    type: 'answer',
    reason,
    details: cleanBlock(raw.details, REPORT_DETAILS_MAX),
    answer,
    prompt: cleanBlock(raw.prompt, PROMPT_MAX),
    providerId: cleanLine(raw.providerId, 40),
    providerName: cleanLine(raw.providerName, 80),
    modelId: cleanLine(raw.modelId, 120),
    modelName: cleanLine(raw.modelName, 120),
    appVersion: cleanLine(raw.appVersion, 20) || 'unknown',
    createdAt: Date.now(),
  });
}

/**
 * A report about a public shared page. The caller passes the page snapshot
 * from shares.mjs so the report still makes sense after the link is deleted.
 */
export function createPageReport(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const reason = checkReason(raw.reason);
  const pageId = typeof raw.pageId === 'string' ? raw.pageId : '';
  if (!PAGE_ID_PATTERN.test(pageId)) {
    throw new ReportError('That shared page was not found, or it expired.', 404, 'not_found');
  }
  const html = cleanBlock(raw.html, PAGE_HTML_MAX);
  if (!html) {
    throw new ReportError('The page could not be read.', 400, 'empty_page');
  }
  return saveReport({
    type: 'page',
    reason,
    details: cleanBlock(raw.details, REPORT_DETAILS_MAX),
    pageId,
    title: cleanLine(raw.title, 120) || 'Shared Kora page',
    pageHtml: html,
    appVersion: cleanLine(raw.appVersion, 20) || 'unknown',
    createdAt: Date.now(),
  });
}
