import { catalog, providerMap, providers } from '../catalog';
import type { Chat, ChatAttachment, ChatMessage, CustomEndpoint, Model, Selection, Settings } from '../types';

export const STORAGE_KEYS = {
  chats: 'kora.chats.v1',
  settings: 'kora.settings.v1',
  keys: 'kora.keys.v1',
  activeChat: 'kora.activeChat.v1',
  lastGood: 'kora.lastGood.v1',
  shares: 'kora.shares.v1',
};

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked (private mode). The app keeps working in memory.
  }
}

export function defaultSettings(): Settings {
  const enabled: Record<string, boolean> = {};
  for (const provider of providers) enabled[provider.id] = true;
  return {
    theme: 'system',
    instructions: '',
    agentMode: true,
    order: [...catalog.defaultOrder],
    enabled,
    selection: { mode: 'auto' },
    custom: null,
    customModels: {},
  };
}

/**
 * Cleans saved or imported settings. `base` supplies defaults and any fields
 * the caller wants to keep (for example the current custom endpoint and keys).
 */
export function normalizeSettings(savedInput: unknown, base: Settings): Settings {
  const saved = savedInput && typeof savedInput === 'object' ? (savedInput as Partial<Settings>) : null;
  if (!saved) return base;

  const order: string[] = [];
  if (Array.isArray(saved.order)) {
    for (const id of saved.order) {
      if (typeof id === 'string' && providerMap[id] && !order.includes(id)) order.push(id);
    }
  }
  for (const id of base.order) {
    if (!order.includes(id)) order.push(id);
  }

  const enabled: Record<string, boolean> = { ...base.enabled };
  if (saved.enabled && typeof saved.enabled === 'object') {
    for (const id of Object.keys(base.enabled)) {
      if (typeof saved.enabled[id] === 'boolean') enabled[id] = saved.enabled[id] as boolean;
    }
  }

  let selection: Selection = base.selection;
  const rawSelection = saved.selection as Partial<{ mode: string; providerId: string; modelId: string; modelName: string }> | undefined;
  if (rawSelection?.mode === 'pinned' && typeof rawSelection.providerId === 'string' && typeof rawSelection.modelId === 'string') {
    selection = {
      mode: 'pinned',
      providerId: rawSelection.providerId,
      modelId: rawSelection.modelId,
      modelName: typeof rawSelection.modelName === 'string' ? rawSelection.modelName : rawSelection.modelId,
    };
  }

  const theme = saved.theme === 'light' || saved.theme === 'dark' || saved.theme === 'system' ? saved.theme : base.theme;

  let custom: CustomEndpoint | null = base.custom;
  if (Object.prototype.hasOwnProperty.call(saved, 'custom') && saved.custom && typeof saved.custom === 'object') {
    const c = saved.custom;
    if (typeof c.baseUrl === 'string' && typeof c.model === 'string' && c.baseUrl.trim() && c.model.trim()) {
      custom = {
        name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : 'Custom endpoint',
        baseUrl: c.baseUrl.trim(),
        model: c.model.trim(),
        apiKey: typeof c.apiKey === 'string' ? c.apiKey : '',
        enabled: c.enabled !== false,
        vision: c.vision === true,
      };
    }
  }

  const customModels: Record<string, Model[]> = { ...base.customModels };
  if (saved.customModels && typeof saved.customModels === 'object') {
    for (const [id, list] of Object.entries(saved.customModels)) {
      if (!providerMap[id] || !Array.isArray(list)) continue;
      const clean = list
        .filter((item): item is Model => Boolean(item && typeof item.id === 'string' && typeof item.name === 'string'))
        .slice(0, 30)
        .map((item) => ({
          id: item.id,
          name: item.name,
          desc: typeof item.desc === 'string' ? item.desc : '',
          context: typeof item.context === 'string' || item.context === null ? item.context : null,
          vision: item.vision === true ? true : undefined,
        }));
      if (clean.length) customModels[id] = clean;
    }
  }

  return {
    theme,
    instructions: typeof saved.instructions === 'string' ? saved.instructions.slice(0, 1500) : base.instructions,
    agentMode: typeof saved.agentMode === 'boolean' ? saved.agentMode : base.agentMode,
    order,
    enabled,
    selection,
    custom,
    customModels,
  };
}

export function loadSettings(): Settings {
  return normalizeSettings(readJson<Partial<Settings>>(STORAGE_KEYS.settings), defaultSettings());
}

export function saveSettings(settings: Settings): void {
  writeJson(STORAGE_KEYS.settings, settings);
}

export function loadKeys(): Record<string, string> {
  const raw = readJson<Record<string, unknown>>(STORAGE_KEYS.keys);
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const provider of providers) {
    if (provider.keyless) continue;
    const value = raw[provider.id];
    if (typeof value === 'string' && value.trim()) out[provider.id] = value.trim();
  }
  return out;
}

export function saveKeys(keys: Record<string, string>): void {
  writeJson(STORAGE_KEYS.keys, keys);
}

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `att-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeAttachment(raw: unknown): ChatAttachment | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  if (item.kind !== 'image' && item.kind !== 'text') return null;
  const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 60) : 'attachment';
  const mime = typeof item.mime === 'string' ? item.mime.slice(0, 80) : 'application/octet-stream';
  const size = typeof item.size === 'number' && Number.isFinite(item.size) ? Math.max(0, item.size) : 0;
  if (item.kind === 'image') {
    const dataUrl = typeof item.dataUrl === 'string' ? item.dataUrl : '';
    if (!/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(dataUrl) || dataUrl.length > 2_500_000) return null;
    return { id: typeof item.id === 'string' ? item.id : newId(), kind: 'image', name, mime, size, dataUrl };
  }
  const text = typeof item.text === 'string' ? item.text.slice(0, 25_000) : '';
  if (!text.trim()) return null;
  return { id: typeof item.id === 'string' ? item.id : newId(), kind: 'text', name, mime, size, text };
}

export function sanitizeChats(raw: unknown): Chat[] {
  if (!Array.isArray(raw)) return [];
  const chats: Chat[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !Array.isArray(item.messages)) continue;
    const messages: ChatMessage[] = [];
    for (const message of item.messages) {
      if (!message || typeof message !== 'object' || typeof message.id !== 'string') continue;
      if (message.role !== 'user' && message.role !== 'assistant') continue;
      const attachments = Array.isArray(message.attachments)
        ? message.attachments.slice(0, 3).map((entry: unknown) => sanitizeAttachment(entry)).filter((entry: ChatAttachment | null): entry is ChatAttachment => entry !== null)
        : [];
      const content = typeof message.content === 'string' ? message.content : '';
      if (!content.trim() && attachments.length === 0 && !message.error) continue;
      messages.push({
        id: message.id,
        role: message.role,
        content,
        createdAt: typeof message.createdAt === 'number' ? message.createdAt : Date.now(),
        meta: message.meta,
        error: message.error,
        agent: message.agent === true ? true : undefined,
        attachments: attachments.length ? attachments : undefined,
      });
    }
    if (!messages.length) continue;
    chats.push({
      id: item.id,
      title: typeof item.title === 'string' && item.title.trim() ? item.title : 'New chat',
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : messages[0].createdAt,
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : messages[messages.length - 1].createdAt,
      messages,
    });
  }
  return chats.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function loadChats(): Chat[] {
  return sanitizeChats(readJson<Chat[]>(STORAGE_KEYS.chats));
}

export function saveChats(chats: Chat[]): void {
  // Only save chats that have real content.
  const cleaned = chats.filter((chat) => chat.messages.length > 0);
  writeJson(STORAGE_KEYS.chats, cleaned);
}

export function loadActiveChatId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.activeChat);
  } catch {
    return null;
  }
}

export function saveActiveChatId(id: string | null): void {
  try {
    if (id) localStorage.setItem(STORAGE_KEYS.activeChat, id);
    else localStorage.removeItem(STORAGE_KEYS.activeChat);
  } catch {
    // Ignore storage failures.
  }
}

export function loadLastGoodProvider(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.lastGood);
  } catch {
    return null;
  }
}

export function saveLastGoodProvider(providerId: string | null): void {
  try {
    if (providerId) localStorage.setItem(STORAGE_KEYS.lastGood, providerId);
    else localStorage.removeItem(STORAGE_KEYS.lastGood);
  } catch {
    // Ignore storage failures.
  }
}

/* ------------------------------------------------------------------ */
/* Backup                                                              */
/* ------------------------------------------------------------------ */

export type BackupSettings = Pick<Settings, 'theme' | 'instructions' | 'agentMode' | 'order' | 'enabled' | 'selection'>;

export type BackupData = {
  chats: Chat[];
  settings: Partial<Settings> | null;
};

export function buildBackup(chats: Chat[], settings: Settings): string {
  const safeSettings: BackupSettings = {
    theme: settings.theme,
    instructions: settings.instructions,
    agentMode: settings.agentMode,
    order: [...settings.order],
    enabled: { ...settings.enabled },
    selection: { ...settings.selection },
  };
  return JSON.stringify(
    {
      app: 'Kora',
      version: 2,
      exportedAt: new Date().toISOString(),
      chats,
      settings: safeSettings,
    },
    null,
    2,
  );
}

/**
 * Reads a Kora backup file. Keys and custom endpoints are never part of a
 * backup, and imports never overwrite the device's keys.
 */
export function parseBackup(raw: unknown): BackupData {
  if (!raw || typeof raw !== 'object') throw new Error('That file is not a Kora backup.');
  const data = raw as Record<string, unknown>;
  if (data.app !== 'Kora' || !Array.isArray(data.chats)) {
    throw new Error('That file is not a Kora backup.');
  }
  const chats = sanitizeChats(data.chats);
  const settings = data.settings && typeof data.settings === 'object'
    ? (data.settings as Partial<Settings>)
    : null;
  return { chats, settings };
}

export function mergeChats(current: Chat[], imported: Chat[]): Chat[] {
  const byId = new Map<string, Chat>();
  for (const chat of current) byId.set(chat.id, chat);
  for (const chat of imported) {
    const existing = byId.get(chat.id);
    if (!existing || chat.updatedAt > existing.updatedAt) byId.set(chat.id, chat);
  }
  return [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}
