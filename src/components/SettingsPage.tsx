import { useRef, useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  Moon,
  Palette,
  PenLine,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sun,
  Terminal,
  Trash2,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { providerMap } from '../catalog';
import type { Chat, ServerConfig, Settings, Theme } from '../types';
import { copyText, cx } from '../lib/utils';
import { buildBackup } from '../lib/storage';
import { saveBlobFile } from '../lib/files';
import { Logo } from './Logo';

function CardHead({
  icon: Icon,
  title,
  desc,
  tone = 'plain',
}: {
  icon: LucideIcon;
  title: string;
  desc?: string;
  tone?: 'plain' | 'accent' | 'lime' | 'blue';
}) {
  return (
    <div className="setting-card-head">
      <span className={cx('setting-icon', `setting-icon--${tone}`)}>
        <Icon size={18} />
      </span>
      <div>
        <h2 className="setting-title">{title}</h2>
        {desc ? <p className="setting-desc">{desc}</p> : null}
      </div>
    </div>
  );
}

const THEMES: Array<{ id: Theme; label: string; icon: LucideIcon }> = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
];

const INSTRUCTION_SUGGESTIONS = [
  'Keep answers short and clear.',
  'Use simple, everyday language.',
  'Use bullet points where helpful.',
];

export function SettingsPage({
  settings,
  onSettingsChange,
  chats,
  config,
  theme,
  canInstall,
  installed,
  onInstall,
  onClearChats,
  onResetSettings,
  onImportBackup,
  onNotify,
}: {
  settings: Settings;
  onSettingsChange: Dispatch<SetStateAction<Settings>>;
  chats: Chat[];
  config: ServerConfig | null;
  theme: 'light' | 'dark';
  canInstall: boolean;
  installed: boolean;
  onInstall: () => void;
  onClearChats: () => void;
  onResetSettings: () => void;
  onImportBackup: (raw: unknown) => { ok: true; chats: number } | { ok: false; error: string };
  onNotify: (message: string) => void;
}) {
  const [copied, setCopied] = useState<'api' | 'curl' | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const apiUrl = `${origin}${config?.apiBase || '/v1'}`;
  const curl = config?.apiLocked
    ? `curl ${apiUrl}/chat/completions \\\n  -H "Authorization: Bearer $KORA_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"auto","messages":[{"role":"user","content":"Say hello"}]}'`
    : `curl ${apiUrl}/chat/completions \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"auto","messages":[{"role":"user","content":"Say hello"}]}'`;

  const handleCopy = async (text: string, kind: 'api' | 'curl', label: string) => {
    const ok = await copyText(text);
    if (!ok) {
      onNotify('Could not copy. Select the text and copy it manually.');
      return;
    }
    setCopied(kind);
    onNotify(`${label} copied`);
    window.setTimeout(() => setCopied((current) => (current === kind ? null : current)), 1600);
  };

  const toggleSuggestion = (snippet: string) => {
    onSettingsChange((previous) => {
      const current = previous.instructions;
      const has = current.toLowerCase().includes(snippet.toLowerCase());
      const next = has
        ? current.replace(new RegExp(snippet.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').replace(/\s{2,}/g, ' ').trim()
        : [current.trim(), snippet].filter(Boolean).join(' ');
      return { ...previous, instructions: next.slice(0, 1500) };
    });
  };

  const handleExport = async () => {
    const blob = new Blob([buildBackup(chats, settings)], { type: 'application/json' });
    try {
      const where = await saveBlobFile(blob, `kora-backup-${new Date().toISOString().slice(0, 10)}.json`);
      onNotify(where === 'android'
        ? 'Backup saved to Downloads on your phone'
        : `Exported ${chats.length} ${chats.length === 1 ? 'chat' : 'chats'} and settings`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not export the backup.');
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      onNotify('That backup is too large. Use a Kora backup under 8 MB.');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      onNotify('That file is not a valid Kora backup.');
      return;
    }
    const result = onImportBackup(parsed);
    if (!result.ok) {
      onNotify(result.error);
      return;
    }
    onNotify(result.chats > 0
      ? `Imported ${result.chats} ${result.chats === 1 ? 'chat' : 'chats'} and settings`
      : 'Settings imported');
  };

  return (
    <div className="page-scroll">
      <div className="page page--settings">
        <header className="page-head">
          <span className="page-eyebrow"><Palette size={13} /> Make it yours</span>
          <h1 className="page-title">Settings, <em>without the clutter.</em></h1>
          <p className="page-lede">
            Tune how Kora writes, pick a look, install the app, or connect it to other tools. No account to manage.
          </p>
        </header>

        <div className="settings-grid">
          <div className="settings-col">
            <section className="card setting-card">
              <CardHead
                icon={PenLine}
                title="Custom instructions"
                desc="Added to every new reply. Keep it short and specific."
                tone="accent"
              />
              <textarea
                className="instructions-input"
                value={settings.instructions}
                onChange={(event) => onSettingsChange((previous) => ({ ...previous, instructions: event.target.value.slice(0, 1500) }))}
                placeholder="e.g. Keep answers short, use plain English, and give one concrete example."
                maxLength={1500}
                aria-label="Custom instructions"
              />
              <div className="instruction-foot">
                <div className="suggest-row">
                  {INSTRUCTION_SUGGESTIONS.map((snippet) => {
                    const active = settings.instructions.toLowerCase().includes(snippet.toLowerCase());
                    return (
                      <button
                        key={snippet}
                        type="button"
                        className={cx('suggest-chip', active && 'suggest-chip--active')}
                        onClick={() => toggleSuggestion(snippet)}
                        aria-pressed={active}
                      >
                        {active ? <Check size={12} /> : null}
                        {snippet}
                      </button>
                    );
                  })}
                </div>
                <span className="char-count">{settings.instructions.length}/1500</span>
              </div>
            </section>

            <section className="card setting-card">
              <CardHead icon={Palette} title="Appearance" desc={`Currently using the ${theme} theme.`} tone="lime" />
              <div className="theme-options" role="group" aria-label="Appearance">
                {THEMES.map((item) => {
                  const Icon = item.icon;
                  const active = settings.theme === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={cx('theme-option', active && 'theme-option--active')}
                      aria-pressed={active}
                      onClick={() => onSettingsChange((previous) => ({ ...previous, theme: item.id }))}
                    >
                      <span className={cx('theme-preview', `theme-preview--${item.id}`)} aria-hidden="true">
                        <span className="tp-dot" />
                        <span className="tp-line tp-line--wide" />
                        <span className="tp-line tp-line--short" />
                      </span>
                      <span className="theme-option-label">
                        <Icon size={15} /> {item.label}
                        {active ? <Check size={14} className="theme-check" /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="card setting-card">
              <CardHead
                icon={Smartphone}
                title="Install Kora"
                desc={installed ? 'Kora is installed on this device.' : 'Keep it one tap away, like a native app.'}
                tone="blue"
              />
              {installed ? (
                <div className="install-installed">
                  <span className="badge badge--green"><span className="live-dot" /> Installed</span>
                  <p>Open Kora from your home screen. Your chats and keys stay on this device.</p>
                </div>
              ) : (
                <>
                  {canInstall ? (
                    <button type="button" className="btn btn--primary install-btn" onClick={onInstall}>
                      <Download size={16} /> Install Kora
                    </button>
                  ) : null}
                  <div className="install-steps">
                    <div className="install-step">
                      <strong>iPhone / iPad</strong>
                      <span>In Safari, tap Share → Add to Home Screen.</span>
                    </div>
                    <div className="install-step">
                      <strong>Android</strong>
                      <span>In Chrome, tap the menu → Install app or Add to Home screen.</span>
                    </div>
                    <div className="install-step">
                      <strong>Desktop</strong>
                      <span>Click the install icon in the address bar.</span>
                    </div>
                  </div>
                </>
              )}
              <p className="install-note">Saved chats open without internet. New answers need a connection.</p>
            </section>
          </div>

          <div className="settings-col">
            <section className="card setting-card">
              <CardHead
                icon={Terminal}
                title="Developer API"
                desc="Use the same free pool from any OpenAI-compatible app."
                tone="plain"
              />
              <div className="api-url-row">
                <code className="api-url">{apiUrl}</code>
                <button
                  type="button"
                  className="icon-btn icon-btn--bordered"
                  onClick={() => handleCopy(apiUrl, 'api', 'API URL')}
                  aria-label="Copy API base URL"
                  title="Copy API base URL"
                >
                  {copied === 'api' ? <Check size={17} /> : <Copy size={17} />}
                </button>
              </div>
              <div className="api-status-row">
                <span className={cx('badge', config?.apiLocked ? 'badge--accent' : 'badge--green')}>
                  <span className="live-dot" /> {config ? (config.apiLocked ? 'Locked with server key' : 'Open access') : 'Checking…'}
                </span>
                {config ? (
                  <span className="badge badge--soft">{config.keylessCount} no-key sources</span>
                ) : null}
                {config && config.apiModels.length > 0 ? (
                  <span className="badge badge--soft">
                    Server keys: {config.apiModels.map((id) => providerMap[id]?.shortName || (id === 'custom' ? 'Custom' : id)).join(', ')}
                  </span>
                ) : null}
              </div>
              <div className="api-code-wrap">
                <button
                  type="button"
                  className="code-copy code-copy--light"
                  onClick={() => handleCopy(curl, 'curl', 'Example command')}
                  aria-label="Copy curl example"
                >
                  {copied === 'curl' ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copied === 'curl' ? 'Copied' : 'Copy'}</span>
                </button>
                <pre className="api-code">{curl}</pre>
              </div>
              <div className="api-notes">
                <p><strong>Models:</strong> <code>auto</code> uses the pool. Any model ID from <code>/v1/models</code> pins that model.</p>
                <p><strong>Streaming:</strong> set <code>"stream": true</code>. Responses include an <code>X-Routed-Via</code> header.</p>
                <p>
                  <strong>Keys:</strong> web chats use keys saved in this browser. The API uses server environment
                  variables. Set <code>KORA_API_KEY</code> on the server to require a bearer key.
                </p>
              </div>
              <a className="doc-link" href="/v1/models" target="_blank" rel="noreferrer noopener">
                Open /v1/models <ExternalLink size={13} />
              </a>
            </section>

            <section className="card setting-card">
              <CardHead
                icon={Download}
                title="Your data"
                desc="Chats and keys are local. Export a backup, import one, or clear data whenever you like."
                tone="plain"
              />
              <div className="data-actions">
                <button type="button" className="data-row-btn" onClick={handleExport}>
                  <span className="data-row-icon"><Download size={16} /></span>
                  <span>
                    Export backup
                    <span className="data-row-sub">
                      Download {chats.length} {chats.length === 1 ? 'chat' : 'chats'} and settings. Keys and custom endpoint are not included.
                    </span>
                  </span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="backup-file-input"
                  onChange={handleImportFile}
                  aria-label="Import Kora backup file"
                  tabIndex={-1}
                />
                <button type="button" className="data-row-btn" onClick={() => fileInputRef.current?.click()}>
                  <span className="data-row-icon"><Upload size={16} /></span>
                  <span>
                    Import backup
                    <span className="data-row-sub">Add chats and settings from a Kora backup file. Existing chats with the same ID stay if they are newer. Saved keys stay on this device.</span>
                  </span>
                </button>

                {!confirmClear ? (
                  <button
                    type="button"
                    className="data-row-btn data-row-btn--danger"
                    onClick={() => { setConfirmClear(true); setConfirmReset(false); }}
                    disabled={chats.length === 0}
                  >
                    <span className="data-row-icon"><Trash2 size={16} /></span>
                    <span>
                      Clear all chats
                      <span className="data-row-sub">Deletes chat history from this browser. Keys and settings stay.</span>
                    </span>
                  </button>
                ) : (
                  <div className="confirm-inline" role="alertdialog" aria-label="Confirm clearing chats">
                    <AlertTriangle size={16} />
                    <span>Delete all {chats.length} {chats.length === 1 ? 'chat' : 'chats'}? This cannot be undone.</span>
                    <div className="confirm-actions">
                      <button type="button" className="mini-btn" onClick={() => setConfirmClear(false)}>Cancel</button>
                      <button
                        type="button"
                        className="mini-btn mini-btn--danger"
                        onClick={() => { onClearChats(); setConfirmClear(false); }}
                      >
                        Clear chats
                      </button>
                    </div>
                  </div>
                )}

                {!confirmReset ? (
                  <button
                    type="button"
                    className="data-row-btn data-row-btn--danger"
                    onClick={() => { setConfirmReset(true); setConfirmClear(false); }}
                  >
                    <span className="data-row-icon"><RotateCcw size={16} /></span>
                    <span>
                      Reset keys and settings
                      <span className="data-row-sub">Removes saved keys, instructions and theme. Chats stay.</span>
                    </span>
                  </button>
                ) : (
                  <div className="confirm-inline" role="alertdialog" aria-label="Confirm resetting settings">
                    <AlertTriangle size={16} />
                    <span>Remove all saved keys and reset every setting to default?</span>
                    <div className="confirm-actions">
                      <button type="button" className="mini-btn" onClick={() => setConfirmReset(false)}>Cancel</button>
                      <button
                        type="button"
                        className="mini-btn mini-btn--danger"
                        onClick={() => { onResetSettings(); setConfirmReset(false); }}
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>

            <footer className="about-footer">
              <div className="about-brand">
                <Logo size={28} />
                <span className="about-name">Kora</span>
                <span className="badge badge--soft">v{config?.version || '1.0.0'}</span>
              </div>
              <p>
                Free forever. No paid catalog, no account, no card. Built as a mobile-first alternative to self-hosted
                LLM routers.
              </p>
              <p className="about-warning">
                <ShieldCheck size={13} /> Free gateways are best-effort and may log prompts. Do not share sensitive
                data with free models.
              </p>
              <p className="about-links">
                <a href="/welcome">About Kora</a>
                <span aria-hidden="true">·</span>
                <a href="/privacy">Privacy</a>
                <span aria-hidden="true">·</span>
                <a href="/license">MIT license</a>
              </p>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
