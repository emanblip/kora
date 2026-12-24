export type Role = 'system' | 'user' | 'assistant';

export type Model = {
  id: string;
  name: string;
  desc: string;
  context?: string | null;
  /** True when this model can read attached images. */
  vision?: boolean;
};

export type Provider = {
  id: string;
  name: string;
  shortName: string;
  mark: string;
  accent: string;
  keyless: boolean;
  description: string;
  limit: string;
  limitShort: string;
  infoUrl?: string;
  signupUrl?: string;
  keyHint?: string;
  keyHelp?: string;
  privacy: string;
  baseUrl: string;
  autoCount?: number;
  refreshable?: boolean;
  models: Model[];
};

export type Catalog = {
  defaultOrder: string[];
  providers: Provider[];
};

export type Tab = 'chat' | 'models' | 'pool' | 'settings';
export type Theme = 'system' | 'light' | 'dark';

export type ChatRole = 'user' | 'assistant';

export type Attempt = {
  providerId: string;
  providerName: string;
  modelId?: string;
  status: string;
  error?: string;
  retryAfter?: number;
};

export type MessageMeta = {
  providerId: string;
  providerName: string;
  modelId: string;
  modelName: string;
  latencyMs?: number;
  totalMs?: number;
  auto?: boolean;
  attempts?: Attempt[];
};

export type MessageError = {
  message: string;
  code?: string;
  hint?: string;
  attempts?: Attempt[];
  partial?: boolean;
  retryAfter?: number;
  meta?: Partial<MessageMeta> | null;
};

export type ChatAttachment = {
  id: string;
  kind: 'image' | 'text';
  name: string;
  mime: string;
  /** Size in bytes of the file the user picked. */
  size: number;
  /** Compressed image data URL, for kind === 'image'. */
  dataUrl?: string;
  /** Text content (capped), for kind === 'text'. */
  text?: string;
};

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
  meta?: MessageMeta;
  error?: MessageError;
  /** True when this reply was generated with Agent mode for a build request. */
  agent?: boolean;
  attachments?: ChatAttachment[];
};

export type Chat = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
};

export type Selection =
  | { mode: 'auto' }
  | { mode: 'pinned'; providerId: string; modelId: string; modelName: string };

export type CustomEndpoint = {
  name: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  enabled: boolean;
  /** True when the endpoint accepts image input. */
  vision: boolean;
};

export type Settings = {
  theme: Theme;
  instructions: string;
  agentMode: boolean;
  order: string[];
  enabled: Record<string, boolean>;
  selection: Selection;
  custom: CustomEndpoint | null;
  customModels: Record<string, Model[]>;
};

export type KeyStatus = {
  status: 'testing' | 'ok' | 'error';
  message: string;
  latencyMs?: number;
  at: number;
};

export type SourceLike = {
  id: string;
  name: string;
  shortName: string;
  mark: string;
  accent: string;
};

export type ReadySource = SourceLike & {
  model?: string;
};

export type ServerConfig = {
  version: string;
  apiLocked: boolean;
  apiBase: string;
  modelCount: number;
  keylessCount: number;
  serverKeys: string[];
  apiModels: string[];
  shareTtlDays?: number;
};

export type ProviderHealth = {
  id: string;
  name: string;
  cooldownLeft: number;
  lastOk: number | null;
  lastMs: number | null;
  lastError?: string;
};
