import { ArrowRight, ArrowUpRight, Check, Plus, Sparkles } from 'lucide-react';
import { keyedProviders, keylessProviders, makeCustomSource, modelsForProvider, providerMap } from '../catalog';
import type { CustomEndpoint, Model, Provider, Selection } from '../types';
import { cx } from '../lib/utils';
import { ProviderMark } from './ProviderMark';
import { Sheet } from './Sheet';

function ModelGroup({
  provider,
  models,
  selection,
  onPick,
  badge,
}: {
  provider: Pick<Provider, 'id' | 'name' | 'mark' | 'accent'>;
  models: Model[];
  selection: Selection;
  onPick: (selection: Selection) => void;
  badge: string;
}) {
  return (
    <div className="pick-group">
      <div className="pick-group-head">
        <ProviderMark provider={provider} size={24} />
        <span className="pick-group-name">{provider.name}</span>
        <span className="badge badge--soft">{badge}</span>
      </div>
      {models.map((model) => {
        const active = selection.mode === 'pinned'
          && selection.providerId === provider.id
          && selection.modelId === model.id;
        return (
          <button
            key={model.id}
            type="button"
            className={cx('pick-row pick-row--model', active && 'pick-row--active')}
            onClick={() => onPick({
              mode: 'pinned',
              providerId: provider.id,
              modelId: model.id,
              modelName: model.name,
            })}
          >
            <span className="pick-body">
              <span className="pick-title">
                {model.name}
                {model.vision ? <span className="context-tag context-tag--vision">Images</span> : null}
                {model.context ? <span className="context-tag">{model.context}</span> : null}
              </span>
              <span className="pick-desc">{model.desc}</span>
            </span>
            <span className="pick-check"><Check size={14} /></span>
          </button>
        );
      })}
    </div>
  );
}

export function ModelPicker({
  open,
  onClose,
  selection,
  onSelect,
  keys,
  custom,
  customModels,
  readyOrder,
  onGoPool,
}: {
  open: boolean;
  onClose: () => void;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  keys: Record<string, string>;
  custom: CustomEndpoint | null;
  customModels: Record<string, Model[]>;
  readyOrder: string[];
  onGoPool: (providerId?: string) => void;
}) {
  const pick = (next: Selection) => {
    onSelect(next);
    onClose();
  };

  const customSource = makeCustomSource(custom?.name || 'Custom endpoint');
  const customReady = Boolean(custom?.enabled && custom.baseUrl.trim() && custom.model.trim());

  return (
    <Sheet open={open} onClose={onClose} title="Choose a model" subtitle="Auto switches sources when one is busy.">
      <button
        type="button"
        className={cx('pick-row pick-row--auto', selection.mode === 'auto' && 'pick-row--active')}
        onClick={() => pick({ mode: 'auto' })}
      >
        <span className="pick-icon"><Sparkles size={19} /></span>
        <span className="pick-body">
          <span className="pick-title">
            Auto <span className="badge badge--accent">Recommended</span>
          </span>
          <span className="pick-desc">Best available free source, with automatic failover. Images use an image-capable model automatically.</span>
          {readyOrder.length > 0 ? (
            <span className="pick-order">
              {readyOrder.map((id) => (id === 'custom' ? (custom?.name || 'Custom') : (providerMap[id]?.shortName || id))).join(' → ')}
            </span>
          ) : (
            <span className="pick-order pick-order--empty">No sources are ready. Turn one on or add a key in Pool.</span>
          )}
        </span>
        <span className="pick-check"><Check size={14} /></span>
      </button>

      <div className="section-label">No key needed</div>
      {keylessProviders.map((provider) => (
        <ModelGroup
          key={provider.id}
          provider={provider}
          models={modelsForProvider(provider, customModels)}
          selection={selection}
          onPick={pick}
          badge={provider.limitShort}
        />
      ))}

      <div className="section-label">More with a free key</div>
      {keyedProviders.map((provider) => {
        const hasKey = Boolean(keys[provider.id]?.trim());
        if (!hasKey) {
          return (
            <button
              key={provider.id}
              type="button"
              className="pick-add-row"
              onClick={() => onGoPool(provider.id)}
            >
              <ProviderMark provider={provider} size={34} />
              <span className="pick-body">
                <span className="pick-title">{provider.name}</span>
                <span className="pick-desc">{provider.description}</span>
              </span>
              <span className="pick-add-cta">Add free key <ArrowRight size={14} /></span>
            </button>
          );
        }
        return (
          <ModelGroup
            key={provider.id}
            provider={provider}
            models={modelsForProvider(provider, customModels)}
            selection={selection}
            onPick={pick}
            badge="Key saved"
          />
        );
      })}

      <div className="section-label">Custom endpoint</div>
      {customReady && custom ? (
        <ModelGroup
          provider={customSource}
          models={[{ id: custom.model, name: custom.model, desc: 'Your OpenAI-compatible endpoint', context: null, vision: custom.vision === true }]}
          selection={selection}
          onPick={pick}
          badge="Connected by you"
        />
      ) : (
        <button type="button" className="pick-add-row" onClick={() => onGoPool('custom')}>
          <span className="pick-icon pick-icon--dashed"><Plus size={18} /></span>
          <span className="pick-body">
            <span className="pick-title">Bring your own endpoint</span>
            <span className="pick-desc">Connect any OpenAI-compatible API with a public HTTPS URL.</span>
          </span>
          <span className="pick-add-cta">Set up <ArrowRight size={14} /></span>
        </button>
      )}

      <div className="sheet-foot-link">
        <button type="button" onClick={() => onGoPool()}>
          Manage sources in Pool <ArrowUpRight size={14} />
        </button>
      </div>
    </Sheet>
  );
}
