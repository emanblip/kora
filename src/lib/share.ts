/** Client helpers for public Agent page links. */

import publicPages from '../../shared/public-pages.json';

export type ShareRecord = {
  id: string;
  url: string;
  token: string;
  title: string;
  createdAt: number;
  expiresAt: number;
  ttlDays?: number;
};

const STORAGE_KEY = 'kora.shares.v1';
const MAX_RECORDS = 30;

/** Version of the Terms for public pages that the server expects. */
export const SHARE_TERMS_VERSION = publicPages.termsVersion;
const TERMS_KEY = 'kora.terms.v1';

/** True when this device already accepted the current Terms for public pages. */
export function hasAcceptedShareTerms(): boolean {
  try {
    return localStorage.getItem(TERMS_KEY) === SHARE_TERMS_VERSION;
  } catch {
    return false;
  }
}

export function acceptShareTerms(): void {
  try {
    localStorage.setItem(TERMS_KEY, SHARE_TERMS_VERSION);
  } catch {
    // The gate still works for this visit if storage is blocked.
  }
}

function hashText(text: string): string {
  // FNV-1a: a short, stable key for finding a saved link on this device.
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function readRecords(): Record<string, ShareRecord> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ShareRecord>) : {};
  } catch {
    return {};
  }
}

function writeRecords(records: Record<string, ShareRecord>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // The link still works for this visit even if storage is full.
  }
}

function liveRecords(records: Record<string, ShareRecord>): Record<string, ShareRecord> {
  const now = Date.now();
  const out: Record<string, ShareRecord> = {};
  for (const [key, record] of Object.entries(records)) {
    if (record && typeof record.id === 'string' && typeof record.token === 'string' && record.expiresAt > now) {
      out[key] = record;
    }
  }
  return out;
}

export function getShareRecord(html: string): ShareRecord | null {
  const records = liveRecords(readRecords());
  const record = records[hashText(html)];
  if (!record) return null;
  const absolute = new URL(record.url, window.location.origin).href;
  return { ...record, url: absolute };
}

export function saveShareRecord(html: string, record: ShareRecord): void {
  const records = liveRecords(readRecords());
  records[hashText(html)] = record;
  const entries = Object.entries(records).sort((a, b) => b[1].createdAt - a[1].createdAt);
  writeRecords(Object.fromEntries(entries.slice(0, MAX_RECORDS)));
}

export function removeShareRecord(html: string): void {
  const records = liveRecords(readRecords());
  delete records[hashText(html)];
  writeRecords(records);
}

/** All live links saved on this device, newest first. */
export function listShareRecords(): ShareRecord[] {
  const records = liveRecords(readRecords());
  return Object.values(records)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((record) => ({ ...record, url: new URL(record.url, window.location.origin).href }));
}

/** Drops a saved link from this device by its server ID. */
export function forgetShareRecord(id: string): void {
  const records = readRecords();
  let changed = false;
  for (const key of Object.keys(records)) {
    if (records[key]?.id === id) {
      delete records[key];
      changed = true;
    }
  }
  if (changed) writeRecords(records);
}

export async function createSharePage(html: string, title: string): Promise<ShareRecord> {
  let response: Response;
  try {
    response = await fetch('/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ html, title, acceptTerms: true, termsVersion: SHARE_TERMS_VERSION }),
    });
  } catch {
    throw new Error('Could not reach the relay. Check your connection and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Could not make a share link right now.');
  }
  return {
    id: String(data.id || ''),
    url: new URL(String(data.url || ''), window.location.origin).href,
    token: String(data.token || ''),
    title: String(data.title || title || 'Shared Kora page'),
    createdAt: Number(data.createdAt) || Date.now(),
    expiresAt: Number(data.expiresAt) || Date.now() + 30 * 24 * 60 * 60 * 1000,
    ttlDays: Number(data.ttlDays) || undefined,
  };
}

export async function deleteSharePage(record: ShareRecord): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`/api/share/${encodeURIComponent(record.id)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ token: record.token }),
    });
  } catch {
    throw new Error('Could not reach the relay. Check your connection and try again.');
  }
  if (response.ok || response.status === 404) return;
  const data = await response.json().catch(() => ({}));
  throw new Error(typeof data?.error === 'string' ? data.error : 'Could not delete the link. Try again.');
}
