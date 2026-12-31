import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { DatasetAttributions } from '../../src/features/attribution/DatasetAttributions';
import { mapImageDataUrl } from '../../src/features/printLayout/imageExport';
import { buildPdfPages } from '../../src/features/printLayout/build';
import type { MapCapture } from '../../src/features/printLayout/capture';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useAppStore, type Renderer } from '../../src/store/app';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { VIEWER_PANE, useSplitViewStore } from '../../src/store/splitView';
import { setActiveCesiumViewer } from '../../src/viewer/registry';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

const HOSTILE = '<img src=x onerror="window.attributionRan = true">City of Toronto';

function layer(overrides: Partial<AgentLayer>): AgentLayer {
  return {
    id: 'parcels',
    name: 'parcels',
    geojson: {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} }],
    },
    ...overrides,
  };
}

function renderCredits(servicesRenderer: Renderer | null) {
  render(
    <MantineProvider>
      <DatasetAttributions paneIndex={VIEWER_PANE} servicesRenderer={servicesRenderer} />
    </MantineProvider>,
  );
  return screen.queryByTestId('dataset-attributions');
}

beforeEach(() => {
  useAppStore.setState({ renderer: 'maplibre', activeTab: 'globe' });
  useAgentLayerStore.setState({ layers: [] });
  useOgcLayerStore.setState({ layers: [] });
  useSplitViewStore.setState({ active: false });
});

describe('dataset credits on the map', () => {
  it('writes hostile text as text, once for two layers of one dataset', () => {
    useAgentLayerStore.setState({ layers: [layer({ attribution: HOSTILE })] });
    useOgcLayerStore.getState().addBranchLayer('Parcels', 'b-1', { datasetIds: ['d-1'], attribution: HOSTILE });

    const credits = renderCredits('maplibre');

    expect(credits).toHaveTextContent(HOSTILE);
    expect(credits?.textContent).toBe(HOSTILE);
    expect(credits?.querySelector('img')).toBeNull();
  });

  it('leaves out a hidden layer', () => {
    useAgentLayerStore.setState({ layers: [layer({ attribution: 'Toronto', visible: false })] });
    expect(renderCredits('maplibre')).toBeNull();
  });

  it('credits branch tiles only where they are drawn', () => {
    useOgcLayerStore.getState().addBranchLayer('Parcels', 'b-1', { datasetIds: ['d-1'], attribution: 'Toronto' });
    expect(renderCredits(null)).toBeNull();
    expect(renderCredits('cesium')).toBeNull();
    expect(renderCredits('maplibre')).toHaveTextContent('Toronto');
  });
});

describe('service credits', () => {
  const service = { id: 'w-1', name: 'Zoning', url: 'https://maps.example/wms', attribution: 'City Maps' };

  it('are on Cesium too, which drapes WMS and XYZ layers', () => {
    useOgcLayerStore.setState({ layers: [{ ...service, type: 'wms' }] });
    expect(renderCredits('cesium')).toHaveTextContent('City Maps');
  });

  it('leave a WFS layer to the agent layer that draws its features', () => {
    useOgcLayerStore.setState({ layers: [{ ...service, type: 'wfs' }] });
    useAgentLayerStore.setState({ layers: [layer({ attribution: 'City Maps', visible: false })] });
    expect(renderCredits('maplibre')).toBeNull();
  });
});

describe('dataset credits in exports', () => {
  const written: string[] = [];
  const context = {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    measureText: (text: string) => ({ width: text.length * 6 }),
    fillText: (text: string) => written.push(text),
  };
  const map = { width: 400, height: 200, clientWidth: 200, clientHeight: 100 } as HTMLCanvasElement;
  const capture: MapCapture = {
    renderFrame: vi.fn(),
    settle: async () => {},
    canvas: () => map,
    camera: () => ({ longitude: 0, latitude: 0, zoom: 10, pitch: 0, bearing: 0 }),
    metersPerCssPixel: () => 1,
    saveView: () => async () => {},
    showBounds: async () => {},
  };

  beforeEach(() => {
    written.length = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => written.join(' '));
  });

  afterEach(() => vi.restoreAllMocks());

  it('are drawn into an image, wrapped to its width', async () => {
    const credit = 'Contains information licensed under the Open Government Licence – Toronto';
    useAgentLayerStore.setState({ layers: [layer({ attribution: credit })] });

    expect(await mapImageDataUrl(capture, 'png', { width: 400, height: 200 })).toBe(credit);
    expect(written.length).toBeGreaterThan(1);
  });

  it('include the terrain of the globe', async () => {
    useAppStore.setState({ renderer: 'cesium', basemap: 'satellite' });
    const credit = { html: '<a href="https://example.org">Terrain: Mapzen</a>' };
    setActiveCesiumViewer({ terrainProvider: { credit }, isDestroyed: () => false } as never);

    expect(await mapImageDataUrl(capture, 'png', { width: 400, height: 200 })).toContain('Terrain: Mapzen');
    setActiveCesiumViewer(null);
  });

  it('are drawn into the map of a PDF page', async () => {
    useAppStore.setState({ renderer: 'cesium', basemap: 'satellite' });
    useAgentLayerStore.setState({ layers: [layer({ attribution: 'City of Toronto' })] });

    const [page] = await buildPdfPages(capture, {
      setup: { size: 'a4', orientation: 'landscape', marginMm: 10 },
      title: '',
      legend: [],
      scaleBar: false,
      northArrow: false,
      atlas: null,
      dpi: 96,
    });

    expect(page.mapImage).toBe('City of Toronto © Esri');
  });
});
