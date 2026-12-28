import { Cartesian3, Color, HeightReference, type Viewer } from 'cesium';
import * as maplibregl from 'maplibre-gl';
import { useEffect, type MutableRefObject } from 'react';
import { useToolClicksCesium } from '../../hooks/useToolClicksCesium';
import { useToolClicksMapLibre } from '../../hooks/useToolClicksMapLibre';
import { useAppStore } from '../../store/app';
import { depthTestOffUntilHorizon } from '../../viewer/horizonDepthTest';
import { mapPointPickClicks, useMapPointPickStore, type PickedPlace } from './mapPointPick';

const PLACE_COLOR = '#7950f2';

function drawOnMapLibre(map: maplibregl.Map, places: PickedPlace[]): () => void {
  const markers = places.map(({ title, point }) => {
    const marker = new maplibregl.Marker({ color: PLACE_COLOR }).setLngLat(point).addTo(map);
    marker.getElement().title = title;
    return marker;
  });
  return () => {
    for (const marker of markers) marker.remove();
  };
}

function drawOnCesium(viewer: Viewer, places: PickedPlace[]): () => void {
  const entities = places.map(({ title, point: [longitude, latitude] }) =>
    viewer.entities.add({
      name: title,
      position: Cartesian3.fromDegrees(longitude, latitude),
      point: {
        pixelSize: 12,
        color: Color.fromCssColorString(PLACE_COLOR),
        outlineColor: Color.WHITE,
        outlineWidth: 2,
        heightReference: HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: depthTestOffUntilHorizon(viewer),
      },
    }),
  );
  return () => {
    if (viewer.isDestroyed()) return;
    for (const entity of entities) viewer.entities.remove(entity);
  };
}

export function usePlacesOnMap(
  viewerRef: MutableRefObject<Viewer | null>,
  mapRef: MutableRefObject<maplibregl.Map | null>,
): void {
  useToolClicksCesium(viewerRef, useMapPointPickStore, mapPointPickClicks);
  useToolClicksMapLibre(mapRef, useMapPointPickStore, mapPointPickClicks);
  const places = useMapPointPickStore((state) => state.places);
  // renderer switches destroy the map with its markers
  const renderer = useAppStore((state) => state.renderer);
  const activeTab = useAppStore((state) => state.activeTab);

  useEffect(() => {
    const viewer = viewerRef.current;
    const map = mapRef.current;
    const clearCesium = viewer && !viewer.isDestroyed() ? drawOnCesium(viewer, places) : null;
    const clearMapLibre = map ? drawOnMapLibre(map, places) : null;
    return () => {
      clearCesium?.();
      clearMapLibre?.();
    };
  }, [places, viewerRef, mapRef, renderer, activeTab]);
}
