import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { keyedProviders, makeCustomSource, providerMap } from '../catalog';
import type { CustomEndpoint, KeyStatus, ProviderHealth, Settings } from '../types';
import { cx, formatLatency, formatRelativeTime, isPublicHttpsUrl } from '../lib/utils';
import { getStatus } from '../lib/api';
import { ProviderMark } from './ProviderMark';

function Switch({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cx('switch', checked && 'switch--on')}
      onClick={onChange}
    >
      <span className="switch-knob" />
    </button>
  );
}

function keyReady(providerId: string, keyless: boolean, keys: Record<string, string>): boolean {
  return keyless || Boolean(keys[providerId]?.trim());
}

function customLooksValid(custom: CustomEndpoint | null): boolean {
  if (!custom) return false;
  return Boolean(custom.model.trim()) && isPublicHttpsUrl(custom.baseUrl);
}

const EMPTY_CUSTOM_FORM: CustomEndpoint = { name: '', baseUrl: '', model: '', apiKey: '', enabled: true, vision: false };

function SourceHealthCard() {
  const [health, setHealth] = useState<ProviderHealth[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async (quiet: boolean) => {
      if (!quiet) setLoading(true);
      try {
        const list = await getStatus();
        if (!alive) return;
        setHealth(list);
        setError(false);
        setUpdatedAt(Date.now());
      } catch {
        if (alive) setError(true);
      } finally {
        if (alive && !quiet) setLoading(false);
      }
    };
    void load(false);
    const timer = window.setInterval(() => { void load(true); }, 25_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [refreshKey]);

  return (
    <section className="card source-health-card" aria-label="Source health">
      <div className="source-health-head">
        <div>
          <h3 className="mini-card-title">Source health</h3>
          <p className="source-health-sub">Live from this relay. Green means ready.</p>
        </div>
        <button
          type="button"
          className="source-health-refresh"
          onClick={() => setRefreshKey((value) => value + 1)}
          aria-label="Refresh source health"
          title="Refresh source health"
        >
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </div>
      {error && health.length === 0 ? (
        <p className="source-health-note"><AlertTriangle size={14} /> Could not read source health. Try refresh.</p>
      ) : (
        <div className="source-health-list">
          {health.map((item) => {
            const cooling = item.cooldownLeft > 0;
            const detail = cooling
              ? `Cooling down · ${item.cooldownLeft}s left`
              : item.lastOk
                ? `Ready · last reply ${formatLatency(item.lastMs || undefined) || 'recently'}`
                : 'Ready · waiting for a first request';
            return (
              <div className="source-health-row" key={item.id}>
                <span className={cx('status-dot', cooling ? 'status-dot--off' : 'status-dot--on')} aria-hidden="true" />
                <div className="source-health-info">
                  <strong>{item.name}</strong>
                  <span>{detail}</span>
                </div>
                <span className="source-health-time">
                  {item.lastOk ? `answered ${formatRelativeTime(item.lastOk)}` : cooling ? `${item.cooldownLeft}s` : 'new'}
                </span>
              </div>
            );
          })}
          {!health.length && !loading ? <p className="source-health-note">No keyless sources to show.</p> : null}
          {loading && !health.length ? (
            <div className="source-health-note"><span className="spinner" aria-hidden="true" /> Checking sources…</div>
          ) : null}
        </div>
      )}
      {updatedAt ? (
        <p className="source-health-updated">Updated {formatRelativeTime(updatedAt)}. Refreshes while this page is open.</p>
      ) : null}
    </section>
  );
}

export function PoolPage({
  settings,
  keys,
  keyStatus,
  focusProviderId,
  onFocusHandled,
  onToggle,
  onMove,
  onSaveKey,
  onRefreshModels,
  onRemoveKey,
  onSaveCustom,
  onRemoveCustom,
  onToggleCustom,
}: {
  settings: Settings;
  keys: Record<string, string>;
  keyStatus: Record<string, KeyStatus>;
  focusProviderId: string | null;
  onFocusHandled: () => void;
  onToggle: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onSaveKey: (providerId: string, rawKey: string) => void | Promise<void>;
  onRefreshModels: (providerId: string) => void | Promise<void>;
  onRemoveKey: (providerId: string) => void;
  onSaveCustom: (custom: CustomEndpoint) => void | Promise<void>;
  onRemoveCustom: () => void;
  onToggleCustom: (enabled: boolean) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const provider of keyedProviders) initial[provider.id] = keys[provider.id] || '';
    return initial;
  });
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [customForm, setCustomForm] = useState<CustomEndpoint>(() => (settings.custom ? { ...settings.custom, vision: settings.custom.vision === true } : { ...EMPTY_CUSTOM_FORM }));

  const onFocusHandledRef = useRef(onFocusHandled);
  onFocusHandledRef.current = onFocusHandled;

  // Clear drafts when keys are removed or everything is reset.
  useEffect(() => {
    setDrafts((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const provider of keyedProviders) {
        if (!keys[provider.id] && next[provider.id]) {
          next[provider.id] = '';
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [keys]);

  useEffect(() => {
    setCustomForm(settings.custom ? { ...settings.custom, vision: settings.custom.vision === true } : { ...EMPTY_CUSTOM_FORM });
  }, [settings.custom]);

  useEffect(() => {
    if (!focusProviderId) return;
    const targetId = focusProviderId === 'custom' ? 'pool-custom' : `key-card-${focusProviderId}`;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('pool-focus');
        window.setTimeout(() => el.classList.remove('pool-focus'), 2400);
      }
      onFocusHandledRef.current();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusProviderId]);

  const orderProviders = settings.order.map((id) => providerMap[id]).filter(Boolean);
  const readyBuiltIn = orderProviders.filter((provider) => keyReady(provider.id, provider.keyless, keys) && settings.enabled[provider.id] !== false);
  const customSaved = settings.custom;
  const customValid = customLooksValid(customSaved);
  const customOn = Boolean(customSaved?.enabled && customValid);
  const readyCount = readyBuiltIn.length + (customOn ? 1 : 0);
  const readySources = [
    ...readyBuiltIn.map((provider) => ({ id: provider.id, name: provider.name, mark: provider.mark, accent: provider.accent })),
    ...(customOn && customSaved ? [makeCustomSource(customSaved.name)] : []),
  ];

  const customStatus = keyStatus.custom;
  const customTesting = customStatus?.status === 'testing';
  const customSource = makeCustomSource(customForm.name || customSaved?.name || 'Custom endpoint');
  const customCanSave = Boolean(customForm.baseUrl.trim() && customForm.model.trim()) && !customTesting;

  const saveCustom = () => {
    if (!customCanSave) return;
    void onSaveCustom({
      name: customForm.name.trim() || 'Custom endpoint',
      baseUrl: customForm.baseUrl.trim(),
      model: customForm.model.trim(),
      apiKey: customForm.apiKey.trim(),
      enabled: true,
      vision: customForm.vision === true,
    });
  };

  return (
    <div className="page-scroll">
      <div className="page page--pool">
        <header className="page-head">
          <span className="page-eyebrow"><KeyRound size={13} /> Your setup</span>
          <h1 className="page-title">Your free pool, <em>your rules.</em></h1>
          <p className="page-lede">
            Turn sources on or off, choose the order Auto tries them, and add optional free keys. Everything on this
            page stays in this browser.
          </p>
        </header>

        <div className="pool-top">
          <section className="card order-card" aria-label="Auto routing order">
            <div className="order-head">
              <div>
                <h2 className="order-title">Routing order</h2>
                <p className="order-sub">Auto tries these from top to bottom until one answers.</p>
              </div>
              <span className="badge badge--soft">{readyCount} ready</span>
            </div>

            <div className="order-list">
              {orderProviders.map((provider, index) => {
                const usable = keyReady(provider.id, provider.keyless, keys);
                const on = usable && settings.enabled[provider.id] !== false;
                const meta = !usable
                  ? 'No key yet · skipped by Auto'
                  : !on
                    ? 'Off · skipped by Auto'
                    : provider.keyless
                      ? `Ready · no key · ${provider.limitShort}`
                      : `Key saved · ${provider.limitShort}`;
                return (
                  <div className="order-row" key={provider.id}>
                    <span className="order-num">{index + 1}</span>
                    <ProviderMark provider={provider} size={34} />
                    <div className="order-info">
                      <div className="order-name">
                        <span className="order-name-text">{provider.name}</span>
                        {provider.keyless ? <span className="order-tag">No key</span> : null}
                      </div>
                      <div className="order-meta">
                        <span className={cx('status-dot', on ? 'status-dot--on' : usable ? 'status-dot--off' : 'status-dot--none')} />
                        <span>{meta}</span>
                      </div>
                    </div>
                    <div className="order-actions">
                      <button
                        type="button"
                        className="move-btn"
                        onClick={() => onMove(provider.id, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${provider.name} up`}
                        title="Move up"
                      >
                        <ChevronUp size={16} />
                      </button>
                      <button
                        type="button"
                        className="move-btn"
                        onClick={() => onMove(provider.id, 1)}
                        disabled={index === orderProviders.length - 1}
                        aria-label={`Move ${provider.name} down`}
                        title="Move down"
                      >
                        <ChevronDown size={16} />
                      </button>
                      <Switch
                        checked={on}
                        disabled={!usable}
                        onChange={() => onToggle(provider.id)}
                        label={`${on ? 'Turn off' : 'Turn on'} ${provider.name}`}
                      />
                    </div>
                  </div>
                );
              })}

              {customSaved ? (
                <div className="order-row order-row--custom">
                  <span className="order-num">{orderProviders.length + 1}</span>
                  <ProviderMark provider={customSource} size={34} />
                  <div className="order-info">
                    <div className="order-name">
                      <span className="order-name-text">Custom endpoint</span>
                      <span className="order-tag order-tag--custom">Yours</span>
                    </div>
                    <div className="order-meta">
                      <span className={cx('status-dot', customOn ? 'status-dot--on' : 'status-dot--off')} />
                      <span>{customOn ? `${customSaved.model} · tried last` : 'Off · skipped by Auto'}</span>
                    </div>
                  </div>
                  <div className="order-actions">
                    <Switch
                      checked={customOn}
                      disabled={!customValid}
                      onChange={() => onToggleCustom(!customSaved.enabled)}
                      label={`${customOn ? 'Turn off' : 'Turn on'} custom endpoint`}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          <div className="pool-side">
            <section className="pool-summary" aria-label="Pool summary">
              <div className="pool-summary-glow" aria-hidden="true" />
              <div className="pool-summary-top">
                <span className="pool-summary-eyebrow">Ready for Auto</span>
                <Sparkles size={18} />
              </div>
              <div className="pool-summary-number">
                {readyCount} <span>{readyCount === 1 ? 'source' : 'sources'}</span>
              </div>
              <div className="pool-summary-marks">
                {readySources.slice(0, 6).map((source) => (
                  <ProviderMark key={source.id} provider={source} size={28} />
                ))}
                {readySources.length === 0 ? <span className="pool-summary-empty">Nothing on yet</span> : null}
              </div>
              <p>Kora tries these in order and moves on the moment one is busy or limited.</p>
              <div className="pool-summary-pill">
                <span className="live-dot" /> No signup. No card.
              </div>
            </section>

            <SourceHealthCard />

            <section className="card how-card">
              <h3 className="mini-card-title">How Auto works</h3>
              <div className="how-step">
                <span className="how-num">1</span>
                <span>Tries the first ready source in your order.</span>
              </div>
              <div className="how-step">
                <span className="how-num">2</span>
                <span>Moves on automatically if a source is limited or down.</span>
              </div>
              <div className="how-step">
                <span className="how-num">3</span>
                <span>Shows the exact model that answered, every time.</span>
              </div>
              <div className="how-step">
                <span className="how-num">4</span>
                <span>Tries the source that just answered first next time.</span>
              </div>
            </section>

            <section className="card privacy-card">
              <span className="privacy-icon"><ShieldCheck size={19} /></span>
              <div>
                <h3 className="mini-card-title">Local-first, by design</h3>
                <p>
                  Chats live in this browser. Keys stay on this device and pass through a stateless relay only when
                  you send a message. Nothing is saved on our server unless you choose to share a page.
                </p>
              </div>
            </section>
          </div>
        </div>

        <section className="keys-section" aria-label="Optional free keys">
          <div className="section-heading-row">
            <div>
              <h2 className="section-heading">
                Add free keys <span className="heading-optional">optional</span>
              </h2>
              <p className="section-note">Unlock extra daily requests. Keys are saved only on this device.</p>
            </div>
          </div>

          <div className="key-grid">
            {keyedProviders.map((provider) => {
              const savedKey = keys[provider.id]?.trim();
              const hasSaved = Boolean(savedKey);
              const status = keyStatus[provider.id];
              const testing = status?.status === 'testing';
              const draft = drafts[provider.id] ?? '';
              const revealed = Boolean(showKey[provider.id]);
              return (
                <article
                  className={cx('key-card', 'card')}
                  id={`key-card-${provider.id}`}
                  key={provider.id}
                >
                  <div className="key-card-head">
                    <ProviderMark provider={provider} size={40} />
                    <div className="key-card-title">
                      <h3>{provider.name}</h3>
                      <p>{provider.limit}</p>
                    </div>
                    <span className={cx('badge', hasSaved ? 'badge--green' : 'badge--soft')}>
                      {hasSaved ? 'Key saved' : 'Optional'}
                    </span>
                  </div>

                  <p className="key-card-desc">{provider.keyHelp}</p>
                  <div className="key-card-links">
                    {provider.signupUrl ? (
                      <a href={provider.signupUrl} target="_blank" rel="noreferrer noopener">
                        Get a free key <ExternalLink size={13} />
                      </a>
                    ) : null}
                  </div>

                  <div className="key-input-wrap">
                    <input
                      type={revealed ? 'text' : 'password'}
                      className="key-input"
                      value={draft}
                      onChange={(event) => setDrafts((previous) => ({ ...previous, [provider.id]: event.target.value }))}
                      placeholder={provider.keyHint || 'Paste your API key'}
                      aria-label={`${provider.name} API key`}
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="key-eye"
                      onClick={() => setShowKey((previous) => ({ ...previous, [provider.id]: !previous[provider.id] }))}
                      aria-label={revealed ? `Hide ${provider.name} key` : `Show ${provider.name} key`}
                      title={revealed ? 'Hide key' : 'Show key'}
                    >
                      {revealed ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>

                  <div className="key-card-actions">
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={testing || !draft.trim()}
                      onClick={() => { void onSaveKey(provider.id, draft); }}
                    >
                      <Check size={14} /> {testing ? 'Testing…' : 'Save & test'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={testing || !hasSaved}
                      onClick={() => { void onRefreshModels(provider.id); }}
                    >
                      <RefreshCw size={14} /> Refresh models
                    </button>
                    {hasSaved ? (
                      <button
                        type="button"
                        className="link-danger"
                        onClick={() => onRemoveKey(provider.id)}
                        disabled={testing}
                      >
                        <Trash2 size={13} /> Remove
                      </button>
                    ) : null}
                  </div>

                  {status ? (
                    <div
                      className={cx(
                        'key-status',
                        status.status === 'ok' && 'key-status--ok',
                        status.status === 'error' && 'key-status--error',
                      )}
                      role="status"
                    >
                      {status.status === 'testing' ? (
                        <span className="spinner" aria-hidden="true" />
                      ) : status.status === 'ok' ? (
                        <CheckCircle2 size={15} />
                      ) : (
                        <AlertTriangle size={15} />
                      )}
                      <span>{status.message}</span>
                    </div>
                  ) : hasSaved ? (
                    <div className="key-status key-status--idle">
                      <CheckCircle2 size={15} />
                      <span>Saved on this device. Run a test to confirm it works.</span>
                    </div>
                  ) : (
                    <div className="key-status key-status--idle">
                      <Info size={15} />
                      <span>No key yet. Auto skips this source until you add one.</span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        <section className="card custom-card" id="pool-custom" aria-label="Custom endpoint">
          <div className="custom-head">
            <div className="custom-head-main">
              <ProviderMark provider={customSource} size={42} />
              <div>
                <div className="custom-title-line">
                  <h2>Custom endpoint</h2>
                  {customSaved ? (
                    <span className={cx('badge', customOn ? 'badge--green' : 'badge--soft')}>
                      {customOn ? 'On · tried last' : 'Paused'}
                    </span>
                  ) : (
                    <span className="badge badge--soft">Optional</span>
                  )}
                </div>
                <p>
                  Connect any OpenAI-compatible API with a public HTTPS URL: a hosted endpoint, or your own server
                  behind an HTTPS tunnel. Tried after built-in sources in Auto.
                </p>
              </div>
            </div>
          </div>

          <div className="field custom-base-field">
            <label htmlFor="custom-base-url">Base URL</label>
            <input
              id="custom-base-url"
              type="url"
              inputMode="url"
              value={customForm.baseUrl}
              onChange={(event) => setCustomForm((previous) => ({ ...previous, baseUrl: event.target.value }))}
              placeholder="https://api.example.com/v1"
              autoComplete="off"
              spellCheck={false}
            />
          </div>

          <div className="custom-grid">
            <div className="field">
              <label htmlFor="custom-name">Display name</label>
              <input
                id="custom-name"
                type="text"
                value={customForm.name}
                onChange={(event) => setCustomForm((previous) => ({ ...previous, name: event.target.value }))}
                placeholder="My endpoint"
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="custom-model">Model ID</label>
              <input
                id="custom-model"
                type="text"
                value={customForm.model}
                onChange={(event) => setCustomForm((previous) => ({ ...previous, model: event.target.value }))}
                placeholder="llama-3.1-8b"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div className="field">
              <label htmlFor="custom-key">API key <span>optional</span></label>
              <input
                id="custom-key"
                type="password"
                value={customForm.apiKey}
                onChange={(event) => setCustomForm((previous) => ({ ...previous, apiKey: event.target.value }))}
                placeholder="Only if required"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </div>

          <label className="vision-check">
            <input
              type="checkbox"
              checked={customForm.vision === true}
              onChange={(event) => setCustomForm((previous) => ({ ...previous, vision: event.target.checked }))}
            />
            <span>
              <strong>This endpoint can read images</strong>
              <small>Turn this on only if your model accepts image input.</small>
            </span>
          </label>

          <div className="key-card-actions custom-actions">
            <button type="button" className="btn btn--primary btn--sm" disabled={!customCanSave} onClick={saveCustom}>
              <Check size={14} /> {customTesting ? 'Testing…' : 'Save & test'}
            </button>
            {customSaved ? (
              <button type="button" className="link-danger" onClick={onRemoveCustom} disabled={customTesting}>
                <Trash2 size={13} /> Remove endpoint
              </button>
            ) : null}
          </div>

          {customStatus ? (
            <div
              className={cx(
                'key-status',
                customStatus.status === 'ok' && 'key-status--ok',
                customStatus.status === 'error' && 'key-status--error',
              )}
              role="status"
            >
              {customStatus.status === 'testing' ? (
                <span className="spinner" aria-hidden="true" />
              ) : customStatus.status === 'ok' ? (
                <CheckCircle2 size={15} />
              ) : (
                <AlertTriangle size={15} />
              )}
              <span>{customStatus.message}</span>
            </div>
          ) : customSaved ? (
            <div className="key-status key-status--idle">
              <CheckCircle2 size={15} />
              <span>Saved on this device. Use the switch above to pause it without removing it.</span>
            </div>
          ) : (
            <div className="key-status key-status--idle">
              <Lock size={15} />
              <span>Your endpoint URL and key are only sent through the relay when you use it.</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
