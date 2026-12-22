import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { DatasetAttributions } from '../../src/features/attribution/DatasetAttributions';
import { mapImageDataUrl } from '../../src/features/printLayout/imageExport';
import { buildPdfPages } from '../../src/features/printLayout/build';
import type { MapCapture } from '../../src/features/printLayout/capture';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { VIEWER_PANE, useSplitViewStore } from '../../src/store/splitView';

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

function renderCredits(drawsServices: boolean) {
  render(
    <MantineProvider>
      <DatasetAttributions paneIndex={VIEWER_PANE} drawsServices={drawsServices} />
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
    useOgcLayerStore.getState().addBranchLayer('Parcels', 'b-1', { datasetId: 'd-1', attribution: HOSTILE });

    const credits = renderCredits(true);

    expect(credits).toHaveTextContent(HOSTILE);
    expect(credits?.textContent).toBe(HOSTILE);
    expect(credits?.querySelector('img')).toBeNull();
  });

  it('leaves out a hidden layer', () => {
    useAgentLayerStore.setState({ layers: [layer({ attribution: 'Toronto', visible: false })] });
    expect(renderCredits(true)).toBeNull();
  });

  it('credits branch tiles only where they are drawn', () => {
    useOgcLayerStore.getState().addBranchLayer('Parcels', 'b-1', { datasetId: 'd-1', attribution: 'Toronto' });
    expect(renderCredits(false)).toBeNull();
    expect(renderCredits(true)).toHaveTextContent('Toronto');
  });
});

describe('dataset credits in exports', () => {
  const written: string[] = [];
  const context = {
    save: vi.fn(),
    restore: vi.fn(),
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

  it('are drawn into the map of a PDF page', async () => {
    useAppStore.setState({ renderer: 'cesium' });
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

    expect(page.mapImage).toBe('City of Toronto');
  });
});
