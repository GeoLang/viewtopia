import { useEffect } from 'react';
import { create } from 'zustand';
import type { RasterOpSummary } from './rasterOps';

const RESULT_TILES = /^(\/tiles\/v1\/assets\/[^/]+\/imagery\/)\{z\}\/\{x\}\/\{y\}\.png(\?.*)?$/;
const RESULT_FEATURES = /^(\/tiles\/v1\/assets\/[^/]+\/documents\/)doc\.geojson(\?.*)?$/;

// tiletopia opens both files with the key in their address
async function readSummary(resultUrl: string): Promise<RasterOpSummary | null> {
  const [, tiles, tilesQuery = ''] = RESULT_TILES.exec(resultUrl) ?? [];
  if (tiles) {
    const response = await fetch(`${tiles}tilejson.json${tilesQuery}`);
    return response.ok ? ((await response.json()).summary ?? null) : null;
  }
  const [, documents, query = ''] = RESULT_FEATURES.exec(resultUrl) ?? [];
  if (!documents) return null;
  const response = await fetch(`${documents}summary.json${query}`);
  return response.ok ? response.json() : null;
}

type Summaries = Record<string, RasterOpSummary | null>;

// by address. One is missing until its answer is there, and null when the layer has no summary
const useSummaryStore = create<Summaries>(() => ({}));
const requested = new Set<string>();

async function requestSummary(resultUrl: string): Promise<void> {
  if (requested.has(resultUrl)) return;
  requested.add(resultUrl);
  // fetch rejects when the server is not reached
  const summary = await readSummary(resultUrl).catch(() => {
    requested.delete(resultUrl);
    return null;
  });
  useSummaryStore.setState({ [resultUrl]: summary });
}

export function useResultSummaries(resultUrls: string[]): Summaries {
  const addresses = resultUrls.join('\n');
  useEffect(() => {
    for (const url of addresses.split('\n').filter(Boolean)) void requestSummary(url);
  }, [addresses]);
  return useSummaryStore();
}
