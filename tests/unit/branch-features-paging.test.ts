import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../src/actions/dataset';
import { runAction } from '../../src/actions/registry';
import { fetchBranchFeatures, fetchBranchFeaturesAt } from '../../src/lib/branchFeatures';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { DATASET, MAIN_BRANCH } from './stubs/fakePtolemy';

const PTOLEMY_MAX_PAGE = 10_000;
const POINT_WKB = [...Buffer.from('0101000000000000000000f03f0000000000000040', 'hex')];

const idOf = (index: number) => String(index).padStart(8, '0');

function readPage(parameters: URLSearchParams, featureCount: number) {
  const limit = Math.min(Number(parameters.get('limit')), PTOLEMY_MAX_PAGE);
  const cursor = parameters.get('cursor');
  const start = cursor === null ? Number(parameters.get('offset') ?? 0) : Number(cursor) + 1;
  const length = Math.max(0, Math.min(limit, featureCount - start));
  return Array.from({ length }, (_, i) => ({
    id: idOf(start + i),
    geometry_wkb: POINT_WKB,
    properties: {},
  }));
}

function serveBranch(featureCount: number) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = new URL(input, 'http://viewer.test');
      const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
      if (url.pathname.endsWith('/datasets')) return answer([DATASET]);
      if (url.pathname.endsWith('/branches')) return answer([MAIN_BRANCH]);
      if (url.pathname.endsWith('/metadata')) return answer({ attribution: null });
      if (url.pathname.endsWith(`/branches/${MAIN_BRANCH.id}`)) return answer({ dataset_id: DATASET.id });
      return answer({ features: readPage(url.searchParams, featureCount) });
    }),
  );
}

beforeEach(() => {
  useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [], generation: 0 });
  useAppStore.setState({ layers: [] });
});

afterEach(() => vi.unstubAllGlobals());

describe('reading a branch with more features than one page', () => {
  it.each([
    ['at the head', () => fetchBranchFeatures('b-main')],
    ['at a past moment', () => fetchBranchFeaturesAt('b-main', '2026-08-01T09:00:00Z')],
  ])('reads every feature once %s', async (_when, read) => {
    serveBranch(12_345);

    const { features, isTruncated } = await read();

    expect(features).toHaveLength(12_345);
    expect(new Set(features.map((feature) => feature.id)).size).toBe(12_345);
    expect(isTruncated).toBe(false);
  });

  it('stops at 50,000 and reports it only when the branch has more', async () => {
    serveBranch(50_000);
    expect((await fetchBranchFeatures('b-main')).isTruncated).toBe(false);

    serveBranch(50_001);
    const { features, isTruncated } = await fetchBranchFeatures('b-main');
    expect(features).toHaveLength(50_000);
    expect(isTruncated).toBe(true);
  });

  it('says in the chat that a branch was drawn in part', async () => {
    serveBranch(50_001);

    const { text } = await runAction('dataset.draw_branch', { dataset: DATASET.name });

    expect(text).toBe(
      'Drew 50000 features from main of twin-assets. ' +
        'The branch has over 50,000 features, and only 50,000 of them are loaded.',
    );
  });
});
