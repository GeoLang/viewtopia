import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { createElement } from 'react';
import type { PluginContext } from '../../src/plugins/sdk';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

// vite fixes the key at build time, so each test loads the modules after setting it
beforeEach(() => vi.resetModules());
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const loadBasemaps = () => import('../../src/hooks/basemapTiles');

async function renderCatalog() {
  const { default: plugin } = await import('../../src/plugins/basemap-catalog');
  const ctx = { settings: { get: () => '' } } as unknown as PluginContext;
  if (!plugin.Panel) throw new Error('the catalog has no panel');
  render(createElement(MantineProvider, null, createElement(plugin.Panel, { ctx })));
}

describe('with a carto key', () => {
  beforeEach(() => vi.stubEnv('VITE_CARTO_API_KEY', 'abc123'));

  it('draws carto for the vector styles where only rasters work', async () => {
    const { rasterTiles } = await loadBasemaps();
    expect(rasterTiles('dark')?.url).toBe(
      'https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png?key=abc123',
    );
    expect(rasterTiles('positron')?.url).toContain('/light_all/');
  });

  it('lists the carto entries in the catalog', async () => {
    await renderCatalog();
    expect(screen.getByText('Carto Dark Matter')).toBeInTheDocument();
  });
});

describe('without a carto key', () => {
  beforeEach(() => vi.stubEnv('VITE_CARTO_API_KEY', ''));

  it('draws openstreetmap for every vector style, the default included', async () => {
    const { BASEMAP_OPTIONS, BASEMAP_TILES, DEFAULT_BASEMAP, rasterTiles } = await loadBasemaps();
    const vectorBasemaps = BASEMAP_OPTIONS.filter(({ kind }) => kind === 'vector');
    expect(vectorBasemaps.map(({ value }) => value)).toContain(DEFAULT_BASEMAP);
    for (const { value } of vectorBasemaps) expect(rasterTiles(value)).toEqual(BASEMAP_TILES.osm);
  });

  it('leaves the carto entries out of the catalog', async () => {
    await renderCatalog();
    expect(screen.getByText('OpenStreetMap')).toBeInTheDocument();
    expect(screen.queryByText(/Carto/)).toBeNull();
  });
});
