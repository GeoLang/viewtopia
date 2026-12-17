/**
 * The attribute rows of every layer on the map, for the Data Table and Charts
 * panels: the viewer's layers, plus whatever else the Cesium globe holds.
 */
import { useEffect, useMemo, useState } from 'react';
import { JulianDate } from 'cesium';
import type { DataSource } from 'cesium';
import { featuresBounds } from '../hooks/agentLayerBounds';
import { useSpaceTimeStore } from '../features/spacetime/store';
import { AGENT_LAYER_SOURCE_PREFIX } from '../store/agentLayerNames';
import { useAgentLayerStore, visibleLayers, type AgentLayer } from '../store/agentLayers';
import { getActiveCesiumViewer } from '../viewer/registry';

export interface AttributeRow {
  id: string;
  name: string;
  attributes: Record<string, unknown>;
  flyTo: () => void;
}

export interface AttributeLayer {
  key: string;
  name: string;
  count: number;
  rows: () => AttributeRow[];
}

const ROW_FLIGHT_SECONDS = 1.2;

// cesium draws each part of a multipart feature as an entity of its own
function entityCount(geometry: GeoJSON.Geometry): number {
  switch (geometry.type) {
    case 'GeometryCollection':
      return geometry.geometries.reduce((sum, member) => sum + entityCount(member), 0);
    case 'MultiPoint':
    case 'MultiLineString':
    case 'MultiPolygon':
      return geometry.coordinates.length;
    default:
      return 1;
  }
}

function flyToFeature(layer: AgentLayer, index: number): void {
  const { features } = layer.geojson;
  const viewer = getActiveCesiumViewer();
  const source = viewer?.dataSources.getByName(`${AGENT_LAYER_SOURCE_PREFIX}${layer.id}`)[0];
  if (viewer && source) {
    const first = features
      .slice(0, index)
      .reduce((sum, feature) => sum + entityCount(feature.geometry), 0);
    const parts = source.entities.values.slice(
      first,
      first + entityCount(features[index].geometry),
    );
    viewer.selectedEntity = parts[0];
    void viewer.flyTo(parts, { duration: ROW_FLIGHT_SECONDS });
    return;
  }
  const bounds = featuresBounds([features[index]]);
  if (!bounds) return;
  const [west, south, east, north] = bounds;
  // zoom 0 shows 360 degrees, and each level halves that
  const zoom = Math.floor(Math.log2(360 / Math.max(east - west, north - south)));
  useSpaceTimeStore.getState().flyTo((west + east) / 2, (south + north) / 2, zoom);
}

function viewerLayer(layer: AgentLayer): AttributeLayer {
  const { features } = layer.geojson;
  const name = `${AGENT_LAYER_SOURCE_PREFIX}${layer.id}`;
  return {
    key: name,
    name,
    count: features.length,
    rows: () =>
      features.map((feature, index) => ({
        id: String(index),
        name: String(feature.id ?? index + 1),
        attributes: feature.properties ?? {},
        flyTo: () => flyToFeature(layer, index),
      })),
  };
}

function globeLayer(source: DataSource, index: number): AttributeLayer {
  const entities = source.entities.values;
  return {
    key: `globe-${index}`,
    name: source.name || `Layer ${index + 1}`,
    count: entities.length,
    rows: () =>
      entities.map((entity) => ({
        id: entity.id,
        name: entity.name ?? entity.id,
        attributes: entity.properties?.getValue(JulianDate.now()) ?? {},
        flyTo: () => {
          const viewer = getActiveCesiumViewer();
          if (!viewer) return;
          viewer.selectedEntity = entity;
          void viewer.flyTo(entity, { duration: ROW_FLIGHT_SECONDS });
        },
      })),
  };
}

function listGlobeLayers(): AttributeLayer[] {
  const viewer = getActiveCesiumViewer();
  if (!viewer) return [];
  return Array.from({ length: viewer.dataSources.length }, (_, i) => viewer.dataSources.get(i))
    .filter((source) => !source.name?.startsWith(AGENT_LAYER_SOURCE_PREFIX))
    .map(globeLayer);
}

export function useAttributeLayers(): AttributeLayer[] {
  const layers = useAgentLayerStore((state) => state.layers);
  const [globeLayers, setGlobeLayers] = useState<AttributeLayer[]>(() => listGlobeLayers());

  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (!viewer) return;
    const refresh = () => setGlobeLayers(listGlobeLayers());
    viewer.dataSources.dataSourceAdded.addEventListener(refresh);
    viewer.dataSources.dataSourceRemoved.addEventListener(refresh);
    return () => {
      if (viewer.isDestroyed()) return;
      viewer.dataSources.dataSourceAdded.removeEventListener(refresh);
      viewer.dataSources.dataSourceRemoved.removeEventListener(refresh);
    };
  }, []);

  return useMemo(
    () => [...visibleLayers(layers).map(viewerLayer), ...globeLayers],
    [layers, globeLayers],
  );
}
