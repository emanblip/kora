import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  findModel,
  keyedProviders,
  makeCustomSource,
  modelsForProvider,
  providerMap,
  providers,
} from './catalog';
import type {
  Chat,
  ChatAttachment,
  ChatMessage,
  CustomEndpoint,
  KeyStatus,
  MessageError,
  MessageMeta,
  ReadySource,
  Selection,
  ServerConfig,
  Settings,
  Tab,
} from './types';
import {
  defaultSettings,
  loadActiveChatId,
  loadChats,
  loadKeys,
  loadLastGoodProvider,
  loadSettings,
  mergeChats,
  normalizeSettings,
  parseBackup,
  saveActiveChatId,
  saveChats,
  saveKeys,
  saveLastGoodProvider,
  saveSettings,
} from './lib/storage';
import { buildWireMessages, formatLatency, isPublicHttpsUrl, isStandalone, makeTitle, uid } from './lib/utils';
import { buildSystemPrompt, hasHtmlArtifact, isAgentBuildRequest } from './lib/agent';
import {
  fetchProviderModels,
  getConfig,
  streamChat,
  testKey,
  type ChatHandlers,
  type ChatPayload,
} from './lib/api';
import { BottomNav, MobileTopBar, Sidebar } from './components/Nav';
import { ChatView } from './components/ChatView';
import { ModelPicker } from './components/ModelPicker';
import { HistoryDrawer } from './components/HistoryDrawer';
import { ModelsPage } from './components/ModelsPage';
import { PoolPage } from './components/PoolPage';
import { SettingsPage } from './components/SettingsPage';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type ActiveGeneration = {
  chatId: string;
  messageId: string;
  seq: number;
  accumulated: string;
};

function customUsable(custom: CustomEndpoint | null): custom is CustomEndpoint {
  if (!custom || !custom.enabled) return false;
  const base = custom.baseUrl.trim();
  const model = custom.model.trim();
  if (!base || !model) return false;
  try {
    const url = new URL(base);
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
  } catch {
    return false;
  }
}

function buildCredentials(settings: Settings, keys: Record<string, string>): ChatPayload['credentials'] {
  const credentials: ChatPayload['credentials'] = {};
  for (const provider of keyedProviders) {
    const key = keys[provider.id]?.trim();
    if (key) credentials[provider.id] = { apiKey: key };
  }
  if (customUsable(settings.custom)) {
    credentials.custom = {
      apiKey: settings.custom.apiKey.trim(),
      baseUrl: settings.custom.baseUrl.trim().replace(/\/+$/, ''),
      model: settings.custom.model.trim(),
      name: settings.custom.name.trim() || 'Custom endpoint',
      vision: settings.custom.vision === true,
    };
  }
  return credentials;
}

export default function App() {
  const [chats, setChats] = useState<Chat[]>(() => loadChats());
  const [activeChatId, setActiveChatId] = useState<string | null>(() => loadActiveChatId());
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [keys, setKeys] = useState<Record<string, string>>(() => loadKeys());

  const [tab, setTab] = useState<Tab>('chat');
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [poolFocus, setPoolFocus] = useState<string | null>(null);
  const [keyStatus, setKeyStatus] = useState<Record<string, KeyStatus>>({});
  const [generating, setGenerating] = useState<{ chatId: string; messageId: string } | null>(null);
  const [routingText, setRoutingText] = useState<string | null>(null);
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandalone());
  const [systemDark, setSystemDark] = useState<boolean>(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  const [lastGoodProvider, setLastGoodProvider] = useState<string | null>(() => loadLastGoodProvider());

  const abortRef = useRef<AbortController | null>(null);
  const activeGenRef = useRef<ActiveGeneration | null>(null);
  const generationSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string) => {
    setToast({ id: Date.now(), message });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  // Android/PWA share target: /share?title=...&text=...&url=...
  useEffect(() => {
    if (window.location.pathname !== '/share') return;
    const params = new URLSearchParams(window.location.search);
    const pieces = [params.get('title'), params.get('text'), params.get('url')]
      .map((value) => value?.trim() || '')
      .filter(Boolean);
    const unique = pieces.filter((value, index) => pieces.indexOf(value) === index);
    const shared = unique.join('\n').trim().slice(0, 8000);
    if (shared) {
      setActiveChatId(null);
      setDraft(shared);
      setTab('chat');
      notify('Shared text added to your message');
    }
    window.history.replaceState({}, '', '/');
  }, [notify]);

  /* ---------------------------- persistence ---------------------------- */

  useEffect(() => {
    const timer = window.setTimeout(() => saveChats(chats), 180);
    return () => window.clearTimeout(timer);
  }, [chats]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveKeys(keys);
  }, [keys]);

  useEffect(() => {
    saveActiveChatId(activeChatId);
  }, [activeChatId]);

  useEffect(() => {
    if (activeChatId && !chats.some((chat) => chat.id === activeChatId) && !activeGenRef.current) {
      setActiveChatId(null);
    }
  }, [activeChatId, chats]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  /* ------------------------------- theme ------------------------------- */

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const effectiveTheme: 'light' | 'dark' = settings.theme === 'system'
    ? (systemDark ? 'dark' : 'light')
    : settings.theme;

  useEffect(() => {
    document.documentElement.dataset.theme = effectiveTheme;
    document.documentElement.style.colorScheme = effectiveTheme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', effectiveTheme === 'dark' ? '#12110E' : '#F3EFE6');
  }, [effectiveTheme]);

  /* ------------------------------ config + PWA ------------------------- */

  useEffect(() => {
    let alive = true;
    getConfig()
      .then((value) => {
        if (alive) setConfig(value);
      })
      .catch(() => {
        // The UI simply hides server details when config is unavailable.
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = useCallback(async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
        notify('Kora was installed on this device');
      }
      setInstallPrompt(null);
    } catch {
      setInstallPrompt(null);
    }
  }, [installPrompt, notify]);

  /* ------------------------------ derived ------------------------------ */

  const activeChat = useMemo(
    () => chats.find((chat) => chat.id === activeChatId) || null,
    [chats, activeChatId],
  );

  const readyOrder = useMemo(() => {
    const order = settings.order.filter((id) => {
      const provider = providerMap[id];
      if (!provider) return false;
      const usable = provider.keyless || Boolean(keys[id]?.trim());
      return usable && settings.enabled[id] !== false;
    });
    if (customUsable(settings.custom)) order.push('custom');
    // Try the source that just answered first. This saves time on repeat calls.
    if (lastGoodProvider && order.length > 1) {
      const index = order.indexOf(lastGoodProvider);
      if (index > 0) {
        order.splice(index, 1);
        order.unshift(lastGoodProvider);
      }
    }
    return order;
  }, [settings.order, settings.enabled, settings.custom, keys, lastGoodProvider]);

  const selectionVision = useMemo(() => {
    if (settings.selection.mode !== 'pinned') return false;
    const selection = settings.selection;
    if (selection.providerId === 'custom') return Boolean(settings.custom?.vision);
    return Boolean(findModel(selection.providerId, selection.modelId, settings.customModels).model?.vision);
  }, [settings.selection, settings.custom, settings.customModels]);

  const visionReady = useMemo(() => {
    if (settings.selection.mode === 'pinned') return selectionVision;
    return readyOrder.some((id) => {
      if (id === 'custom') return Boolean(settings.custom?.vision);
      const provider = providerMap[id];
      if (!provider) return false;
      return provider.models.some((model) => model.vision)
        || (settings.customModels[id] || []).some((model) => model.vision);
    });
  }, [readyOrder, settings.selection.mode, settings.custom, settings.customModels, selectionVision]);

  const readySources: ReadySource[] = useMemo(() => readyOrder.map((id) => {
    if (id === 'custom') {
      const custom = settings.custom!;
      return { ...makeCustomSource(custom.name), model: custom.model };
    }
    const provider = providerMap[id];
    const first = modelsForProvider(provider, settings.customModels)[0];
    return {
      id: provider.id,
      name: provider.name,
      shortName: provider.shortName,
      mark: provider.mark,
      accent: provider.accent,
      model: first?.name || 'Free model',
    };
  }), [readyOrder, settings.custom, settings.customModels]);

  /* ----------------------------- streaming ----------------------------- */

  const beginStream = useCallback(async (
    chatId: string,
    assistantId: string,
    conversation: ChatMessage[],
    selectionOverride?: Selection,
  ) => {
    const selection = selectionOverride ?? settings.selection;
    const controller = new AbortController();
    const seq = generationSeqRef.current + 1;
    generationSeqRef.current = seq;
    activeGenRef.current = { chatId, messageId: assistantId, seq, accumulated: '' };
    abortRef.current = controller;
    setGenerating({ chatId, messageId: assistantId });
    setRoutingText('Finding a free source…');

    const updateAssistant = (updater: (message: ChatMessage) => ChatMessage) => {
      if (seq !== generationSeqRef.current) return;
      setChats((previous) => previous.map((chat) => {
        if (chat.id !== chatId) return chat;
        return {
          ...chat,
          updatedAt: Date.now(),
          messages: chat.messages.map((message) => (message.id === assistantId ? updater(message) : message)),
        };
      }));
    };

    const wireMessages = buildWireMessages(
      buildSystemPrompt(settings.instructions, settings.agentMode),
      conversation.map((message) => ({
        role: message.role,
        content: message.content,
        error: message.error ? { message: message.error.message, partial: message.error.partial } : undefined,
        attachments: message.attachments,
      })),
    );

    const payload: ChatPayload = {
      messages: wireMessages,
      mode: selection.mode,
      providerId: selection.mode === 'pinned' ? selection.providerId : undefined,
      modelId: selection.mode === 'pinned' ? selection.modelId : undefined,
      modelName: selection.mode === 'pinned' ? selection.modelName : undefined,
      vision: selection.mode === 'pinned' ? selectionVision : undefined,
      credentials: buildCredentials(settings, keys),
      providerOrder: readyOrder,
    };

    let busyProvider = '';
    const handlers: ChatHandlers = {
      onRouting: (info) => {
        if (seq !== generationSeqRef.current) return;
        if (info.attempt > 1) {
          setRoutingText(busyProvider
            ? `${busyProvider} was busy. Trying ${info.providerName}…`
            : `Trying ${info.providerName}…`);
        } else {
          setRoutingText(`Connecting to ${info.providerName}…`);
        }
        busyProvider = '';
      },
      onMeta: (meta) => {
        if (seq !== generationSeqRef.current) return;
        busyProvider = '';
        setRoutingText(null);
        updateAssistant((message) => ({
          ...message,
          meta: { ...meta, auto: selection.mode === 'auto' },
        }));
      },
      onFallback: (info) => {
        if (seq !== generationSeqRef.current) return;
        busyProvider = info.providerName;
        setRoutingText(info.next === 'model'
          ? `${info.providerName} had a problem. Trying another model on ${info.providerName}…`
          : `${info.providerName} was busy. Finding another source…`);
      },
      onDelta: (text) => {
        if (seq !== generationSeqRef.current) return;
        if (activeGenRef.current?.seq === seq) activeGenRef.current.accumulated += text;
        setRoutingText(null);
        updateAssistant((message) => ({ ...message, content: message.content + text }));
      },
      onDone: (info) => {
        if (seq !== generationSeqRef.current) return;
        setRoutingText(null);
        if (info.auto && info.providerId) {
          setLastGoodProvider(info.providerId);
          saveLastGoodProvider(info.providerId);
        }
        updateAssistant((message) => ({
          ...message,
          meta: {
            providerId: info.providerId,
            providerName: info.providerName,
            modelId: info.modelId,
            modelName: info.modelName,
            latencyMs: info.latencyMs,
            totalMs: info.totalMs,
            auto: info.auto,
            attempts: info.attempts,
          },
        }));
      },
      onError: (error: MessageError) => {
        if (seq !== generationSeqRef.current) return;
        setRoutingText(null);
        updateAssistant((message) => {
          const extra = error.meta;
          const mergedMeta: MessageMeta | undefined = extra
            && extra.providerId && extra.providerName && extra.modelId && extra.modelName
            ? { ...(message.meta || {}), ...extra, providerId: extra.providerId, providerName: extra.providerName, modelId: extra.modelId, modelName: extra.modelName }
            : message.meta;
          const partial = Boolean(message.content.trim()) && Boolean(error.partial || error.code === 'partial');
          return {
            ...message,
            meta: mergedMeta,
            error: {
              message: error.message,
              code: error.code,
              hint: error.hint,
              attempts: error.attempts,
              retryAfter: error.retryAfter,
              partial,
            },
          };
        });
      },
    };

    try {
      await streamChat(payload, handlers, controller.signal);
    } finally {
      if (generationSeqRef.current === seq) {
        activeGenRef.current = null;
        abortRef.current = null;
        setGenerating(null);
        setRoutingText(null);
      }
    }
  }, [settings, keys, readyOrder, selectionVision]);

  const stopGeneration = useCallback(() => {
    const gen = activeGenRef.current;
    if (!gen) {
      abortRef.current?.abort();
      return;
    }
    generationSeqRef.current += 1;
    try {
      abortRef.current?.abort();
    } catch {
      // Ignore abort errors.
    }
    abortRef.current = null;
    activeGenRef.current = null;
    setChats((previous) => previous.map((chat) => {
      if (chat.id !== gen.chatId) return chat;
      return {
        ...chat,
        updatedAt: Date.now(),
        messages: chat.messages.map((message) => {
          if (message.id !== gen.messageId) return message;
          if (message.content.trim()) {
            return {
              ...message,
              error: { message: 'You stopped this answer. It may be incomplete.', code: 'stopped', partial: true },
            };
          }
          return {
            ...message,
            error: { message: 'You stopped before a model answered. Try again when you are ready.', code: 'stopped' },
          };
        }),
      };
    }));
    setGenerating(null);
    setRoutingText(null);
  }, []);

  const sendMessage = useCallback((override?: string, attachments?: ChatAttachment[]) => {
    if (activeGenRef.current) return;
    const text = (override ?? draft).trim();
    const files = (attachments || []).slice(0, 3);
    if (!text && files.length === 0) return;
    setDraft('');
    const now = Date.now();
    const userMessage: ChatMessage = {
      id: uid(),
      role: 'user',
      content: text,
      createdAt: now,
      attachments: files.length ? files : undefined,
    };

    const existing = activeChatId ? chats.find((chat) => chat.id === activeChatId) : undefined;
    const chatId = existing?.id ?? uid();
    const baseMessages = existing?.messages ?? [];
    const hasExistingPage = baseMessages.some((message) => message.role === 'assistant' && hasHtmlArtifact(message.content));
    const hasImage = files.some((item) => item.kind === 'image');
    const agent = settings.agentMode && isAgentBuildRequest(text, hasExistingPage, hasImage);
    const assistantMessage: ChatMessage = { id: uid(), role: 'assistant', content: '', createdAt: now + 1, agent: agent || undefined };
    const conversation = [...baseMessages, userMessage];
    const title = makeTitle(text || files[0]?.name || 'New chat');

    setChats((previous) => {
      if (existing) {
        return previous
          .map((chat) => (chat.id === chatId
            ? {
              ...chat,
              title: chat.messages.length === 0 ? title : chat.title,
              updatedAt: now,
              messages: [...chat.messages, userMessage, assistantMessage],
            }
            : chat))
          .sort((a, b) => b.updatedAt - a.updatedAt);
      }
      const fresh: Chat = {
        id: chatId,
        title,
        createdAt: now,
        updatedAt: now,
        messages: [userMessage, assistantMessage],
      };
      return [fresh, ...previous];
    });

    if (!existing) setActiveChatId(chatId);
    setTab('chat');
    void beginStream(chatId, assistantMessage.id, conversation);
  }, [activeChatId, chats, draft, beginStream, settings.agentMode]);

  const regenerate = useCallback((selectionOverride?: Selection) => {
    if (activeGenRef.current) return;
    const chat = activeChatId ? chats.find((entry) => entry.id === activeChatId) : null;
    if (!chat || chat.messages.length === 0) return;
    const last = chat.messages[chat.messages.length - 1];
    if (last.role !== 'assistant') return;
    const before = chat.messages.slice(0, -1);
    if (!before.some((message) => message.role === 'user')) return;
    const lastUser = [...before].reverse().find((message) => message.role === 'user');
    const hasExistingPage = before.some((message) => message.role === 'assistant' && hasHtmlArtifact(message.content));
    const hasImage = Boolean(lastUser?.attachments?.some((item) => item.kind === 'image'));
    const agent = Boolean(settings.agentMode && lastUser && isAgentBuildRequest(lastUser.content, hasExistingPage, hasImage));
    const assistantMessage: ChatMessage = { id: uid(), role: 'assistant', content: '', createdAt: Date.now(), agent: agent || undefined };
    setChats((previous) => previous
      .map((entry) => (entry.id === chat.id
        ? { ...entry, updatedAt: Date.now(), messages: [...before, assistantMessage] }
        : entry))
      .sort((a, b) => b.updatedAt - a.updatedAt));
    void beginStream(chat.id, assistantMessage.id, before, selectionOverride);
  }, [activeChatId, chats, beginStream, settings.agentMode]);

  const useAutoRetry = useCallback(() => {
    setSettings((previous) => ({ ...previous, selection: { mode: 'auto' } }));
    regenerate({ mode: 'auto' });
  }, [regenerate]);

  /* ---------------------------- navigation ----------------------------- */

  const navigate = useCallback((next: Tab) => {
    if (next !== 'chat' && activeGenRef.current) stopGeneration();
    setTab(next);
    setHistoryOpen(false);
    setModelPickerOpen(false);
    if (next === 'pool') setPoolFocus(null);
  }, [stopGeneration]);

  const goPool = useCallback((providerId?: string) => {
    if (activeGenRef.current) stopGeneration();
    setPoolFocus(providerId || null);
    setTab('pool');
    setHistoryOpen(false);
    setModelPickerOpen(false);
  }, [stopGeneration]);

  const newChat = useCallback(() => {
    if (activeGenRef.current) stopGeneration();
    setActiveChatId(null);
    setDraft('');
    setHistoryOpen(false);
    setModelPickerOpen(false);
    setTab('chat');
  }, [stopGeneration]);

  const selectChat = useCallback((id: string) => {
    if (id !== activeChatId && activeGenRef.current) stopGeneration();
    setActiveChatId(id);
    setTab('chat');
    setHistoryOpen(false);
  }, [activeChatId, stopGeneration]);

  const deleteChat = useCallback((id: string) => {
    if (activeGenRef.current?.chatId === id) stopGeneration();
    setChats((previous) => previous.filter((chat) => chat.id !== id));
    if (activeChatId === id) setActiveChatId(null);
    notify('Chat deleted');
  }, [activeChatId, stopGeneration, notify]);

  const selectModel = useCallback((selection: Selection) => {
    setSettings((previous) => ({ ...previous, selection }));
    setModelPickerOpen(false);
  }, []);

  const toggleAgentMode = useCallback(() => {
    setSettings((previous) => ({ ...previous, agentMode: !previous.agentMode }));
  }, []);

  const tryModel = useCallback((providerId: string, modelId: string, modelName: string) => {
    const provider = providerMap[providerId];
    if (providerId !== 'custom' && provider && !provider.keyless && !keys[providerId]?.trim()) {
      goPool(providerId);
      return;
    }
    setSettings((previous) => ({
      ...previous,
      selection: { mode: 'pinned', providerId, modelId, modelName },
    }));
    setTab('chat');
    setHistoryOpen(false);
    setModelPickerOpen(false);
  }, [keys, goPool]);

  /* ------------------------------ keys/pool ---------------------------- */

  const saveAndTestKey = useCallback(async (providerId: string, rawKey: string) => {
    const key = rawKey.trim();
    if (!key) {
      notify('Paste a key first.');
      return;
    }
    setKeys((previous) => ({ ...previous, [providerId]: key }));
    setSettings((previous) => ({
      ...previous,
      enabled: { ...previous.enabled, [providerId]: true },
    }));
    setKeyStatus((previous) => ({
      ...previous,
      [providerId]: { status: 'testing', message: 'Saving and testing your key…', at: Date.now() },
    }));

    const result = await testKey({ providerId, apiKey: key });
    if (result.ok) {
      const providerName = result.providerName || providerMap[providerId]?.name || 'the provider';
      setKeyStatus((previous) => ({
        ...previous,
        [providerId]: {
          status: 'ok',
          message: `Connected to ${providerName} · ${formatLatency(result.latencyMs) || 'fast'}. Saved on this device.`,
          latencyMs: result.latencyMs,
          at: Date.now(),
        },
      }));
      notify('Key saved on this device');
    } else {
      setKeyStatus((previous) => ({
        ...previous,
        [providerId]: {
          status: 'error',
          message: result.error || 'The key test failed. The key is saved, but check it before you rely on it.',
          at: Date.now(),
        },
      }));
    }
  }, [notify]);

  const refreshModels = useCallback(async (providerId: string) => {
    const provider = providerMap[providerId];
    const key = keys[providerId]?.trim();
    if (!provider) return;
    if (!key) {
      notify('Save a key first.');
      return;
    }
    setKeyStatus((previous) => ({
      ...previous,
      [providerId]: { status: 'testing', message: 'Refreshing live models from your account…', at: Date.now() },
    }));
    const result = await fetchProviderModels({ providerId, apiKey: key });
    if (result.ok && result.models && result.models.length > 0) {
      const models = result.models;
      setSettings((previous) => ({
        ...previous,
        customModels: { ...previous.customModels, [providerId]: models },
      }));
      setKeyStatus((previous) => ({
        ...previous,
        [providerId]: {
          status: 'ok',
          message: `Loaded ${models.length} live models. The Models page and picker now show them.`,
          at: Date.now(),
        },
      }));
      notify(`Loaded ${models.length} live models`);
    } else {
      setKeyStatus((previous) => ({
        ...previous,
        [providerId]: {
          status: 'error',
          message: result.error || 'Could not refresh models right now.',
          at: Date.now(),
        },
      }));
    }
  }, [keys, notify]);

  const removeKey = useCallback((providerId: string) => {
    setKeys((previous) => {
      const next = { ...previous };
      delete next[providerId];
      return next;
    });
    setSettings((previous) => {
      const nextModels = { ...previous.customModels };
      delete nextModels[providerId];
      const wasSelected = previous.selection.mode === 'pinned' && previous.selection.providerId === providerId;
      return {
        ...previous,
        enabled: { ...previous.enabled, [providerId]: false },
        customModels: nextModels,
        selection: wasSelected ? { mode: 'auto' } : previous.selection,
      };
    });
    setKeyStatus((previous) => {
      const next = { ...previous };
      delete next[providerId];
      return next;
    });
    notify('Key removed from this device');
  }, [notify]);

  const toggleProvider = useCallback((id: string) => {
    setSettings((previous) => {
      const nextEnabled = !(previous.enabled[id] !== false);
      const wasSelected = previous.selection.mode === 'pinned' && previous.selection.providerId === id;
      return {
        ...previous,
        enabled: { ...previous.enabled, [id]: nextEnabled },
        selection: !nextEnabled && wasSelected ? { mode: 'auto' } : previous.selection,
      };
    });
  }, []);

  const moveProvider = useCallback((id: string, direction: -1 | 1) => {
    setSettings((previous) => {
      const order = [...previous.order];
      const index = order.indexOf(id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= order.length) return previous;
      [order[index], order[target]] = [order[target], order[index]];
      return { ...previous, order };
    });
  }, []);

  const saveCustom = useCallback(async (custom: CustomEndpoint) => {
    const next: CustomEndpoint = {
      name: custom.name.trim() || 'Custom endpoint',
      baseUrl: custom.baseUrl.trim().replace(/\/+$/, ''),
      model: custom.model.trim(),
      apiKey: custom.apiKey.trim(),
      enabled: true,
      vision: custom.vision === true,
    };

    if (!next.baseUrl || !next.model) {
      setKeyStatus((previous) => ({
        ...previous,
        custom: { status: 'error', message: 'Add a base URL and a model ID first.', at: Date.now() },
      }));
      return;
    }

    if (!isPublicHttpsUrl(next.baseUrl)) {
      setKeyStatus((previous) => ({
        ...previous,
        custom: {
          status: 'error',
          message: 'Use a public HTTPS base URL, such as https://api.example.com/v1.',
          at: Date.now(),
        },
      }));
      return;
    }

    const hadPrevious = Boolean(settings.custom);
    setKeyStatus((previous) => ({
      ...previous,
      custom: { status: 'testing', message: 'Testing your endpoint before saving…', at: Date.now() },
    }));

    const result = await testKey({
      providerId: 'custom',
      apiKey: next.apiKey,
      baseUrl: next.baseUrl,
      model: next.model,
      name: next.name,
      modelId: next.model,
      vision: next.vision,
    });

    if (result.ok) {
      setSettings((previous) => ({ ...previous, custom: next }));
      setKeyStatus((previous) => ({
        ...previous,
        custom: {
          status: 'ok',
          message: `Connected to ${next.name} · ${formatLatency(result.latencyMs) || 'fast'}. Saved on this device.`,
          latencyMs: result.latencyMs,
          at: Date.now(),
        },
      }));
      notify('Custom endpoint saved');
    } else {
      setKeyStatus((previous) => ({
        ...previous,
        custom: {
          status: 'error',
          message: `${result.error || 'The endpoint test failed.'} ${hadPrevious ? 'Your previous endpoint was kept.' : 'Nothing was saved.'}`,
          at: Date.now(),
        },
      }));
    }
  }, [notify, settings.custom]);

  const removeCustom = useCallback(() => {
    setSettings((previous) => ({
      ...previous,
      custom: null,
      selection: previous.selection.mode === 'pinned' && previous.selection.providerId === 'custom'
        ? { mode: 'auto' }
        : previous.selection,
    }));
    setKeyStatus((previous) => {
      const next = { ...previous };
      delete next.custom;
      return next;
    });
    setPoolFocus(null);
    notify('Custom endpoint removed');
  }, [notify]);

  const toggleCustom = useCallback((enabled: boolean) => {
    setSettings((previous) => {
      if (!previous.custom) return previous;
      const wasSelected = previous.selection.mode === 'pinned' && previous.selection.providerId === 'custom';
      return {
        ...previous,
        custom: { ...previous.custom, enabled },
        selection: !enabled && wasSelected ? { mode: 'auto' } : previous.selection,
      };
    });
  }, []);

  const clearAllChats = useCallback(() => {
    if (activeGenRef.current) stopGeneration();
    setChats([]);
    setActiveChatId(null);
    setDraft('');
    notify('All chats cleared');
  }, [stopGeneration, notify]);

  const resetKeysAndSettings = useCallback(() => {
    if (activeGenRef.current) stopGeneration();
    setKeys({});
    setSettings(defaultSettings());
    setKeyStatus({});
    setPoolFocus(null);
    setLastGoodProvider(null);
    saveLastGoodProvider(null);
    notify('Keys and settings reset');
  }, [stopGeneration, notify]);

  const importBackup = useCallback((raw: unknown): { ok: true; chats: number } | { ok: false; error: string } => {
    try {
      const parsed = parseBackup(raw);
      if (parsed.settings) {
        setSettings((previous) => normalizeSettings(
          { ...parsed.settings, custom: previous.custom, customModels: previous.customModels },
          defaultSettings(),
        ));
      }
      if (parsed.chats.length > 0) {
        setChats((previous) => mergeChats(previous, parsed.chats));
      }
      return { ok: true, chats: parsed.chats.length };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'That file is not a Kora backup.' };
    }
  }, []);

  /* -------------------------------- render ----------------------------- */

  return (
    <div className="app">
      <Sidebar tab={tab} onNavigate={navigate} readySources={readySources} />

      <div className="workspace">
        {tab !== 'chat' ? (
          <MobileTopBar readyCount={readySources.length} onHome={() => navigate('chat')} />
        ) : null}

        <main className={`main main--${tab}`}>
          {tab === 'chat' ? (
            <ChatView
              chat={activeChat}
              selection={settings.selection}
              agentMode={settings.agentMode}
              onToggleAgent={toggleAgentMode}
              streamingMessageId={generating && generating.chatId === activeChatId ? generating.messageId : null}
              busy={Boolean(generating)}
              routingText={routingText}
              draft={draft}
              onDraftChange={setDraft}
              onSend={sendMessage}
              onStop={stopGeneration}
              onRegenerate={() => regenerate()}
              onUseAutoRetry={useAutoRetry}
              onOpenHistory={() => setHistoryOpen(true)}
              onOpenPicker={() => setModelPickerOpen(true)}
              onNewChat={newChat}
              onGoPool={() => goPool()}
              onToast={notify}
              readySources={readySources}
              visionReady={visionReady}
              customName={settings.custom?.name || null}
            />
          ) : tab === 'models' ? (
            <ModelsPage
              providers={providers}
              keys={keys}
              customModels={settings.customModels}
              onTryModel={tryModel}
              onGoPool={goPool}
            />
          ) : tab === 'pool' ? (
            <PoolPage
              settings={settings}
              keys={keys}
              keyStatus={keyStatus}
              focusProviderId={poolFocus}
              onFocusHandled={() => setPoolFocus(null)}
              onToggle={toggleProvider}
              onMove={moveProvider}
              onSaveKey={saveAndTestKey}
              onRefreshModels={refreshModels}
              onRemoveKey={removeKey}
              onSaveCustom={saveCustom}
              onRemoveCustom={removeCustom}
              onToggleCustom={toggleCustom}
            />
          ) : (
            <SettingsPage
              settings={settings}
              onSettingsChange={setSettings}
              chats={chats}
              config={config}
              theme={effectiveTheme}
              canInstall={Boolean(installPrompt)}
              installed={installed}
              onInstall={handleInstall}
              onClearChats={clearAllChats}
              onResetSettings={resetKeysAndSettings}
              onImportBackup={importBackup}
              onNotify={notify}
            />
          )}
        </main>

        <BottomNav tab={tab} onNavigate={navigate} />
      </div>

      <ModelPicker
        open={modelPickerOpen}
        onClose={() => setModelPickerOpen(false)}
        selection={settings.selection}
        onSelect={selectModel}
        keys={keys}
        custom={settings.custom}
        customModels={settings.customModels}
        readyOrder={readyOrder}
        onGoPool={goPool}
      />

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        chats={chats}
        activeId={activeChatId}
        onSelect={selectChat}
        onDelete={deleteChat}
        onNew={newChat}
      />

      {toast ? (
        <div className="toast" role="status" key={toast.id}>
          <CheckCircle2 size={16} />
          <span>{toast.message}</span>
        </div>
      ) : null}
    </div>
  );
}
