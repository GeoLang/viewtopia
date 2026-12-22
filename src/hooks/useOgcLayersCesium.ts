import { useEffect } from 'react';
import type { MutableRefObject } from 'react';
import {
  UrlTemplateImageryProvider,
  WebMapServiceImageryProvider,
  type Viewer,
  type ImageryProvider,
} from 'cesium';
import {
  useOgcLayerStore,
  rasterTileTemplate,
  wmsLayerNames,
  ogcLayerOpacity,
  ogcLayerVisible,
  type OGCLayer,
} from '../store/ogcLayers';
import { useAppStore } from '../store/app';

function imageryProvider(layer: OGCLayer): ImageryProvider {
  // XYZ and WMTS are both tile templates once the WMTS placeholders are rewritten
  if (layer.type === 'xyz' || layer.type === 'wmts') {
    return new UrlTemplateImageryProvider({
      url: rasterTileTemplate(layer),
      credit: layer.name,
    });
  }
  // Cesium merges its GetMap parameters into the pasted URL's own query, so a
  // service URL carrying extras keeps them.
  return new WebMapServiceImageryProvider({
    url: layer.url,
    layers: wmsLayerNames(layer),
    parameters: { transparent: true, format: 'image/png' },
    credit: layer.name,
  });
}

/** Drapes the user's OGC/XYZ services over the Cesium globe as imagery layers. */
export function useOgcLayersCesium(viewerRef: MutableRefObject<Viewer | null>) {
  const layers = useOgcLayerStore((s) => s.layers);
  const renderer = useAppStore((s) => s.renderer);
  const activeTab = useAppStore((s) => s.activeTab);
  // a basemap swap calls imageryLayers.removeAll(), taking ours with it
  const basemap = useAppStore((s) => s.basemap);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    // WFS is vector (drawn from the agent layers), and PMTiles, the
    // server-built tilesets and ptolemy branches are vector tiles Cesium has no imagery provider
    // for, so none of them is draped here
    const added = layers
      .filter(
        (layer) =>
          layer.type !== 'wfs' &&
          layer.type !== 'pmtiles' &&
          layer.type !== 'tileset' &&
          layer.type !== 'branch',
      )
      .map((layer) => {
        const imagery = viewer.imageryLayers.addImageryProvider(imageryProvider(layer));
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
  }, [layers, viewerRef, renderer, activeTab, basemap]);
}
