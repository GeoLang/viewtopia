import type { ListedCombinedModel } from '../../../src/features/combinedModels/combinedModelsApi';

type Fetch = (path: string, init?: RequestInit) => unknown;

export function fetchWithCombinedModels(items: ListedCombinedModel[], otherRoutes: Fetch): Fetch {
  return (...request) =>
    request[0].split('?')[0] === '/tiles/v1/combined-models'
      ? Promise.resolve({ ok: true, status: 200, json: async () => ({ items }) })
      : otherRoutes(...request);
}
