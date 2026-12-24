import { readFileSync } from 'node:fs';

const raw = readFileSync(new URL('../shared/catalog.json', import.meta.url), 'utf8');

export const CATALOG = JSON.parse(raw);
export const PROVIDERS = CATALOG.providers;
export const PROVIDER_MAP = new Map(PROVIDERS.map((provider) => [provider.id, provider]));
export const DEFAULT_ORDER = CATALOG.defaultOrder;
export const KEYLESS_IDS = PROVIDERS.filter((provider) => provider.keyless).map((provider) => provider.id);
export const MODEL_COUNT = PROVIDERS.reduce((total, provider) => total + provider.models.length, 0);
