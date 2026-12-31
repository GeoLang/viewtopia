import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MapCard } from '../../src/components/MapCard';
import { layerStyle, useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useSpaceTimeStore } from '../../src/features/spacetime/store';
import { layerOrder, useLayerOrderStore } from '../../src/store/layerOrder';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { buildGraduated } from '../../src/features/symbology/symbology';
import { cornersOfBbox } from '../../src/overlay/georeference';

/**
 * The agent's layers live in the store the renderers draw from, so the panel has
 * to list them from there and act on that same store.
 */

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const point = (lon: number, lat: number): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lon, lat] } }],
});

/** A layer whose features carry a score worth shading by. */
const scored = (values: number[]): AgentLayer => ({
  id: 'risk',
  name: 'Flood risk',
  color: '#3388ff',
  geojson: {
    type: 'FeatureCollection',
    features: values.map((risk) => ({
      type: 'Feature',
      properties: { risk },
      geometry: { type: 'Point', coordinates: [12.33, 45.44] },
    })),
  },
});

const layer = (id: string, path?: string): AgentLayer => ({
  id,
  name: id,
  color: '#3388ff',
  geojson: point(12.33, 45.44),
  path,
});

const renderPanel = () =>
  render(
    <MantineProvider>
      <MapCard />
    </MantineProvider>,
  );

describe('LayerManager agent layers', () => {
  beforeEach(() => {
    useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [], generation: 0 });
    useAppStore.setState({ layers: [] });
    useOgcLayerStore.setState({ layers: [] });
    useTiles3dLayerStore.setState({ layers: [] });
    useLayerOrderStore.setState({ ids: [] });
  });

  afterEach(cleanup);

  it('lists a layer the agent drew and offers it as a download without expanding', async () => {
    useAgentLayerStore.getState().setLayers([layer('0-venice_env_risk.gpkg', 'outputs/venice_env_risk.gpkg')]);
    // the download goes through fetch so it can carry the bearer header
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('gpkg bytes'));
    URL.createObjectURL = vi.fn().mockReturnValue('blob:x');
    URL.revokeObjectURL = vi.fn();

    renderPanel();

    expect(screen.getByText('Layers (1)')).toBeInTheDocument();
    // a control nobody can see is a control nobody uses, so this one is on the
    // collapsed header rather than behind the expand
    const download = screen.getByTestId('agent-layer-download');
    await act(async () => fireEvent.click(download));
    // /download/{filename} takes the basename only
    expect(fetchSpy).toHaveBeenCalledWith(
      '/agent/download/venice_env_risk.gpkg',
      expect.objectContaining({ headers: expect.anything() }),
    );
    expect(screen.queryByText('Remove')).not.toBeInTheDocument();
    fetchSpy.mockRestore();
  });

  it('downloading does not toggle the row', () => {
    useAgentLayerStore.getState().setLayers([layer('a', 'outputs/a.gpkg')]);

    renderPanel();
    fireEvent.click(screen.getByTestId('agent-layer-download'));

    expect(screen.getByTestId('agent-layer-chevron')).toHaveAttribute('data-expanded', 'false');
    expect(screen.queryByText('Remove')).not.toBeInTheDocument();
  });

  it('the chevron shows whether the row is open', () => {
    useAgentLayerStore.getState().setLayers([layer('a', 'outputs/a.gpkg')]);

    renderPanel();
    expect(screen.getByTestId('agent-layer-chevron')).toHaveAttribute('data-expanded', 'false');

    fireEvent.click(screen.getByTestId('agent-layer-row'));
    expect(screen.getByTestId('agent-layer-chevron')).toHaveAttribute('data-expanded', 'true');

    fireEvent.click(screen.getByTestId('agent-layer-row'));
    expect(screen.getByTestId('agent-layer-chevron')).toHaveAttribute('data-expanded', 'false');
  });

  it('offers no download for a layer with no file behind it', () => {
    useAgentLayerStore.getState().setLayers([layer('drawn')]);

    renderPanel();
    expect(screen.queryByTestId('agent-layer-download')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('agent-layer-row'));

    expect(screen.getByText('Remove')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-layer-download')).not.toBeInTheDocument();
  });

  it('removing takes the layer out of the store the renderers draw', () => {
    useAgentLayerStore.getState().setLayers([layer('a', 'outputs/a.gpkg'), layer('b')]);

    renderPanel();
    fireEvent.click(screen.getByText('a'));
    fireEvent.click(screen.getByText('Remove'));

    expect(useAgentLayerStore.getState().layers.map((l) => l.id)).toEqual(['b']);
    expect(screen.getAllByTestId('agent-layer-row')).toHaveLength(1);
  });

  it('the opacity control reaches the style every renderer reads', () => {
    useAgentLayerStore.getState().setLayers([layer('a', 'outputs/a.gpkg')]);
    const before = useAgentLayerStore.getState().generation;

    useAgentLayerStore.getState().setLayerOpacity('a', 0.8);

    const [updated] = useAgentLayerStore.getState().layers;
    expect(layerStyle(updated).opacity).toBe(0.8);
    // restyling must not reframe the view
    expect(useAgentLayerStore.getState().generation).toBe(before);
  });

  it('offers symbology, and a legend once a renderer is applied', () => {
    useAgentLayerStore.getState().setLayers([scored([0, 50, 100])]);

    renderPanel();
    fireEvent.click(screen.getByTestId('agent-layer-row'));

    expect(screen.getByTestId('agent-layer-symbology-kind')).toHaveValue('Single colour');
    expect(screen.queryByTestId('agent-layer-legend')).not.toBeInTheDocument();

    act(() => {
      const sym = buildGraduated(scored([0, 50, 100]), 'risk');
      if (!sym) throw new Error('expected graduated symbology');
      useAgentLayerStore.getState().setSymbology('risk', sym);
    });

    const swatches = screen.getAllByTestId('agent-layer-legend-class');
    expect(swatches).toHaveLength(5);
    // the ranges are the tooltip, not five more rows in a 300px panel
    expect(swatches[0]).toHaveAttribute('title', 'risk: 0 to 20');
    expect(swatches[4]).toHaveAttribute('title', 'risk: 80+');
    expect(screen.getByTestId('agent-layer-field')).toHaveValue('risk');

    act(() => {
      useAgentLayerStore.getState().setSymbology('risk', null);
    });
    expect(screen.queryByTestId('agent-layer-legend')).not.toBeInTheDocument();
  });

  it('offers no graduated or categorized renderer when no field varies', () => {
    // the environmental risk tool writes one polygon carrying every score;
    // rules can still single it out, so the kind select stays
    useAgentLayerStore.getState().setLayers([scored([42])]);

    renderPanel();
    fireEvent.click(screen.getByTestId('agent-layer-row'));

    expect(screen.getByTestId('agent-layer-symbology-kind')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-layer-field')).not.toBeInTheDocument();
  });

  it('says why a layer with no attributes has nothing to style by', () => {
    useAgentLayerStore.getState().setLayers([layer('drawn')]);

    renderPanel();
    fireEvent.click(screen.getByTestId('agent-layer-row'));

    expect(screen.queryByTestId('agent-layer-symbology-kind')).not.toBeInTheDocument();
    expect(screen.getByTestId('agent-layer-no-shading')).toHaveTextContent(
      'no field varies across these features',
    );
  });

  it('shows a plugin layer once, as the row whose switch reaches the map', () => {
    // the plugin host registers the same id in both stores
    useAgentLayerStore.getState().setLayers([layer('plugin-1')]);
    useAppStore.getState().addLayer({
      id: 'plugin-1',
      name: 'plugin-1',
      type: 'geojson',
      visible: true,
      opacity: 1,
    });

    renderPanel();

    expect(screen.getByText('Layers (1)')).toBeInTheDocument();
    expect(screen.getAllByTestId('agent-layer-row')).toHaveLength(1);
  });

  it('lists a raster result and acts on the store, with no symbology to offer', async () => {
    act(() => {
      useAgentLayerStore.getState().addRasterLayer({
        id: 'hs',
        name: 'hillshade',
        url: 'data:image/png;base64,AAA',
        corners: cornersOfBbox([12, 45, 13, 46]),
        visible: true,
        opacity: 0.8,
      });
    });

    renderPanel();

    expect(screen.getByText('Layers (1)')).toBeInTheDocument();
    expect(screen.getByText('hillshade')).toBeInTheDocument();
    expect(screen.getByText('Image')).toBeInTheDocument();

    await act(async () => fireEvent.click(screen.getByTestId('raster-layer-row')));
    // an image has no data to shade by, so there is no symbology to offer
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-layer-export-pmtiles')).not.toBeInTheDocument();

    await act(async () => fireEvent.click(screen.getByText('Remove')));
    expect(useAgentLayerStore.getState().rasterLayers).toHaveLength(0);
  });

  it('switches a layer off in the store the renderers draw from', () => {
    useAgentLayerStore.getState().setLayers([layer('plugin-1')]);
    useAppStore.getState().addLayer({
      id: 'plugin-1',
      name: 'plugin-1',
      type: 'geojson',
      visible: true,
      opacity: 1,
    });

    renderPanel();

    fireEvent.click(screen.getByLabelText('Show plugin-1'));

    expect(useAgentLayerStore.getState().layers[0].visible).toBe(false);
    expect(useAppStore.getState().layers[0].visible).toBe(false);
  });

  it('lists a raster asset once, zooms to it and removes it', async () => {
    const url = '/tiles/v1/assets/a1/imagery/{z}/{x}/{y}.png?tile_key=key';
    const { id } = useOgcLayerStore.getState().addLayer('slope', url, 'xyz');
    useOgcLayerStore.getState().addLayer('lakes', 'https://maps.example/wfs', 'wfs');
    // a live map holds the layer in this list too
    useAppStore.setState({ layers: [{ id, name: 'slope', type: 'raster', visible: true, opacity: 1 }] });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ bounds: [7, 46, 8, 47] }));

    renderPanel();
    expect(screen.getByText('Layers (1)')).toBeInTheDocument();
    fireEvent.click(screen.getByText('slope'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Zoom to' })));
    expect(fetchSpy).toHaveBeenCalledWith('/tiles/v1/assets/a1/imagery/tilejson.json?tile_key=key');
    expect(useSpaceTimeStore.getState().flyToTarget).toMatchObject({ lng: 7.5, lat: 46.5 });

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(useOgcLayerStore.getState().layers.map(({ name }) => name)).toEqual(['lakes']);
    expect(useAppStore.getState().layers).toEqual([]);
    fetchSpy.mockRestore();
  });

  it('switches and fades an OGC layer in the store the renderers read', async () => {
    // in a live session the document lists the service, and this row is the
    // only one it gets
    const ogc = useOgcLayerStore.getState().addLayer('roads', 'https://maps.example/wms', 'wms');
    useAppStore.getState().addLayer({
      id: ogc.id,
      name: 'roads',
      type: 'raster',
      visible: true,
      opacity: 1,
    });

    renderPanel();

    await act(async () => fireEvent.click(screen.getByText('roads')));
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowLeft' });
    expect(useOgcLayerStore.getState().layers[0].opacity).toBeCloseTo(0.95);
    expect(useAppStore.getState().layers[0].opacity).toBeCloseTo(0.95);

    fireEvent.click(screen.getByLabelText('Show roads'));
    expect(useOgcLayerStore.getState().layers[0].visible).toBe(false);
    expect(useAppStore.getState().layers[0].visible).toBe(false);
  });

  it('lists the top layer of the map first, and moves a layer with the arrow keys', () => {
    useAgentLayerStore.getState().setLayers([layer('roads'), layer('towns')]);
    const { id: photo } = useOgcLayerStore.getState().addLayer('photo', 'https://maps.example/{z}/{x}/{y}', 'xyz');
    useTiles3dLayerStore.setState({
      layers: [{ id: 'campus', name: 'campus', url: 'https://maps.example/tileset.json', visible: true }],
    });
    renderPanel();
    const listed = () => screen.getAllByTestId('ordered-layer').map((row) => row.textContent);
    expect(listed()).toEqual(['townsFeatures', 'roadsFeatures', 'photoXYZ']);
    expect(screen.queryByRole('button', { name: 'Move campus' })).not.toBeInTheDocument();

    const handle = screen.getByRole('button', { name: 'Move photo' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(listed()).toEqual(['photoXYZ', 'townsFeatures', 'roadsFeatures']);
    expect(layerOrder()).toEqual(['roads', 'towns', photo]);
    expect(screen.getByRole('button', { name: 'Move photo' })).toHaveFocus();
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(layerOrder()).toEqual(['roads', photo, 'towns']);
  });

  it('counts vector and raster layers together', () => {
    act(() => {
      useAgentLayerStore.getState().setLayers([layer('a')]);
      useAgentLayerStore.getState().addRasterLayer({
        id: 'hs',
        name: 'hillshade',
        url: 'data:image/png;base64,AAA',
        corners: cornersOfBbox([12, 45, 13, 46]),
        visible: true,
        opacity: 0.5,
      });
    });

    renderPanel();

    expect(screen.getByText('Layers (2)')).toBeInTheDocument();
  });
});
