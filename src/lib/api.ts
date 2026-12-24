import type { Attempt, MessageError, MessageMeta, Model, ProviderHealth, ServerConfig } from '../types';

export type RoutingInfo = {
  attempt: number;
  providerId: string;
  providerName: string;
  modelId: string;
  modelName: string;
  auto: boolean;
};

export type FallbackInfo = {
  attempt: number;
  providerId: string;
  providerName: string;
  modelId: string;
  error: string;
  code: string;
  retryAfter?: number;
  next: 'model' | 'provider';
};

export type DoneInfo = MessageMeta & {
  totalMs?: number;
  attempts?: Attempt[];
};

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export type ChatPayload = {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string | ChatContentPart[] }>;
  mode: 'auto' | 'pinned';
  providerId?: string;
  modelId?: string;
  modelName?: string;
  /** For a pinned model: true when it can read images. */
  vision?: boolean;
  credentials: Record<string, { apiKey?: string; baseUrl?: string; model?: string; name?: string; vision?: boolean }>;
  providerOrder: string[];
};

export type ChatHandlers = {
  onRouting?: (info: RoutingInfo) => void;
  onMeta?: (meta: MessageMeta) => void;
  onDelta?: (text: string) => void;
  onFallback?: (info: FallbackInfo) => void;
  onDone?: (info: DoneInfo) => void;
  onError?: (error: MessageError) => void;
};

export type StreamResult = 'done' | 'error' | 'aborted';

export async function streamChat(
  payload: ChatPayload,
  handlers: ChatHandlers,
  signal: AbortSignal,
): Promise<StreamResult> {
  let response: Response;
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch {
    if (signal.aborted) return 'aborted';
    handlers.onError?.({
      message: 'Could not reach the Kora relay. Check your connection and try again.',
      code: 'network',
    });
    return 'error';
  }

  if (!response.ok) {
    let message = `The request failed (${response.status}). Try again.`;
    try {
      const data = await response.json();
      if (typeof data?.error === 'string') message = data.error;
    } catch {
      // Keep the generic message.
    }
    handlers.onError?.({ message, code: 'http_error' });
    return 'error';
  }

  if (!response.body) {
    handlers.onError?.({ message: 'The relay returned an empty response. Try again.', code: 'empty' });
    return 'error';
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;
  let failed = false;

  const dispatch = (block: string) => {
    let event = 'message';
    const dataLines: string[] = [];
    for (const rawLine of block.split('\n')) {
      const line = rawLine.replace(/\r$/, '');
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return;
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }

    if (event === 'routing') {
      handlers.onRouting?.(data as unknown as RoutingInfo);
    } else if (event === 'meta') {
      handlers.onMeta?.(data as unknown as MessageMeta);
    } else if (event === 'delta') {
      if (typeof data.text === 'string' && data.text) handlers.onDelta?.(data.text);
    } else if (event === 'fallback') {
      handlers.onFallback?.(data as unknown as FallbackInfo);
    } else if (event === 'done') {
      finished = true;
      handlers.onDone?.(data as unknown as DoneInfo);
    } else if (event === 'error') {
      finished = true;
      failed = true;
      handlers.onError?.(data as unknown as MessageError);
    }
  };

  try {
    while (!finished) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');
      let index: number;
      while (!finished && (index = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (block.trim()) dispatch(block);
      }
    }
    buffer += decoder.decode();
    if (!finished && buffer.trim()) dispatch(buffer.replace(/\r\n/g, '\n'));
  } catch {
    if (signal.aborted) return 'aborted';
    handlers.onError?.({
      message: 'The connection dropped before the answer finished.',
      code: 'network',
      partial: true,
    });
    return 'error';
  }

  if (signal.aborted) return 'aborted';
  if (failed) return 'error';
  if (!finished) {
    handlers.onError?.({
      message: 'The connection closed before the answer finished.',
      code: 'network',
      partial: true,
    });
    return 'error';
  }
  return 'done';
}

export type KeyTestResponse = {
  ok: boolean;
  error?: string;
  code?: string;
  latencyMs?: number;
  totalMs?: number;
  providerName?: string;
  modelName?: string;
  reply?: string;
  retryAfter?: number;
};

type TestInput = {
  providerId: string;
  apiKey?: string;
  modelId?: string;
  baseUrl?: string;
  model?: string;
  name?: string;
  vision?: boolean;
};

export async function testKey(input: TestInput): Promise<KeyTestResponse> {
  try {
    const response = await fetch('/api/test-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, error: data?.error || `The test failed (${response.status}).` };
    }
    return data as KeyTestResponse;
  } catch {
    return { ok: false, error: 'Could not reach the Kora relay. Check your connection and try again.' };
  }
}

export type ProviderModelsResponse = {
  ok: boolean;
  error?: string;
  code?: string;
  models?: Model[];
  fetchedAt?: number;
};

export async function fetchProviderModels(input: {
  providerId: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  name?: string;
}): Promise<ProviderModelsResponse> {
  try {
    const response = await fetch('/api/provider-models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, error: data?.error || `Could not load models (${response.status}).` };
    }
    return data as ProviderModelsResponse;
  } catch {
    return { ok: false, error: 'Could not reach the Kora relay. Check your connection and try again.' };
  }
}

export async function getConfig(): Promise<ServerConfig> {
  const response = await fetch('/api/config', { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Config request failed (${response.status})`);
  return (await response.json()) as ServerConfig;
}

export async function getStatus(): Promise<ProviderHealth[]> {
  const response = await fetch('/api/status', { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Status request failed (${response.status})`);
  const data = await response.json();
  return Array.isArray(data?.providers) ? (data.providers as ProviderHealth[]) : [];
}
