import type { ChatAttachment } from '../types';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      area.style.pointerEvents = 'none';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

export function formatLatency(ms?: number): string {
  if (ms == null || !Number.isFinite(ms)) return '';
  if (ms < 1000) return `${Math.max(1, Math.round(ms))}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatRelativeTime(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return 'Just now';
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < 2 * day) return 'Yesterday';
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function makeTitle(text: string): string {
  const clean = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return 'New chat';
  return clean.length > 44 ? `${clean.slice(0, 44).trimEnd()}…` : clean;
}

export function clip(text: string, max = 28): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

export function previewOf(text: string, max = 92): string {
  const clean = text
    .replace(/```[\s\S]*?```/g, ' code ')
    .replace(/[#*_`>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

export type WireContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export type WireMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string | WireContentPart[];
};

type ConversationMessage = {
  role: 'user' | 'assistant';
  content: string;
  error?: { message: string; partial?: boolean };
  attachments?: ChatAttachment[];
};

function wireContent(role: 'user' | 'assistant', text: string, images: string[]): WireMessage {
  if (images.length === 0) return { role, content: text };
  return {
    role,
    content: [
      { type: 'text', text },
      ...images.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
    ],
  };
}

/**
 * Builds the messages sent upstream. Keeps the system prompt and the newest
 * turns inside a ~14.8k character budget so every keyless source can accept it
 * (Pollinations caps prompts at 16k characters). The newest generated HTML
 * page may use a larger ~24k budget so follow-up edits keep their context.
 * Text files are added as plain text. Up to three images stay in context.
 */
export function buildWireMessages(instructions: string, history: ConversationMessage[]): WireMessage[] {
  const wire: WireMessage[] = [];
  const system = instructions.trim().slice(0, 3600);
  if (system) wire.push({ role: 'system', content: system });

  const budgetStart = Math.max(3000, 14800 - system.length);
  const pageLimit = 24000 - system.length;
  let budget = budgetStart;
  let spent = 0;
  let imageBudget = 3;
  const kept: WireMessage[] = [];

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const message = history[i];
    const attachments = message.attachments || [];
    if (!message.content.trim() && attachments.length === 0) continue;
    if (message.role === 'assistant' && message.error && !message.error.partial) continue;

    const allImages = message.role === 'user'
      ? attachments.filter((item) => item.kind === 'image' && item.dataUrl).map((item) => item.dataUrl as string)
      : [];
    const images = allImages.slice(0, imageBudget);
    let fullText = message.content;
    for (const item of attachments) {
      if (item.kind === 'text' && item.text) {
        fullText += `${fullText.trim() ? '\n\n' : ''}--- Attached file: ${item.name} ---\n${item.text}\n--- End of file ---`;
      }
    }
    if (!fullText.trim()) {
      if (images.length === 0) continue;
      fullText = 'Look at the attached image.';
    }

    if (fullText.length > budget) {
      // A long generated page still needs to reach the model for follow-up edits.
      // Strip indentation and blank lines from HTML replies before giving up on them.
      const isHtmlReply = message.role === 'assistant' && !attachments.length && /```html|<!doctype\s+html|<html[\s>]/i.test(fullText);
      const compact = isHtmlReply ? fullText.replace(/\n[ \t]+/g, '\n').replace(/\n{2,}/g, '\n') : fullText;
      if (isHtmlReply && compact.length <= budget) {
        kept.unshift({ role: message.role, content: compact });
        budget -= compact.length;
        spent += compact.length;
        continue;
      }
      if (isHtmlReply && spent + compact.length <= pageLimit) {
        kept.unshift({ role: message.role, content: compact });
        break;
      }
      if (kept.length === 0 && budget > 400) {
        kept.unshift(wireContent(message.role, fullText.slice(-budget), images));
        imageBudget -= images.length;
      }
      break;
    }

    kept.unshift(wireContent(message.role, fullText, images));
    imageBudget = Math.max(0, imageBudget - images.length);
    budget -= fullText.length;
    spent += fullText.length;
  }
  return [...wire, ...kept];
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Custom endpoints must be public HTTPS URLs. This mirrors the server check so
 * the Pool form can reject bad values before anything is saved.
 */
export function isPublicHttpsUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host.includes(':')) return false; // IPv6 literals are not supported here.
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false;
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
  }
  return true;
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const media = window.matchMedia?.('(display-mode: standalone)').matches;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(media || iosStandalone);
}
