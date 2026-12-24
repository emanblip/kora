import { useMemo, useState } from 'react';
import { ArrowRight, ExternalLink, KeyRound, Sparkles, Zap } from 'lucide-react';
import {
  keyedProviders,
  keylessModelCount,
  keylessProviders,
  modelsForProvider,
  totalStaticModelCount,
} from '../catalog';
import type { Model, Provider } from '../types';
import { cx } from '../lib/utils';
import { ProviderMark } from './ProviderMark';

type Filter = 'all' | 'keyless' | 'keyed';

export function ModelsPage({
  providers,
  keys,
  customModels,
  onTryModel,
  onGoPool,
}: {
  providers: Provider[];
  keys: Record<string, string>;
  customModels: Record<string, Model[]>;
  onTryModel: (providerId: string, modelId: string, modelName: string) => void;
  onGoPool: (providerId?: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');

  const ordered = useMemo(() => {
    const keyless = providers.filter((provider) => provider.keyless);
    const keyed = providers.filter((provider) => !provider.keyless);
    return { keyless, keyed };
  }, [providers]);

  const shown = filter === 'all'
    ? [...ordered.keyless, ...ordered.keyed]
    : filter === 'keyless'
      ? ordered.keyless
      : ordered.keyed;

  const counts = {
    all: providers.length,
    keyless: keylessProviders.length,
    keyed: keyedProviders.length,
  };

  return (
    <div className="page-scroll">
      <div className="page page--models">
        <header className="page-head">
          <span className="page-eyebrow"><Sparkles size={13} /> Model pool</span>
          <h1 className="page-title">Every model. <em>Zero dollars.</em></h1>
          <p className="page-lede">
            Four sources work the moment you open Kora. Add an optional free key from Groq, Google AI Studio, or another
            provider when you want even more headroom. Models marked “Reads images” can open screenshots and pictures.
          </p>
        </header>

        <div className="stats-row">
          <div className="stat-card">
            <div className="stat-num">{keylessProviders.length}</div>
            <div className="stat-label">sources with no key needed</div>
          </div>
          <div className="stat-card">
            <div className="stat-num">{keylessModelCount}</div>
            <div className="stat-label">models ready to chat right now</div>
          </div>
          <div className="stat-card stat-card--accent">
            <div className="stat-num"><em>$0</em></div>
            <div className="stat-label">no card, no trial, no catch</div>
          </div>
        </div>

        <div className="chip-row" role="group" aria-label="Filter providers">
          {([
            { id: 'all' as Filter, label: 'All sources' },
            { id: 'keyless' as Filter, label: 'No key needed' },
            { id: 'keyed' as Filter, label: 'With a free key' },
          ]).map((item) => (
            <button
              key={item.id}
              type="button"
              className={cx('chip', filter === item.id && 'chip--active')}
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
              <span className="chip-count">{counts[item.id]}</span>
            </button>
          ))}
        </div>

        <div className="provider-list">
          {shown.map((provider) => {
            const hasKey = Boolean(keys[provider.id]?.trim());
            const usable = provider.keyless || hasKey;
            const models = modelsForProvider(provider, customModels);
            const live = Boolean(customModels[provider.id]?.length);
            return (
              <article className="card provider-card" key={provider.id} id={`provider-${provider.id}`}>
                <header className="provider-head">
                  <div className="provider-head-main">
                    <ProviderMark provider={provider} size={42} />
                    <div className="provider-head-text">
                      <div className="provider-title-line">
                        <h2 className="provider-title">{provider.name}</h2>
                        {provider.keyless ? (
                          <span className="badge badge--green"><span className="live-dot" /> No key needed</span>
                        ) : hasKey ? (
                          <span className="badge badge--green"><span className="live-dot" /> Key saved</span>
                        ) : (
                          <span className="badge badge--soft">Optional free key</span>
                        )}
                      </div>
                      <p className="provider-desc">{provider.description}</p>
                      <div className="provider-limit"><Zap size={13} /> {provider.limit}</div>
                    </div>
                  </div>
                  {!provider.keyless && provider.signupUrl ? (
                    <a
                      className="provider-link"
                      href={provider.signupUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      Get free key <ExternalLink size={13} />
                    </a>
                  ) : null}
                </header>

                <div className="provider-models">
                  {models.map((model) => (
                    <div className="model-row" key={model.id}>
                      <div className="model-info">
                        <div className="model-name-line">
                          <span className="model-name">{model.name}</span>
                          {model.vision ? <span className="context-tag context-tag--vision">Reads images</span> : null}
                          {model.context ? <span className="context-tag">{model.context}</span> : null}
                        </div>
                        <div className="model-desc">{model.desc}</div>
                      </div>
                      {usable ? (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm model-action"
                          onClick={() => onTryModel(provider.id, model.id, model.name)}
                        >
                          Chat <ArrowRight size={14} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn--accent btn--sm model-action"
                          onClick={() => onGoPool(provider.id)}
                        >
                          <KeyRound size={14} /> Add key
                        </button>
                      )}
                    </div>
                  ))}
                  {live && provider.refreshable ? (
                    <div className="provider-note">
                      <span className="live-dot" />
                      <span>Showing live models from your account.</span>
                      <button type="button" onClick={() => onGoPool(provider.id)}>Refresh in Pool</button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>

        <section className="cta-band">
          <div className="cta-copy">
            <span className="cta-eyebrow">More free headroom</span>
            <h2>Add a free key.<br />Keep the same calm chat.</h2>
            <p>
              Groq, Google AI Studio, OpenRouter and others add extra daily requests. Keys stay in this browser and
              never touch our database.
            </p>
          </div>
          <button type="button" className="btn btn--lime" onClick={() => onGoPool()}>
            <KeyRound size={16} /> Open Pool
          </button>
          <Sparkles className="cta-spark" size={150} strokeWidth={0.9} aria-hidden="true" />
        </section>

        <p className="models-footnote">
          {totalStaticModelCount} curated models across {providers.length} sources. Free limits can change without
          notice. Kora detects busy sources and moves to the next one automatically.
        </p>
      </div>
    </div>
  );
}
