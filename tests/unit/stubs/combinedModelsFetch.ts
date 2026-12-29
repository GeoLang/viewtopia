import type { CombinedModel } from '../../../src/features/combinedModels/combinedModelsApi';

type Fetch = (path: string, init?: RequestInit) => unknown;

export function fetchWithCombinedModels(items: CombinedModel[], otherRoutes: Fetch): Fetch {
  return (...request) =>
    request[0] === '/tiles/v1/combined-models'
      ? Promise.resolve({ ok: true, status: 200, json: async () => ({ items }) })
      : otherRoutes(...request);
}
