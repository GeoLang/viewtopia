import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import {
  ArcType,
  BillboardGraphics,
  CallbackProperty,
  Cartesian2,
  Cartesian3,
  Color,
  ConstantProperty,
  type Entity,
  GeoJsonDataSource,
  HeadingPitchRange,
  HeightReference,
  HorizontalOrigin,
  type ImageryLayer,
  LabelStyle,
  Math as CesiumMath,
  PointGraphics,
  type PolygonGraphics,
  type PolygonHierarchy,
  Rectangle,
  SceneTransforms,
  SingleTileImageryProvider,
  type TerrainProvider,
  VerticalOrigin,
  type Viewer,
} from 'cesium';
import {
  FRAMED_AT_START_GENERATION,
  useAgentLayerStore,
  drawnAtZoom,
  layerColor,
  layerStyle,
  visibleLayers,
  type AgentLayer,
} from '../store/agentLayers';
import {
  hasSizeSet,
  MARKER_RADIUS_KEY,
  simplestyleColor,
  simplestyleNumber,
  STROKE_WIDTH_KEY,
} from '../features/symbology/symbology';
import {
  labelsWithRoom,
  MARKER_NUMBER_SIZE,
  MARKER_TITLE_SIZE,
  NUMBERED_MARKER_RADIUS,
  markersWithRoom,
  type TitleSide,
  titleSides,
} from '../lib/markerLayout';
import { useLayerOrder } from '../store/layerOrder';
import { usePaneHiddenLayerIds, VIEWER_PANE } from '../store/splitView';
import { measuredLabels, type MeasuredLabel } from '../features/featureDisplay/featureLabels';
import { placeLines, readLines, type LineHeights, type LineOnGlobe } from '../features/lineHeights/lineHeights';
import { useLayerLoadErrorStore } from '../store/layerLoadErrors';
import { cameraZoom } from './cameraSync';
import { addOrderedImagery, stackCesiumImagery } from './layerStackCesium';
import { AGENT_LAYER_SOURCE_PREFIX as PREFIX } from '../store/agentLayerNames';
import { bboxOfCorners, cornersAxisAligned } from '../overlay/georeference';
import { OVERLAY_ENTITY_PREFIX, quadOverlayEntity } from '../overlay/cesiumQuad';

const MARKER_PREFIX = 'agent-marker-';

interface NumberedSite {
  source: GeoJsonDataSource;
  marker: Entity;
  position: Cartesian3;
  title: Entity;
  titleSize: { width: number; height: number };
}

function horizonDistance({ camera, scene }: Viewer): number {
  const { height } = camera.positionCartographic;
  return Math.sqrt(Math.max(0, height) * (2 * scene.ellipsoid.maximumRadius + height));
}

function drawSizedPoint(viewer: Viewer, entity: Entity, properties: GeoJSON.GeoJsonProperties, layer: AgentLayer): void {
  entity.billboard = undefined;
  entity.point = new PointGraphics({
    pixelSize: 2 * simplestyleNumber({ properties }, MARKER_RADIUS_KEY, layerStyle(layer).radius),
    color: Color.fromCssColorString(simplestyleColor({ properties }, 'marker-color', layerColor(layer))),
    outlineColor: Color.WHITE,
    outlineWidth: 1,
    // cesium hides part of a point behind the ground and areas at its height without this
    disableDepthTestDistance: new CallbackProperty(() => horizonDistance(viewer), false),
  });
}

function drawSizedOutline(
  source: GeoJsonDataSource,
  polygon: PolygonGraphics,
  properties: GeoJSON.GeoJsonProperties,
  layer: AgentLayer,
): void {
  const style = layerStyle(layer);
  const width = simplestyleNumber({ properties }, STROKE_WIDTH_KEY, style.lineWidth);
  // webgl draws every polygon outline one pixel wide
  if (width > 0 && width <= 1) return;
  polygon.outline = new ConstantProperty(false);
  if (width === 0 || !style.stroked) return;
  const hierarchy = polygon.hierarchy!.getValue() as PolygonHierarchy;
  for (const { positions } of [hierarchy, ...hierarchy.holes]) {
    source.entities.add({
      properties: properties ?? {},
      polyline: {
        positions,
        width,
        material: Color.fromCssColorString(simplestyleColor({ properties }, 'stroke', layerColor(layer))),
        arcType: ArcType.RHUMB,
      },
    });
  }
}

function drawSizes(viewer: Viewer, source: GeoJsonDataSource, layer: AgentLayer): void {
  const hasRadius = hasSizeSet(layer, 'radius');
  const hasLineWidth = hasSizeSet(layer, 'lineWidth');
  const numberField = layer.style?.markerNumberField;
  for (const entity of [...source.entities.values]) {
    const properties = entity.properties?.getValue() as GeoJSON.GeoJsonProperties;
    const isNumbered = numberField !== undefined && typeof properties?.[numberField] === 'number';
    if (hasRadius && entity.billboard && !isNumbered) drawSizedPoint(viewer, entity, properties, layer);
    if (hasLineWidth && entity.polygon) drawSizedOutline(source, entity.polygon, properties, layer);
  }
}

const CROWDED_SIZE = 8;
const TITLE_OFFSET = NUMBERED_MARKER_RADIUS + 4;
const TITLE_PLACEMENT: Record<
  TitleSide,
  { horizontal: HorizontalOrigin; vertical: VerticalOrigin; offset: Cartesian2 }
> = {
  right: { horizontal: HorizontalOrigin.LEFT, vertical: VerticalOrigin.CENTER, offset: new Cartesian2(TITLE_OFFSET, 0) },
  left: { horizontal: HorizontalOrigin.RIGHT, vertical: VerticalOrigin.CENTER, offset: new Cartesian2(-TITLE_OFFSET, 0) },
  below: { horizontal: HorizontalOrigin.CENTER, vertical: VerticalOrigin.TOP, offset: new Cartesian2(0, TITLE_OFFSET) },
  above: { horizontal: HorizontalOrigin.CENTER, vertical: VerticalOrigin.BOTTOM, offset: new Cartesian2(0, -TITLE_OFFSET) },
};

async function drawLineHeights(
  viewer: Viewer,
  layerId: string,
  lines: LineOnGlobe[],
  lineHeights: LineHeights,
): Promise<void> {
  const { setError, clearError } = useLayerLoadErrorStore.getState();
  try {
    let terrain: TerrainProvider;
    do {
      terrain = viewer.terrainProvider;
      await placeLines(lines, lineHeights, terrain);
    } while (!viewer.isDestroyed() && viewer.terrainProvider !== terrain);
    clearError(layerId);
  } catch (failure) {
    setError(layerId, failure instanceof Error ? failure.message : String(failure));
  }
}

function numberDisc(number: string, color: string): HTMLCanvasElement {
  const ring = 3;
  const size = (NUMBERED_MARKER_RADIUS + ring) * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d')!;
  context.beginPath();
  context.arc(size / 2, size / 2, NUMBERED_MARKER_RADIUS, 0, Math.PI * 2);
  context.fillStyle = '#ffffff';
  context.fill();
  context.lineWidth = ring;
  context.strokeStyle = color;
  context.stroke();
  context.font = `bold ${MARKER_NUMBER_SIZE}px sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#111827';
  context.fillText(number, size / 2, size / 2 + 1);
  return canvas;
}

const titleGraphics = () => ({
  font: `${MARKER_TITLE_SIZE}px sans-serif`,
  style: LabelStyle.FILL_AND_OUTLINE,
  outlineColor: Color.fromCssColorString('#111827'),
  outlineWidth: 4,
});

function numberSites(source: GeoJsonDataSource, layer: AgentLayer): NumberedSite[] {
  const { markerNumberField: numberField, markerTitleField: titleField } = layer.style ?? {};
  if (!numberField) return [];
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = `${MARKER_TITLE_SIZE}px sans-serif`;
  const ranked = source.entities.values
    .map((entity) => ({ entity, columns: entity.properties?.getValue() as Record<string, unknown> }))
    .filter(({ entity, columns }) => entity.billboard && typeof columns[numberField] === 'number')
    .sort((first, second) => Number(first.columns[numberField]) - Number(second.columns[numberField]));
  return ranked.map(({ entity, columns }, index) => {
    const position = entity.position!.getValue()!;
    const shaded = columns['marker-color'];
    const color = typeof shaded === 'string' ? shaded : layerColor(layer);
    // cesium hides a point behind the terrain it stands on without this
    const depth = { disableDepthTestDistance: Number.POSITIVE_INFINITY };
    entity.billboard = new BillboardGraphics({
      ...depth,
      image: new ConstantProperty(numberDisc(String(columns[numberField]), color)),
      eyeOffset: new Cartesian3(0, 0, index - ranked.length),
    });
    entity.point = new PointGraphics({
      ...depth,
      show: false,
      pixelSize: CROWDED_SIZE,
      color: Color.WHITE,
      outlineColor: Color.fromCssColorString(color),
      outlineWidth: 2,
    });
    const text = titleField ? String(columns[titleField] ?? '') : '';
    const title = source.entities.add({
      position,
      show: false,
      label: {
        ...depth,
        ...titleGraphics(),
        text,
      },
    });
    return {
      source,
      marker: entity,
      position,
      title,
      titleSize: { width: measure.measureText(text).width, height: MARKER_TITLE_SIZE + 4 },
    };
  });
}

function placeTitles(viewer: Viewer, sites: NumberedSite[]): void {
  const onScreen = sites.flatMap((site) => {
    const point = SceneTransforms.worldToWindowCoordinates(viewer.scene, site.position);
    if (!point || !site.source.show) return [];
    return [{ site, point }];
  });
  for (const site of sites) site.title.show = false;
  const hasRoom = markersWithRoom(
    onScreen.map(({ point }) => point),
    NUMBERED_MARKER_RADIUS,
  );
  onScreen.forEach(({ site }, index) => {
    const { point, billboard } = site.marker;
    if (!point || !billboard) return;
    // the number of a crowded site comes back when the camera moves in
    point.show = new ConstantProperty(!hasRoom[index]);
    billboard.show = new ConstantProperty(hasRoom[index]);
  });
  const sides = titleSides(
    onScreen.map(({ point }) => point),
    onScreen.map(({ site }) => site.titleSize),
    NUMBERED_MARKER_RADIUS,
    { width: viewer.canvas.clientWidth, height: viewer.canvas.clientHeight },
  );
  onScreen.forEach(({ site }, index) => {
    const side = sides[index];
    const label = site.title.label;
    if (!side || !label) return;
    const { horizontal, vertical, offset } = TITLE_PLACEMENT[side];
    label.horizontalOrigin = new ConstantProperty(horizontal);
    label.verticalOrigin = new ConstantProperty(vertical);
    label.pixelOffset = new ConstantProperty(offset);
    site.title.show = true;
  });
}

interface DrawnLayer {
  layer: AgentLayer;
  source: GeoJsonDataSource;
  numbered: NumberedSite[];
  labelled: LabelledFeature[];
  linesAtDepth: { lines: LineOnGlobe[]; lineHeights: LineHeights } | null;
}

interface LabelledFeature {
  source: GeoJsonDataSource;
  label: MeasuredLabel;
  position: Cartesian3;
  entity: Entity;
}

function labelFeatures(source: GeoJsonDataSource, layer: AgentLayer): LabelledFeature[] {
  return measuredLabels(layer).map((label) => {
    const position = Cartesian3.fromDegrees(...label.position);
    const entity = source.entities.add({
      position,
      show: false,
      properties: label.properties ?? {},
      label: {
        ...titleGraphics(),
        text: label.text,
        verticalOrigin: label.gap === null ? VerticalOrigin.CENTER : VerticalOrigin.TOP,
        pixelOffset: new Cartesian2(0, label.gap ?? 0),
        heightReference: HeightReference.CLAMP_TO_GROUND,
        // cesium hides part of a label behind the terrain it stands on without this
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    return { source, label, position, entity };
  });
}

function isBeyondHorizon(position: Cartesian3, camera: Cartesian3): boolean {
  const towardsCamera = Cartesian3.subtract(camera, position, new Cartesian3());
  return Cartesian3.dot(position, towardsCamera) <= 0;
}

function placeLabels(viewer: Viewer, labelled: LabelledFeature[]): void {
  const onScreen = labelled.flatMap((feature) => {
    if (!feature.source.show || isBeyondHorizon(feature.position, viewer.camera.positionWC)) return [];
    const point = SceneTransforms.worldToWindowCoordinates(viewer.scene, feature.position);
    return point ? [{ feature, point }] : [];
  });
  const hasRoom = labelsWithRoom(
    onScreen.map(({ point }) => point),
    onScreen.map(({ feature }) => feature.label),
    { width: viewer.canvas.clientWidth, height: viewer.canvas.clientHeight },
  );
  const shown = new Set(onScreen.filter((_, index) => hasRoom[index]).map(({ feature }) => feature));
  for (const feature of labelled) feature.entity.show = shown.has(feature);
}

/**
 * Draws the agent's ui_spec layers and markers on a Cesium viewer, the viewer
 * pane or a compare pane. useCesium swaps the instance whenever the tab or the
 * pane's renderer changes, and renders again when it does, so every effect keys
 * on the instance and re-applies against the fresh one. Layers this pane hides
 * are left out of it.
 */
export function useAgentLayersCesium(
  viewerRef: MutableRefObject<Viewer | null>,
  paneIndex = VIEWER_PANE,
) {
  const layers = useAgentLayerStore((s) => s.layers);
  const rasterLayers = useAgentLayerStore((s) => s.rasterLayers);
  const markers = useAgentLayerStore((s) => s.markers);
  const generation = useAgentLayerStore((s) => s.generation);
  const frame = useAgentLayerStore((s) => s.frame);
  const order = useLayerOrder();
  const hiddenLayerIds = usePaneHiddenLayerIds(paneIndex);
  const paneLayers = useMemo(
    () => visibleLayers(layers).filter((layer) => !hiddenLayerIds.includes(layer.id)),
    [layers, hiddenLayerIds],
  );
  const viewer = viewerRef.current;
  const framedRef = useRef(FRAMED_AT_START_GENERATION);
  const drawnRef = useRef(new Map<AgentLayer, DrawnLayer>());

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;

    // drop our markers, then redraw from the store
    for (const e of viewer.entities.values.filter((e) => e.id.startsWith(MARKER_PREFIX))) {
      viewer.entities.remove(e);
    }
    for (const m of markers) {
      viewer.entities.add({
        id: `${MARKER_PREFIX}${m.id}`,
        position: Cartesian3.fromDegrees(m.lon, m.lat),
        point: { pixelSize: 10, color: Color.fromCssColorString(m.color) },
        label: m.label
          ? {
              text: m.label,
              font: '14px sans-serif',
              verticalOrigin: VerticalOrigin.BOTTOM,
              pixelOffset: new Cartesian2(0, -12),
            }
          : undefined,
      });
    }
  }, [markers, viewer]);

  // imagery layers live outside the dataSources collection, so they are added
  // and taken off by hand rather than swept by name like the vector ones
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    let cancelled = false;
    const added: ImageryLayer[] = [];

    // a rectangle goes on as imagery, which follows the terrain. a quad cannot
    // be imagery at all, so it goes on as a textured polygon at ground level
    const drawn = rasterLayers.filter((layer) => layer.visible);
    for (const layer of drawn.filter((layer) => !cornersAxisAligned(layer.corners))) {
      viewer.entities.add(quadOverlayEntity(layer));
    }

    const apply = async () => {
      for (const layer of drawn.filter((layer) => cornersAxisAligned(layer.corners))) {
        const provider = await SingleTileImageryProvider.fromUrl(layer.url, {
          rectangle: Rectangle.fromDegrees(...bboxOfCorners(layer.corners)),
        });
        if (cancelled || viewer.isDestroyed()) return;
        const imagery = addOrderedImagery(viewer, layer.id, provider);
        imagery.alpha = layer.opacity;
        added.push(imagery);
      }
    };

    void apply();
    return () => {
      cancelled = true;
      if (viewer.isDestroyed()) return;
      for (const imagery of added) {
        if (viewer.imageryLayers.contains(imagery)) viewer.imageryLayers.remove(imagery, true);
      }
      for (const entity of viewer.entities.values.filter((e) =>
        e.id.startsWith(OVERLAY_ENTITY_PREFIX),
      )) {
        viewer.entities.remove(entity);
      }
    };
  }, [rasterLayers, viewer]);

  useEffect(() => {
    if (viewer && !viewer.isDestroyed()) stackCesiumImagery(viewer, order);
  }, [order, viewer]);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    let cancelled = false;
    const drawn: DrawnLayer[] = [];
    const followTerrain = () => {
      for (const { layer, linesAtDepth } of drawnRef.current.values()) {
        if (linesAtDepth) void drawLineHeights(viewer, layer.id, linesAtDepth.lines, linesAtDepth.lineHeights);
      }
    };

    // Cesium has no scale range, so the camera height stands in for a zoom the
    // same way the shared camera reads it, and a layer outside its range is
    // simply not shown.
    const showForZoom = () => {
      if (viewer.isDestroyed()) return;
      const height = viewer.camera.positionCartographic?.height;
      if (height === undefined) return;
      const zoom = cameraZoom(height);
      for (const { layer, source } of drawn) source.show = drawnAtZoom(layer, zoom);
      const numbered = drawn.flatMap((layer) => layer.numbered);
      const labelled = drawn.flatMap((layer) => layer.labelled);
      if (numbered.length > 0) placeTitles(viewer, numbered);
      if (labelled.length > 0) placeLabels(viewer, labelled);
    };

    const apply = async () => {
      let last: GeoJsonDataSource | undefined;
      for (const layer of paneLayers) {
        const known = drawnRef.current.get(layer);
        if (known && viewer.dataSources.contains(known.source)) {
          drawn.push(known);
          if (!layer.liveFeed) last = known.source;
          continue;
        }
        const style = layerStyle(layer);
        const color = Color.fromCssColorString(layerColor(layer));
        const ds = await GeoJsonDataSource.load(layer.geojson, {
          stroke: style.stroked ? color : color.withAlpha(0),
          fill: color.withAlpha(style.filled ? style.opacity : 0),
          strokeWidth: style.lineWidth,
          markerColor: color,
        });
        if (cancelled || viewer.isDestroyed()) return;
        ds.name = `${PREFIX}${layer.id}`;
        const lineHeights = layer.style?.lineHeights;
        let linesAtDepth: DrawnLayer['linesAtDepth'] = null;
        if (lineHeights) {
          const lines = readLines(ds);
          if (lineHeights.from === 'depth') linesAtDepth = { lines, lineHeights };
          await drawLineHeights(viewer, layer.id, lines, lineHeights);
          if (cancelled || viewer.isDestroyed()) return;
        }
        await viewer.dataSources.add(ds);
        drawSizes(viewer, ds, layer);
        const added = { layer, source: ds, numbered: numberSites(ds, layer), labelled: labelFeatures(ds, layer), linesAtDepth };
        drawnRef.current.set(layer, added);
        drawn.push(added);
        if (!layer.liveFeed) last = ds;
      }
      // the earlier features stay until the new ones are loaded
      for (let i = viewer.dataSources.length - 1; i >= 0; i--) {
        const ds = viewer.dataSources.get(i);
        if (ds.name?.startsWith(PREFIX) && !drawn.some(({ source }) => source === ds)) viewer.dataSources.remove(ds);
      }
      drawnRef.current = new Map(drawn.map((entry) => [entry.layer, entry]));
      showForZoom();

      // Frame only when a new spec arrives, never on a plain renderer switch.
      // Top-down, matching MapLibre's fitBounds: the shared camera stores the
      // camera's ground point as the look-at center, which only holds untilted,
      // so a tilted frame here would shift the view on every renderer switch.
      if (generation === FRAMED_AT_START_GENERATION) framedRef.current = generation;
      if (drawn.length > 0 && (frame ?? last) && framedRef.current !== generation) {
        framedRef.current = generation;
        if (frame) {
          viewer.camera.flyTo({ destination: Rectangle.fromDegrees(...frame) });
        } else if (last) {
          await viewer
            .flyTo(last, { offset: new HeadingPitchRange(0, CesiumMath.toRadians(-90), 0) })
            .catch(() => undefined);
        }
      }
    };

    viewer.camera.changed.addEventListener(showForZoom);
    viewer.camera.moveEnd.addEventListener(showForZoom);
    viewer.scene.terrainProviderChanged.addEventListener(followTerrain);

    void apply();
    return () => {
      cancelled = true;
      if (viewer.isDestroyed()) return;
      viewer.camera.changed.removeEventListener(showForZoom);
      viewer.camera.moveEnd.removeEventListener(showForZoom);
      viewer.scene.terrainProviderChanged.removeEventListener(followTerrain);
    };
  }, [paneLayers, generation, frame, viewer]);
}
