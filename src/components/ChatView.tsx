import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Briefcase,
  Bug,
  CalendarDays,
  ChevronDown,
  Coffee,
  Copy,
  FileText,
  Flag,
  History,
  KeyRound,
  Lightbulb,
  ListChecks,
  Lock,
  Mic,
  Paperclip,
  PenLine,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  WandSparkles,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { keylessProviders, makeCustomSource, providerMap } from '../catalog';
import type {
  Attempt,
  Chat,
  ChatAttachment,
  ChatMessage,
  MessageError,
  ReadySource,
  Selection,
  SourceLike,
} from '../types';
import {
  clip,
  copyText,
  cx,
  formatBytes,
  formatLatency,
} from '../lib/utils';
import { MAX_ATTACHMENTS, fileToAttachment } from '../lib/attachments';
import { analyzeAgentReply, stripIncompleteHtml } from '../lib/agent';
import { AgentBuilding, PreviewCard } from './AgentPreview';
import { Markdown } from './Markdown';
import { ProviderMark } from './ProviderMark';
import { ShareChatDialog } from './ShareChatDialog';
import { ReportAnswerDialog } from './ReportAnswerDialog';

type PromptCard = {
  icon: LucideIcon;
  tone: 'yellow' | 'blue' | 'coral' | 'green';
  title: string;
  sub: string;
  prompt: string;
};

const EXPLAIN_CARD: PromptCard = {
  icon: Lightbulb,
  tone: 'yellow',
  title: 'Explain a big idea',
  sub: 'Black holes, simply',
  prompt: "Explain how black holes work like I'm five. Keep it under 120 words.",
};

const PORTFOLIO_CARD: PromptCard = {
  icon: Briefcase,
  tone: 'blue',
  title: 'Portfolio',
  sub: 'One-page personal site',
  prompt: 'Make me a polished one-page personal portfolio for a product designer named Maya Chen. Include a short intro, three projects, and a contact section.',
};

const CAFE_CARD: PromptCard = {
  icon: Coffee,
  tone: 'coral',
  title: 'Cafe landing page',
  sub: 'Menu, hours, contact',
  prompt: 'Make me a beautiful one-page website for a cozy coffee shop called Morning Owl. Include a menu, opening hours, and a contact button.',
};

const QUIZ_CARD: PromptCard = {
  icon: ListChecks,
  tone: 'yellow',
  title: 'Quiz app',
  sub: 'Five questions, live score',
  prompt: 'Make me a playful 5-question general knowledge quiz web app with instant feedback, a score screen, and a restart button.',
};

const BUDGET_CARD: PromptCard = {
  icon: Wallet,
  tone: 'green',
  title: 'Budget tracker',
  sub: 'Add costs, see totals',
  prompt: 'Make me a simple monthly budget tracker web app. Let me add expenses by category, see the total update, and keep the data while the page is open.',
};

const SURPRISE_PROMPT = 'Surprise me with a small, useful website. Pick a fun idea and build it.';

const WRITE_CARD: PromptCard = {
  icon: PenLine,
  tone: 'coral',
  title: 'Sharpen my writing',
  sub: 'Rewrite a clunky sentence',
  prompt: 'Rewrite this sentence to be sharper and more direct: "We are writing to inform you that we have decided to postpone the launch until further notice."',
};

const PLAN_CARD: PromptCard = {
  icon: CalendarDays,
  tone: 'blue',
  title: 'Plan my week',
  sub: 'A simple Sunday reset',
  prompt: 'Give me a simple, realistic weekly planning system that takes 15 minutes on Sunday. Use a short checklist.',
};

const DEBUG_CARD: PromptCard = {
  icon: Bug,
  tone: 'green',
  title: 'Debug an error',
  sub: 'A practical checklist',
  prompt: "List the most likely reasons a web app's API request returns a 500 error, and give me a 5-step debugging checklist.",
};

const AGENT_PROMPT_CARDS: PromptCard[] = [PORTFOLIO_CARD, CAFE_CARD, QUIZ_CARD, BUDGET_CARD];
const PLAIN_PROMPT_CARDS: PromptCard[] = [EXPLAIN_CARD, WRITE_CARD, PLAN_CARD, DEBUG_CARD];

const EMPTY_MESSAGES: ChatMessage[] = [];

type ReportTarget = {
  messageId: string;
  answer: string;
  prompt: string;
  meta?: ChatMessage['meta'];
};

type ChatViewProps = {
  chat: Chat | null;
  selection: Selection;
  agentMode: boolean;
  onToggleAgent: () => void;
  streamingMessageId: string | null;
  busy: boolean;
  routingText: string | null;
  draft: string;
  onDraftChange: (value: string) => void;
  onSend: (override?: string, attachments?: ChatAttachment[]) => void;
  onStop: () => void;
  onRegenerate: () => void;
  onUseAutoRetry: () => void;
  onOpenHistory: () => void;
  onOpenPicker: () => void;
  onNewChat: () => void;
  onGoPool: () => void;
  onToast: (message: string) => void;
  readySources: ReadySource[];
  visionReady: boolean;
  customName?: string | null;
};

function sourceForSelection(selection: Selection, customName?: string | null): SourceLike {
  if (selection.mode === 'pinned') {
    return providerMap[selection.providerId] || makeCustomSource(customName || 'Custom endpoint');
  }
  return { id: 'auto', name: 'Auto', shortName: 'Auto', mark: 'A', accent: '#FF5C2B' };
}

function attemptLabel(attempt: Attempt): string {
  switch (attempt.status) {
    case 'cooling':
      return `cooling down${attempt.retryAfter ? ` (${attempt.retryAfter}s)` : ''}`;
    case 'rate_limited':
      return `rate-limited${attempt.retryAfter ? ` (${attempt.retryAfter}s)` : ''}`;
    case 'auth':
      return 'key rejected';
    case 'model_missing':
      return 'model unavailable';
    case 'timeout':
      return 'timed out';
    case 'network':
      return 'did not respond';
    case 'upstream':
      return 'temporary provider error';
    case 'empty':
      return 'empty answer';
    case 'bad_request':
      return attempt.error || 'request refused';
    default:
      return attempt.error || attempt.status;
  }
}

function errorTitle(error: MessageError): string {
  switch (error.code) {
    case 'missing_key':
    case 'missing_custom':
    case 'no_sources':
      return 'Add a source first';
    case 'cooling':
    case 'all_cooling':
    case 'rate_limited':
      return 'Free sources are resting';
    case 'no_vision':
      return 'No model can read images yet';
    case 'vision_unsupported':
      return 'Pick an image model';
    case 'partial':
      return 'The answer stopped early';
    case 'stopped':
      return 'Stopped';
    default:
      return 'No answer this time';
  }
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function Hero({
  readySources,
  disabled,
  agentMode,
  onSend,
}: {
  readySources: ReadySource[];
  disabled: boolean;
  agentMode: boolean;
  onSend: (prompt: string) => void;
}) {
  const cards = agentMode ? AGENT_PROMPT_CARDS : PLAIN_PROMPT_CARDS;
  const keylessReady = readySources.filter((source) => providerMap[source.id]?.keyless).length;
  const liveLabel = readySources.length === 0
    ? 'No sources ready yet'
    : keylessReady === readySources.length
      ? `${readySources.length} free sources live · no key needed`
      : `${readySources.length} ${readySources.length === 1 ? 'source' : 'sources'} live · failover on`;

  const artSources: ReadySource[] = readySources.length > 0
    ? readySources.slice(0, 4)
    : keylessProviders.slice(0, 4).map((provider) => ({
      id: provider.id,
      name: provider.name,
      shortName: provider.shortName,
      mark: provider.mark,
      accent: provider.accent,
      model: provider.models[0]?.name,
    }));

  return (
    <section className="hero" aria-label="Start a chat">
      <div className="hero-copy">
        <div className={cx('eyebrow-pill', readySources.length === 0 && 'eyebrow-pill--muted')}>
          <span className={cx('live-dot', readySources.length > 0 && 'live-dot--pulse')} />
          <span>{liveLabel}</span>
        </div>

        <h1 className="hero-title">
          Every free AI.
          <br />
          <em>One calm chat.</em>
        </h1>

        <p className="hero-lede">
          {agentMode
            ? 'Kora pools the best free AI sources behind one chat and switches automatically when one is busy. Ask for a website and watch it appear. No account. No card. No setup.'
            : 'Kora pools the best free AI sources behind one chat and switches automatically when one is busy. No account. No card. No setup.'}
        </p>

        <div className="hero-sources" aria-label="Live sources">
          <span className="hero-sources-label">Live now</span>
          {readySources.length > 0 ? (
            <div className="hero-source-list">
              {readySources.slice(0, 5).map((source) => (
                <span key={source.id} className="hero-source-chip">
                  <ProviderMark provider={source} size={20} />
                  <span>{source.shortName || source.name}</span>
                </span>
              ))}
              {readySources.length > 5 ? <span className="hero-source-more">+{readySources.length - 5}</span> : null}
            </div>
          ) : (
            <span className="hero-source-empty">Turn on a source in Pool</span>
          )}
        </div>

        <div className="prompt-grid">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.title}
                type="button"
                className={cx('prompt-card', `tint-${card.tone}`)}
                onClick={() => onSend(card.prompt)}
                disabled={disabled}
              >
                <span className="prompt-icon">
                  <Icon size={18} strokeWidth={1.9} />
                </span>
                <span className="prompt-copy">
                  <span className="prompt-title">{card.title}</span>
                  <span className="prompt-sub">{card.sub}</span>
                </span>
              </button>
            );
          })}
        </div>

        {agentMode ? (
          <button
            type="button"
            className="surprise-btn"
            onClick={() => onSend(SURPRISE_PROMPT)}
            disabled={disabled}
          >
            <Sparkles size={15} />
            <span><strong>Surprise me</strong> — Kora picks a small site and builds it.</span>
          </button>
        ) : null}

        <div className="hero-trust">
          <span><ShieldCheck size={13} /> Chats stay on this device</span>
          <span><Lock size={13} /> No account needed</span>
        </div>
      </div>

      <div className="hero-art" aria-hidden="true">
        <div className="art-orbit art-orbit--one" />
        <div className="art-orbit art-orbit--two" />
        <div className="art-sun">
          <Sparkles size={26} strokeWidth={1.8} />
        </div>

        <div className="art-bubble art-bubble--prompt">
          idk make a website
          <br />
          watch it appear.
        </div>

        <div className="art-panel">
          <div className="art-panel-head">
            <span className="art-live-dot" />
            <span>LIVE POOL</span>
            <span className="art-panel-count">{readySources.length > 0 ? `${readySources.length} ready` : 'standby'}</span>
          </div>
          <div className="art-rows">
            {artSources.map((source) => (
              <div className="art-row" key={source.id}>
                <ProviderMark provider={source} size={26} />
                <div className="art-row-text">
                  <strong>{source.shortName || source.name}</strong>
                  <span>{source.model || 'Free model'}</span>
                </div>
                <span className="art-row-arrow">↗</span>
              </div>
            ))}
          </div>
          <div className="art-panel-foot">
            <span className="art-route-icon"><Sparkles size={12} /></span>
            Auto-switches when a source is busy
          </div>
        </div>

        <div className="art-bubble art-bubble--answer">
          <div className="art-answer-top">
            <span className="art-answer-mark"><Sparkles size={11} /></span>
            <strong>Kora</strong>
            <span className="art-answer-tag">Auto</span>
          </div>
          <p>Imagine space as a soft rubber sheet…</p>
          <div className="art-answer-meta">
            <span className="live-dot" />
            answered in 0.9s
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Assistant message                                                   */
/* ------------------------------------------------------------------ */

function AssistantMessage({
  message,
  isStreaming,
  isLast,
  routingText,
  selection,
  busy,
  reported,
  onToast,
  onReport,
  onRegenerate,
  onUseAutoRetry,
  onGoPool,
}: {
  message: ChatMessage;
  isStreaming: boolean;
  isLast: boolean;
  routingText: string | null;
  selection: Selection;
  busy: boolean;
  reported: boolean;
  onToast: (message: string) => void;
  onReport: () => void;
  onRegenerate: () => void;
  onUseAutoRetry: () => void;
  onGoPool: () => void;
}) {
  const { meta, error, content } = message;
  const hasContent = Boolean(content.trim());
  const artifact = useMemo(() => (isStreaming ? null : analyzeAgentReply(content)), [content, isStreaming]);
  const unfinishedAgentPage = Boolean(message.agent && error?.partial && !artifact);
  const displayContent = artifact ? artifact.prose : unfinishedAgentPage ? stripIncompleteHtml(content) : content;
  const hasDisplayContent = Boolean(displayContent.trim());
  const fullError = Boolean(error && !hasContent);
  const provider = meta
    ? providerMap[meta.providerId] || makeCustomSource(meta.providerName || 'Custom endpoint')
    : null;
  const latency = meta ? formatLatency(meta.totalMs ?? meta.latencyMs) : '';

  const handleCopy = async () => {
    const ok = await copyText(content);
    onToast(ok ? 'Copied to clipboard' : 'Could not copy');
  };

  const header = (
    <div className="assistant-head">
      <span className="assistant-avatar" aria-hidden="true">
        <Sparkles size={13} strokeWidth={2.4} />
      </span>
      <span className="assistant-name">Kora</span>
      {message.agent || artifact ? (
        <span className="badge badge--agent" title="Built with Agent mode">
          <WandSparkles size={11} /> Agent
        </span>
      ) : null}
      {meta && provider ? (
        <span className="source-pill" title={`${meta.providerName} · ${meta.modelName}`}>
          <span className="source-dot" style={{ background: provider.accent }} />
          <span className="source-text">via {provider.shortName || meta.providerName} · {meta.modelName}</span>
        </span>
      ) : null}
      {error?.partial && hasContent ? <span className="badge badge--accent">Stopped early</span> : null}
    </div>
  );

  if (fullError && error) {
    const canOpenPool = error.hint === 'add_source'
      || error.code === 'missing_key'
      || error.code === 'missing_custom'
      || error.code === 'no_sources'
      || error.code === 'no_vision';
    return (
      <article className="msg msg--assistant">
        <div className="assistant-card assistant-card--error">
          {header}
          <div className="error-block">
            <span className="error-icon" aria-hidden="true"><AlertTriangle size={17} /></span>
            <div className="error-copy">
              <div className="error-title">{errorTitle(error)}</div>
              <p className="error-message">{error.message}</p>
              {error.attempts && error.attempts.length > 0 ? (
                <details className="attempt-details">
                  <summary>What Kora tried</summary>
                  <ul>
                    {error.attempts.map((attempt, index) => (
                      <li key={`${attempt.providerId}-${index}`}>
                        <strong>{attempt.providerName}</strong>
                        <span>{attemptLabel(attempt)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          </div>
          <div className="assistant-foot">
            <div className="foot-meta" />
            <div className="foot-actions">
              {canOpenPool ? (
                <button type="button" className="msg-action msg-action--accent" onClick={onGoPool}>
                  <KeyRound size={14} /> Open Pool
                </button>
              ) : null}
              {selection.mode === 'pinned' && !canOpenPool ? (
                <button type="button" className="msg-action" onClick={onUseAutoRetry}>
                  <Sparkles size={14} /> Use Auto
                </button>
              ) : null}
              <button
                type="button"
                className={cx('msg-action', selection.mode === 'auto' && !canOpenPool && 'msg-action--accent')}
                onClick={onRegenerate}
              >
                <RefreshCw size={14} /> Try again
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="msg msg--assistant">
      <div className="assistant-card">
        {header}
        {isStreaming && message.agent ? (
          <AgentBuilding routingText={routingText} modelName={meta?.modelName} />
        ) : artifact ? (
          <>
            {hasDisplayContent ? <Markdown content={displayContent} /> : null}
            <PreviewCard artifact={artifact} onToast={onToast} />
          </>
        ) : hasDisplayContent ? (
          <Markdown content={displayContent} streaming={isStreaming} />
        ) : hasContent ? null : isStreaming || busy ? (
          <div className="typing-row" role="status" aria-live="polite">
            <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
            <span>{routingText || (meta ? `${meta.modelName} is thinking…` : 'Finding a free model…')}</span>
          </div>
        ) : (
          <div className="typing-row">
            <span>Waiting for the model…</span>
          </div>
        )}

        {error?.partial ? (
          <div className="partial-note" role="status">
            <AlertTriangle size={14} />
            <span>
              {message.agent && !artifact
                ? 'The website code stopped early, so there is no preview yet. Try again to rebuild it.'
                : error.message}
            </span>
          </div>
        ) : null}

        {!isStreaming && hasContent ? (
          <div className="assistant-foot">
            <div className="foot-meta">
              {meta ? (
                <span className="via-text" title={`${meta.providerName} · ${meta.modelName}`}>
                  {meta.auto ? 'Auto' : 'Pinned'}
                  {latency ? ` · ${latency}` : ''}
                </span>
              ) : null}
            </div>
            <div className="foot-actions">
              <button type="button" className="msg-action" onClick={handleCopy}>
                <Copy size={14} /> Copy
              </button>
              {isLast ? (
                <button type="button" className="msg-action" onClick={onRegenerate} disabled={busy}>
                  <RefreshCw size={14} /> Regenerate
                </button>
              ) : null}
              <button
                type="button"
                className="msg-action"
                onClick={onReport}
                disabled={reported}
                aria-label={reported ? 'Answer reported' : 'Report this answer'}
                title="Report offensive or harmful content"
              >
                <Flag size={14} /> {reported ? 'Reported' : 'Report'}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Composer                                                            */
/* ------------------------------------------------------------------ */

type SpeechAlternative = { transcript?: string };
type SpeechResult = { isFinal?: boolean; length: number; [index: number]: SpeechAlternative };
type SpeechResultEvent = { resultIndex: number; results: { length: number; [index: number]: SpeechResult } };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
};
type VoiceWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  KoraAndroid?: { startVoice?: () => void };
  __koraVoiceResult?: (text: string) => void;
  __koraVoiceError?: (message?: string) => void;
};

function Composer({
  draft,
  onDraftChange,
  onSend,
  onStop,
  streaming,
  hasSources,
  onGoPool,
  agentMode,
  onToggleAgent,
  attachments,
  onAttachmentsChange,
  onToast,
  visionReady,
}: {
  draft: string;
  onDraftChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  streaming: boolean;
  hasSources: boolean;
  onGoPool: () => void;
  agentMode: boolean;
  onToggleAgent: () => void;
  attachments: ChatAttachment[];
  onAttachmentsChange: (next: ChatAttachment[]) => void;
  onToast: (message: string) => void;
  visionReady: boolean;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceBaseRef = useRef('');
  const [attaching, setAttaching] = useState(false);
  const [listening, setListening] = useState(false);
  const canSend = (draft.trim().length > 0 || attachments.length > 0) && hasSources && !streaming && !attaching;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const stopVoice = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore a recognition session that already ended.
    }
  };

  useEffect(() => {
    if (streaming && listening) {
      stopVoice();
      setListening(false);
    }
  }, [streaming, listening]);

  useEffect(() => () => {
    try {
      recognitionRef.current?.abort();
    } catch {
      // Ignore cleanup errors.
    }
    const voiceWindow = window as VoiceWindow;
    if (voiceWindow.__koraVoiceResult) delete voiceWindow.__koraVoiceResult;
    if (voiceWindow.__koraVoiceError) delete voiceWindow.__koraVoiceError;
  }, []);

  const startVoice = () => {
    if (streaming) return;
    if (listening) {
      stopVoice();
      return;
    }
    const voiceWindow = window as VoiceWindow;
    voiceBaseRef.current = draft;
    const appendVoice = (text: string) => {
      const base = voiceBaseRef.current;
      const next = `${base}${base && !/\s$/.test(base) ? ' ' : ''}${text}`.trim().slice(0, 8000);
      onDraftChange(next);
    };

    const bridge = voiceWindow.KoraAndroid;
    if (bridge && typeof bridge.startVoice === 'function') {
      setListening(true);
      voiceWindow.__koraVoiceResult = (text: string) => {
        setListening(false);
        if (text && text.trim()) appendVoice(text.trim());
      };
      voiceWindow.__koraVoiceError = () => {
        setListening(false);
        onToast('Voice input stopped. Try again.');
      };
      try {
        bridge.startVoice();
      } catch {
        setListening(false);
        onToast('Voice input did not start. Try again.');
      }
      return;
    }

    const Ctor = voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition;
    if (!Ctor) {
      onToast('Voice input is not supported in this browser. Use Chrome on Android, or type your message.');
      return;
    }
    try {
      const recognition = new Ctor();
      recognitionRef.current = recognition;
      recognition.lang = navigator.language || 'en-US';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        let finalText = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const part = result?.[0]?.transcript || '';
          if (result?.isFinal) finalText += part;
          else interim += part;
        }
        const spoken = (finalText || interim).trim();
        if (spoken) appendVoice(spoken);
      };
      recognition.onerror = (event) => {
        const code = event?.error || '';
        if (code === 'aborted') return;
        if (code === 'no-speech') onToast('No speech heard. Tap the mic and try again.');
        else if (code === 'not-allowed' || code === 'service-not-allowed') onToast('Microphone access is blocked. Allow it in browser settings and try again.');
        else if (code === 'network') onToast('Voice input needs a network service in this browser. Try Chrome on Android, or type your message.');
        else onToast('Voice input stopped. Try again.');
      };
      recognition.onend = () => {
        recognitionRef.current = null;
        setListening(false);
      };
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      onToast('Voice input did not start. Try again.');
    }
  };

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0) return;
    const current = attachmentsRef.current;
    if (current.length >= MAX_ATTACHMENTS) {
      onToast('Attach up to 3 files in one message.');
      return;
    }
    const room = MAX_ATTACHMENTS - current.length;
    const picked = files.slice(0, room);
    if (files.length > room) onToast('Only 3 attachments fit in one message.');
    setAttaching(true);
    const added: ChatAttachment[] = [];
    let lastError = '';
    for (const file of picked) {
      try {
        added.push(await fileToAttachment(file));
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Could not attach that file.';
      }
    }
    if (added.length) {
      const latest = attachmentsRef.current;
      if (latest.length >= MAX_ATTACHMENTS) {
        onToast('Only 3 attachments fit in one message.');
      } else {
        const next = [...latest, ...added].slice(0, MAX_ATTACHMENTS);
        attachmentsRef.current = next;
        onAttachmentsChange(next);
      }
    }
    if (lastError) onToast(lastError);
    setAttaching(false);
  };

  const submit = () => {
    if (streaming) {
      onStop();
      return;
    }
    if (canSend) onSend();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    const finePointer = window.matchMedia?.('(pointer: fine)').matches;
    if (finePointer) {
      event.preventDefault();
      submit();
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submit();
  };

  return (
    <div className="chat-composer-zone">
      {!hasSources ? (
        <div className="composer-alert" role="status">
          <AlertTriangle size={14} />
          <span>No sources are ready. Turn one on, or add a free key.</span>
          <button type="button" onClick={onGoPool}>Open Pool</button>
        </div>
      ) : null}
      <form className="composer" onSubmit={handleSubmit}>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif,text/*,.txt,.md,.csv,.json,.html,.css,.js,.ts,.tsx,.yml,.yaml,.xml,.log,.svg"
          className="composer-file-input"
          onChange={(event) => { void handleFiles(event); }}
          aria-label="Attach images or text files"
          tabIndex={-1}
        />
        {attachments.length > 0 ? (
          <div className="composer-attachments" aria-label="Attached files">
            {attachments.map((item) => (
              <span key={item.id} className={cx('attach-chip', item.kind === 'image' && 'attach-chip--image')}>
                {item.kind === 'image' && item.dataUrl ? (
                  <img src={item.dataUrl} alt="" className="attach-thumb" />
                ) : (
                  <span className="attach-file-icon"><FileText size={16} /></span>
                )}
                <span className="attach-meta">
                  <strong>{item.name}</strong>
                  <small>{item.kind === 'image' ? formatBytes(item.size) : `${formatBytes(item.size)} · text`}</small>
                </span>
                <button
                  type="button"
                  className="attach-remove"
                  onClick={() => onAttachmentsChange(attachments.filter((entry) => entry.id !== item.id))}
                  aria-label={`Remove ${item.name}`}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        {attachments.some((item) => item.kind === 'image') && !visionReady ? (
          <div className="composer-vision-warn" role="status">
            <AlertTriangle size={13} />
            <span>No image-capable model is ready. Add a free Google AI Studio key, or pick a model marked Images.</span>
            <button type="button" onClick={onGoPool}>Open Pool</button>
          </div>
        ) : null}
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={hasSources
            ? (agentMode ? 'Ask anything or make a website…' : 'Ask anything. It’s free.')
            : 'Add a source in Pool to start chatting…'}
          rows={1}
          maxLength={8000}
          aria-label="Message Kora"
          enterKeyHint="enter"
        />
        <div className="composer-foot">
          <div className="composer-tools">
            <button
              type="button"
              className="composer-tool-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={streaming || attaching || attachments.length >= MAX_ATTACHMENTS}
              aria-label="Attach image or text file"
              title="Attach image or text file"
            >
              <Paperclip size={16} />
            </button>
            <button
              type="button"
              className={cx('composer-tool-btn', listening && 'composer-tool-btn--listening')}
              onClick={startVoice}
              disabled={streaming}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              aria-pressed={listening}
              title={listening ? 'Stop voice input' : 'Talk to Kora'}
            >
              <Mic size={16} />
            </button>
            <button
              type="button"
              className={cx('agent-toggle', agentMode && 'agent-toggle--on')}
              onClick={onToggleAgent}
              aria-pressed={agentMode}
              aria-label={agentMode ? 'Agent mode is on. Turn it off.' : 'Turn Agent mode on to build websites with a live preview.'}
              title="Agent mode builds websites and apps with a live preview"
            >
              <WandSparkles size={14} />
              <span>Agent {agentMode ? 'on' : 'off'}</span>
            </button>
            <span className="composer-hint">
              {listening
                ? 'Listening… tap the mic to stop.'
                : attaching
                  ? 'Adding files…'
                  : attachments.length > 0
                    ? 'Ready to send.'
                    : agentMode ? 'Build live websites and apps.' : 'Free models can make mistakes.'}
            </span>
          </div>
          <button
            type={streaming ? 'button' : 'submit'}
            className={cx('send-btn', streaming && 'send-btn--stop')}
            disabled={!streaming && !canSend}
            onClick={streaming ? onStop : undefined}
            aria-label={streaming ? 'Stop generating' : 'Send message'}
            title={streaming ? 'Stop generating' : 'Send'}
          >
            {streaming ? <Square size={14} fill="currentColor" /> : <ArrowUp size={19} strokeWidth={2.4} />}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Chat view                                                           */
/* ------------------------------------------------------------------ */

export function ChatView({
  chat,
  selection,
  agentMode,
  onToggleAgent,
  streamingMessageId,
  busy,
  routingText,
  draft,
  onDraftChange,
  onSend,
  onStop,
  onRegenerate,
  onUseAutoRetry,
  onOpenHistory,
  onOpenPicker,
  onNewChat,
  onGoPool,
  onToast,
  readySources,
  visionReady,
  customName,
}: ChatViewProps) {
  const messages = chat?.messages ?? EMPTY_MESSAGES;
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const prevChatIdRef = useRef<string | null>(null);
  const prevCountRef = useRef(0);
  const [nearBottom, setNearBottom] = useState(true);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set());
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const chatId = chat?.id ?? null;
  useEffect(() => {
    setAttachments([]);
    setShareOpen(false);
    setReportTarget(null);
    setReportedIds(new Set());
  }, [chatId]);

  const markReported = (id: string) => {
    setReportedIds((previous) => new Set(previous).add(id));
  };

  const handleHeroSend = (prompt: string) => {
    if (busy || readySources.length === 0) return;
    setAttachments([]);
    onSend(prompt);
  };

  const handleComposerSend = () => {
    if (busy || readySources.length === 0) return;
    if (!draft.trim() && attachments.length === 0) return;
    const next = attachments;
    setAttachments([]);
    onSend(undefined, next);
  };

  useEffect(() => {
    const el = scrollRef.current;
    const chatId = chat?.id ?? null;
    const chatChanged = prevChatIdRef.current !== chatId;

    if (chatChanged) {
      prevChatIdRef.current = chatId;
      prevCountRef.current = messages.length;
      stickRef.current = true;
      setNearBottom(true);
      if (el) el.scrollTop = messages.length > 0 ? el.scrollHeight : 0;
      return;
    }

    const countGrew = messages.length > prevCountRef.current;
    prevCountRef.current = messages.length;
    if (countGrew) {
      stickRef.current = true;
      setNearBottom(true);
    }
    // Only follow the bottom when there is a conversation. An empty chat must
    // stay at the top so the welcome hero is never pushed out of view.
    if (stickRef.current && el && messages.length > 0) el.scrollTop = el.scrollHeight;
  }, [messages, chat?.id]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distance < 120;
    stickRef.current = near;
    setNearBottom(near);
  };

  const jumpToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    stickRef.current = true;
    setNearBottom(true);
  };

  const selectionLabel = selection.mode === 'auto'
    ? 'Auto · best free'
    : `${sourceForSelection(selection, customName).shortName} · ${clip(selection.modelName, 24)}`;
  const selectionSource = sourceForSelection(selection, customName);
  const isStreamingActive = Boolean(streamingMessageId);
  const hasMessages = messages.length > 0;

  return (
    <div className="chat-view">
      <header className="chat-header">
        <div className="chat-topline">
          <button type="button" className="brand chat-brand-mobile" onClick={onNewChat} aria-label="Kora — start a new chat">
            <span className="chat-brand-mark" aria-hidden="true"><Sparkles size={19} /></span>
            <span className="wordmark">kora<span className="wordmark-dot">.</span></span>
          </button>
          <div className="chat-title-block">
            <span className="chat-title-eyebrow">{isStreamingActive ? 'Answering now' : 'Current chat'}</span>
            <span className="chat-title">{chat?.title || 'New chat'}</span>
          </div>
          <div className="chat-top-actions chat-top-actions--mobile">
            <button
              type="button"
              className="icon-btn icon-btn--bordered"
              onClick={() => setShareOpen(true)}
              disabled={!hasMessages}
              aria-label="Share chat"
              title="Share chat"
            >
              <Share2 size={18} />
            </button>
            <button type="button" className="icon-btn icon-btn--bordered" onClick={onOpenHistory} aria-label="Chat history" title="Chat history">
              <History size={18} />
            </button>
            <button type="button" className="icon-btn icon-btn--bordered" onClick={onNewChat} aria-label="New chat" title="New chat">
              <Plus size={19} />
            </button>
          </div>
        </div>

        <div className="chat-toolbar">
          <button
            type="button"
            className="model-pill"
            onClick={onOpenPicker}
            aria-label={`Choose a model. Current: ${selectionLabel}`}
          >
            {selection.mode === 'auto' ? (
              <span className="model-pill-icon"><Sparkles size={14} /></span>
            ) : (
              <ProviderMark provider={selectionSource} size={24} />
            )}
            <span className="model-pill-label">{selectionLabel}</span>
            <ChevronDown size={15} className="model-pill-chevron" />
          </button>
          <span className={cx('pool-live', readySources.length === 0 && 'pool-live--empty')}>
            <span className={cx('live-dot', readySources.length > 0 && 'live-dot--pulse')} />
            {readySources.length > 0 ? `${readySources.length} live` : 'No sources'}
          </span>
          <div className="chat-top-actions chat-top-actions--desktop">
            <button
              type="button"
              className="icon-btn icon-btn--bordered"
              onClick={() => setShareOpen(true)}
              disabled={!hasMessages}
              aria-label="Share chat"
              title="Share chat"
            >
              <Share2 size={18} />
            </button>
            <button type="button" className="icon-btn icon-btn--bordered" onClick={onOpenHistory} aria-label="Chat history" title="Chat history">
              <History size={18} />
            </button>
            <button type="button" className="icon-btn icon-btn--bordered" onClick={onNewChat} aria-label="New chat" title="New chat">
              <Plus size={19} />
            </button>
          </div>
        </div>
      </header>

      <div className="chat-body">
        <div className="chat-scroll" ref={scrollRef} onScroll={handleScroll}>
          {!hasMessages ? (
            <Hero
              readySources={readySources}
              disabled={readySources.length === 0 || busy}
              agentMode={agentMode}
              onSend={handleHeroSend}
            />
          ) : (
            <div className="chat-stream" aria-live="polite">
              {messages.map((message, index) => {
                const isLast = index === messages.length - 1;
                if (message.role === 'user') {
                  return (
                    <div className="msg msg--user" key={message.id}>
                      <div className={cx('msg-user-bubble', Boolean(message.attachments?.length) && 'msg-user-bubble--media')}>
                        {message.attachments?.length ? (
                          <div className="user-attachments">
                            {message.attachments.map((item) => {
                              if (item.kind === 'image' && item.dataUrl) {
                                return (
                                  <img
                                    key={item.id}
                                    className="user-attach-image"
                                    src={item.dataUrl}
                                    alt={item.name}
                                    loading="lazy"
                                  />
                                );
                              }
                              return (
                                <span key={item.id} className="user-attach-file">
                                  <FileText size={14} />
                                  <span>{item.name}</span>
                                </span>
                              );
                            })}
                          </div>
                        ) : null}
                        {message.content.trim() ? <span className="msg-user-text">{message.content}</span> : null}
                      </div>
                    </div>
                  );
                }
                let promptText = '';
                for (let i = index - 1; i >= 0; i -= 1) {
                  const earlier = messages[i];
                  if (earlier.role === 'user') {
                    promptText = earlier.content;
                    break;
                  }
                }
                return (
                  <AssistantMessage
                    key={message.id}
                    message={message}
                    isStreaming={streamingMessageId === message.id}
                    isLast={isLast}
                    routingText={routingText}
                    selection={selection}
                    busy={busy}
                    reported={reportedIds.has(message.id)}
                    onToast={onToast}
                    onReport={() => setReportTarget({
                      messageId: message.id,
                      answer: message.content,
                      prompt: promptText,
                      meta: message.meta,
                    })}
                    onRegenerate={onRegenerate}
                    onUseAutoRetry={onUseAutoRetry}
                    onGoPool={onGoPool}
                  />
                );
              })}
              <div className="chat-end" aria-hidden="true" />
            </div>
          )}
        </div>

        {hasMessages && !nearBottom ? (
          <button type="button" className="jump-btn" onClick={jumpToBottom}>
            <ArrowDown size={15} /> Latest
          </button>
        ) : null}
      </div>

      <Composer
        draft={draft}
        onDraftChange={onDraftChange}
        onSend={handleComposerSend}
        onStop={onStop}
        streaming={isStreamingActive}
        hasSources={readySources.length > 0}
        onGoPool={onGoPool}
        agentMode={agentMode}
        onToggleAgent={onToggleAgent}
        attachments={attachments}
        onAttachmentsChange={setAttachments}
        onToast={onToast}
        visionReady={visionReady}
      />

      {shareOpen && chat && messages.length > 0 ? (
        <ShareChatDialog chat={chat} onClose={() => setShareOpen(false)} onToast={onToast} />
      ) : null}

      {reportTarget ? (
        <ReportAnswerDialog
          answer={reportTarget.answer}
          prompt={reportTarget.prompt}
          meta={reportTarget.meta}
          onClose={() => setReportTarget(null)}
          onToast={onToast}
          onReported={() => markReported(reportTarget.messageId)}
        />
      ) : null}
    </div>
  );
}

