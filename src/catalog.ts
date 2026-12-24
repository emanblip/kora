import raw from '../shared/catalog.json';
import type { Catalog, Model, Provider, SourceLike } from './types';

export const catalog = raw as unknown as Catalog;
export const providers: Provider[] = catalog.providers;
export const providerMap: Record<string, Provider> = Object.fromEntries(
  providers.map((provider) => [provider.id, provider]),
);
export const keylessProviders = providers.filter((provider) => provider.keyless);
export const keyedProviders = providers.filter((provider) => !provider.keyless);
export const keylessModelCount = keylessProviders.reduce((total, provider) => total + provider.models.length, 0);
export const totalStaticModelCount = providers.reduce((total, provider) => total + provider.models.length, 0);

export function makeCustomSource(name: string): SourceLike {
  const clean = name.trim() || 'Custom endpoint';
  return {
    id: 'custom',
    name: clean,
    shortName: clean.length > 16 ? `${clean.slice(0, 15).trimEnd()}…` : clean,
    mark: clean.charAt(0).toUpperCase() || 'C',
    accent: '#2B2620',
  };
}

export function modelsForProvider(provider: Provider, refreshed?: Record<string, Model[]>): Model[] {
  const live = refreshed?.[provider.id];
  if (live && live.length > 0) return live.slice(0, 8);
  return provider.models;
}

export function findModel(
  providerId: string,
  modelId: string,
  refreshed?: Record<string, Model[]>,
): { provider: Provider | null; model: Model | null } {
  const provider = providerMap[providerId] || null;
  if (!provider) return { provider: null, model: null };
  const pools = [refreshed?.[providerId] || [], provider.models];
  for (const pool of pools) {
    const found = pool.find((model) => model.id === modelId);
    if (found) return { provider, model: found };
  }
  return { provider, model: null };
}
