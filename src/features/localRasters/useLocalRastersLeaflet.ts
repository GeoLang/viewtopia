import L from 'leaflet';
import { useEffect, type MutableRefObject } from 'react';
import { paneAt } from '../../hooks/useAgentLayersLeaflet';
import { useLayerLoadErrorStore } from '../../store/layerLoadErrors';
import { useLayerOrder } from '../../store/layerOrder';
import { ogcLayerOpacity, ogcLayerVisible, useOgcLayerStore, type OGCLayer } from '../../store/ogcLayers';
import { drawTileOn, localRasterIn } from './drawLocalRaster';

class LocalRasterTiles extends L.GridLayer {
  constructor(
    private readonly rasterId: string,
    options: L.GridLayerOptions,
  ) {
    super(options);
  }

  protected createTile({ x, y, z }: L.Coords, done: L.DoneCallback): HTMLElement {
    const canvas = document.createElement('canvas');
    drawTileOn(canvas, this.rasterId, { x, y, z }).then(
      () => done(undefined, canvas),
      (failure: Error) => done(failure, canvas),
    );
    return canvas;
  }
}

function tilesOf(layer: OGCLayer, rasterId: string, pane: string): L.GridLayer {
  const [west, south, east, north] = layer.bounds ?? [-180, -90, 180, 90];
  const tiles = new LocalRasterTiles(rasterId, {
    pane,
    opacity: ogcLayerOpacity(layer),
    bounds: [
      [south, west],
      [north, east],
    ],
    maxNativeZoom: layer.tileZooms?.highest,
    noWrap: true,
  });
  tiles.on('tileerror', ({ error }) => useLayerLoadErrorStore.getState().setError(layer.id, error.message));
  return tiles;
}

export function useLocalRastersLeaflet(mapRef: MutableRefObject<L.Map | null>): void {
  const layers = useOgcLayerStore((s) => s.layers);
  const order = useLayerOrder();
  const map = mapRef.current;

  useEffect(() => {
    if (!map) return;
    const drawn = layers.filter(ogcLayerVisible).flatMap((layer) => {
      const rasterId = localRasterIn(layer);
      return rasterId ? [tilesOf(layer, rasterId, paneAt(map, order.indexOf(layer.id))).addTo(map)] : [];
    });
    return () => {
      for (const tiles of drawn) tiles.remove();
    };
  }, [layers, order, map]);
}
