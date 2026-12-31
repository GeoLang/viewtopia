import { useEffect } from 'react';
import type { MutableRefObject } from 'react';
import {
  Rectangle,
  RequestErrorEvent,
  Resource,
  UrlTemplateImageryProvider,
  WebMercatorTilingScheme,
  WebMapServiceImageryProvider,
  type Viewer,
  type ImageryProvider,
  type TileProviderError,
} from 'cesium';
import {
  useOgcLayerStore,
  rasterTileTemplate,
  wmsLayerNames,
  ogcLayerOpacity,
  ogcLayerVisible,
  isDrawnOnCesium,
  isWms13,
  type OGCLayer,
} from '../store/ogcLayers';
import { addOrderedImagery } from './layerStackCesium';
import { useAppStore } from '../store/app';
import { useAuthStore } from '../features/auth/store';
import { authHeaders, noticeRefusal } from '../lib/apiAuth';
import { drawTileOn, localRasterIn } from '../features/localRasters/drawLocalRaster';
import { useLayerLoadErrorStore } from '../store/layerLoadErrors';
import { absolute, takesPlatformToken } from '../lib/platformToken';

function serviceResource(url: string): Resource | string {
  if (!takesPlatformToken(url)) return url;
  return new Resource({ url: absolute(url), headers: authHeaders() });
}

function imageryProvider(layer: OGCLayer): ImageryProvider {
  const coverage = layer.bounds ? { rectangle: Rectangle.fromDegrees(...layer.bounds) } : {};
  const rasterId = localRasterIn(layer);
  if (rasterId) {
    const provider = new UrlTemplateImageryProvider({ url: layer.url, ...coverage, maximumLevel: layer.tileZooms?.highest });
    provider.requestImage = (x, y, z) => drawTileOn(document.createElement('canvas'), rasterId, { x, y, z });
    provider.errorEvent.addEventListener(({ message }: TileProviderError) =>
      useLayerLoadErrorStore.getState().setError(layer.id, message),
    );
    return provider;
  }
  // XYZ and WMTS are both tile templates once the WMTS placeholders are rewritten
  if (layer.type === 'xyz' || layer.type === 'wmts') {
    return new UrlTemplateImageryProvider({
      url: serviceResource(rasterTileTemplate(layer)),
      credit: layer.name,
      ...coverage,
      ...(layer.tileZooms ? { maximumLevel: layer.tileZooms.highest } : {}),
    });
  }
  // Cesium merges its GetMap parameters into the pasted URL's own query, so a
  // service URL carrying extras keeps them.
  const version = isWms13(layer) ? { version: '1.3.0' } : {};
  return new WebMapServiceImageryProvider({
    url: serviceResource(layer.url),
    layers: wmsLayerNames(layer),
    parameters: { transparent: true, format: 'image/png', ...version },
    ...(isWms13(layer) ? { crs: 'EPSG:3857', tilingScheme: new WebMercatorTilingScheme() } : {}),
    credit: layer.name,
    ...coverage,
  });
}

/** Drapes the user's OGC/XYZ services over the Cesium globe as imagery layers. */
export function useOgcLayersCesium(viewerRef: MutableRefObject<Viewer | null>) {
  const layers = useOgcLayerStore((s) => s.layers);
  const renderer = useAppStore((s) => s.renderer);
  const activeTab = useAppStore((s) => s.activeTab);
  // a basemap swap calls imageryLayers.removeAll(), taking ours with it
  const basemap = useAppStore((s) => s.basemap);
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    // WFS is vector (drawn from the agent layers), and PMTiles, the
    // server-built tilesets and ptolemy branches are vector tiles Cesium has no imagery provider
    // for, so none of them is draped here
    const added = layers
      .filter(isDrawnOnCesium)
      .map((layer) => {
        const provider = imageryProvider(layer);
        if (takesPlatformToken(layer.url)) {
          provider.errorEvent.addEventListener(({ error }: TileProviderError) => {
            if (error instanceof RequestErrorEvent) noticeRefusal(error.statusCode);
          });
        }
        const imagery = addOrderedImagery(viewer, layer.id, provider);
        imagery.alpha = ogcLayerOpacity(layer);
        imagery.show = ogcLayerVisible(layer);
        return imagery;
      });
    return () => {
      if (viewer.isDestroyed()) return;
      for (const imagery of added) {
        if (viewer.imageryLayers.contains(imagery)) viewer.imageryLayers.remove(imagery, true);
      }
    };
  }, [layers, viewerRef, renderer, activeTab, basemap, token]);
}
