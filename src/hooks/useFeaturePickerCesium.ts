import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import {
  type Viewer,
  Cartographic,
  Color,
  Entity,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  KeyboardEventModifier,
  Cesium3DTileFeature,
  Cesium3DTileVectorFeature,
  Math as CesiumMath,
  VoxelPrimitive,
  defined,
} from 'cesium';
import type { Cartesian2, Cesium3DTileset } from 'cesium';
import { useBimModeStore } from '../features/bim/store';
import { elementIdOf, useElementStore } from '../features/elements/store';
import { isPlacingLocalIfc } from '../features/localIfc/localIfc';
import { isPlacingLocalScan } from '../features/localScans/localScans';
import { SectionCapPick } from '../features/scene/sectionCut';
import { armedFaceClipTileset } from '../features/scene/tilesetSection';
import type { LonLat } from '../features/rasterTools/rasterOps';
import { voxelCellRows } from '../features/voxels/voxelPrimitive';
import { assetFeatureProperties, withAssetProperties } from '../live/assetFeatures';
import { ASSET_ID_PROPERTY } from '../live/types';
import { agentLayerId } from '../store/agentLayerNames';
import { useAgentLayerStore } from '../store/agentLayers';
import { useAppStore } from '../store/app';
import {
  clickFieldsOf,
  fieldRows,
  useFeaturePickerStore,
  toRow,
  propsToRows,
  type FeatureProp,
} from '../store/featurePicker';
import { useMeasureStore } from '../store/measure';
import { useTiles3dLayerStore, type Tiles3dLayer } from '../store/tiles3dLayers';
import { redrawGlobes } from '../viewer/redrawGlobes';
import { tileHighlightColor } from '../viewer/tilesetStyle';

const HIGHLIGHT_COLOR = tileHighlightColor();

/**
 * The tile feature the picker painted. One Cesium picker runs at a time, so it
 * is held here rather than in the hook, where the asset rule can put the
 * highlight back after a style has repainted every feature.
 */
let highlighted: Cesium3DTileFeature | null = null;
let colorBeforeHighlight: Color | null = null;

export function repaintPickedTileFeature(): void {
  if (highlighted) highlighted.color = HIGHLIGHT_COLOR;
}

function withPtolemyAssetRows(rows: FeatureProp[], assetId: string): FeatureProp[] {
  const layers = useAgentLayerStore.getState().layers;
  return withAssetProperties(rows, assetFeatureProperties(assetId, layers));
}

/**
 * The rows one picked tile feature shows: its own properties, and under them the
 * attributes of the ptolemy asset with the same asset id.
 */
function tileFeatureRows(feature: Cesium3DTileFeature): FeatureProp[] {
  const properties = feature.getPropertyIds().map((id) => [id, feature.getProperty(id)]);
  const rows = propsToRows(Object.fromEntries(properties));
  const assetId = feature.getProperty(ASSET_ID_PROPERTY);
  if (typeof assetId !== 'string') return rows;
  return withPtolemyAssetRows(rows, assetId);
}

function layerDrawing(tileset: Cesium3DTileset) {
  const { layers, loaded } = useTiles3dLayerStore.getState();
  return layers.find((layer) => loaded[layer.id] === tileset);
}

function dataSourceName(entity: Entity): string {
  const { owner } = entity.entityCollection;
  return 'name' in owner ? owner.name : '';
}

// opening the older version of a comparison as a model closes the comparison
function selectElementOf(layer: Tiles3dLayer, elementId: string, additive: boolean): void {
  const elements = useElementStore.getState();
  if (!layer.olderVersionOf) elements.openModel(layer);
  elements.selectElement(elementId, { additive, fromScene: true });
}

function pickTileFeature(picked: Cesium3DTileFeature, additive: boolean): void {
  const elementId = elementIdOf(picked);
  const layer = layerDrawing(picked.tileset);
  if (elementId !== undefined && layer) {
    selectElementOf(layer, elementId, additive);
  } else {
    colorBeforeHighlight = picked.color ? Color.clone(picked.color) : null;
    picked.color = HIGHLIGHT_COLOR;
    highlighted = picked;
    redrawGlobes();
  }
  // setSelected opens Feature Info, which replaces the panel showing this element
  if (useAppStore.getState().activePanel === 'modelElements' && elementId !== undefined) return;
  useFeaturePickerStore.getState().setSelected(tileFeatureRows(picked));
}

function pickSectionCap({ tileset, elementId }: SectionCapPick, additive: boolean): void {
  const layer = layerDrawing(tileset);
  if (!layer) throw new Error(`A section cap of element ${elementId} is drawn on a tileset no layer draws.`);
  selectElementOf(layer, elementId, additive);
  if (useAppStore.getState().activePanel === 'modelElements') return;
  useFeaturePickerStore
    .getState()
    .setSelected(withPtolemyAssetRows([toRow(ASSET_ID_PROPERTY, elementId)], elementId));
}

export function groundAt({ camera, scene }: Viewer, position: Cartesian2): LonLat | null {
  const ray = camera.getPickRay(position);
  const ground = ray && scene.globe.pick(ray, scene);
  if (!ground) return null;
  const { longitude, latitude } = Cartographic.fromCartesian(ground);
  return [CesiumMath.toDegrees(longitude), CesiumMath.toDegrees(latitude)];
}

/**
 * Cesium binding for the feature picker (ported from vanilla feature-picker.js).
 * While the picker is enabled, a left click reads the clicked feature's
 * properties into the store. 3D Tiles features are also highlighted, and the
 * original colour is restored when another feature is picked or the picker is
 * disabled. Vector entities (GeoJSON loaded by the agent or sql_query) carry
 * their properties in an entity property bag instead.
 */
export function useFeaturePickerCesium(
  viewerRef: MutableRefObject<Viewer | null>,
) {
  const handlerRef = useRef<ScreenSpaceEventHandler | null>(null);
  // A renderer switch destroys and rebuilds the viewer, so rebind to the new
  // one — a handler left on the old canvas silently stops picking.
  const renderer = useAppStore((s) => s.renderer);
  const activeTab = useAppStore((s) => s.activeTab);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;

    const clearHighlight = () => {
      if (highlighted) {
        highlighted.color = colorBeforeHighlight ?? Color.WHITE;
        highlighted = null;
        colorBeforeHighlight = null;
        redrawGlobes();
      }
    };

    const enable = (v: Viewer) => {
      if (handlerRef.current) return;
      const handler = new ScreenSpaceEventHandler(v.scene.canvas);
      const onClick = (position: Cartesian2, additive: boolean) => {
        if (armedFaceClipTileset() || isPlacingLocalIfc() || isPlacingLocalScan()) return;
        if (useMeasureStore.getState().mode !== null) return;
        // walking takes every left click as a floor to stand on
        if (useBimModeStore.getState().navigation === 'walk') return;
        if (useAppStore.getState().activePanel === 'walk') return;
        clearHighlight();
        useFeaturePickerStore.getState().setPlace(groundAt(v, position));
        const picked = v.scene.pick(position);
        const isTileFeature =
          picked instanceof Cesium3DTileFeature || picked instanceof Cesium3DTileVectorFeature;
        if (isTileFeature) {
          pickTileFeature(picked, additive);
          return;
        }
        if (defined(picked) && picked.id instanceof SectionCapPick) {
          pickSectionCap(picked.id, additive);
          return;
        }
        if (!additive) useElementStore.getState().clearSelection();
        if (defined(picked) && picked.primitive instanceof VoxelPrimitive) {
          const cell = v.scene.pickVoxel(position);
          useFeaturePickerStore.getState().setSelected(cell ? voxelCellRows(cell) : null);
          return;
        }
        if (defined(picked) && picked.id instanceof Entity) {
          const entity: Entity = picked.id;
          const bag = entity.properties?.getValue(v.clock.currentTime) ?? {};
          const clickFields = clickFieldsOf(agentLayerId(dataSourceName(entity)));
          const rows = clickFields ? fieldRows(bag, clickFields) : propsToRows(bag);
          // GeoJSON entities usually carry `name` in the bag already; a second
          // row would duplicate it (and its React key).
          if (!clickFields && entity.name && !rows.some((r) => r.id === 'name')) {
            rows.unshift(toRow('name', entity.name));
          }
          useFeaturePickerStore
            .getState()
            .setSelected(rows.length > 0 ? rows : [toRow('(no properties)', '')]);
        } else {
          useFeaturePickerStore.getState().setSelected(null);
        }
      };
      handler.setInputAction((click: { position: Cartesian2 }) => {
        onClick(click.position, false);
      }, ScreenSpaceEventType.LEFT_CLICK);
      for (const modifier of [KeyboardEventModifier.SHIFT, KeyboardEventModifier.CTRL]) {
        handler.setInputAction(
          (click: { position: Cartesian2 }) => {
            onClick(click.position, true);
          },
          ScreenSpaceEventType.LEFT_CLICK,
          modifier,
        );
      }

      // Hover affordance — Cesium has no picking cursor of its own.
      handler.setInputAction((movement: { endPosition: Cartesian2 }) => {
        const over = defined(v.scene.pick(movement.endPosition));
        v.scene.canvas.style.cursor = over ? 'pointer' : '';
      }, ScreenSpaceEventType.MOUSE_MOVE);

      handlerRef.current = handler;
    };

    const disable = () => {
      if (handlerRef.current) {
        handlerRef.current.destroy();
        handlerRef.current = null;
        useElementStore.getState().clearSelection();
      }
      const v = viewerRef.current;
      if (v && !v.isDestroyed()) v.scene.canvas.style.cursor = '';
      clearHighlight();
    };

    // Apply the current state immediately, then react to changes.
    if (useFeaturePickerStore.getState().enabled) enable(viewer);

    const unsub = useFeaturePickerStore.subscribe((state) => {
      const v = viewerRef.current;
      if (!v || v.isDestroyed()) return;
      if (state.enabled) enable(v);
      else disable();
    });

    return () => {
      unsub();
      disable();
    };
  }, [viewerRef, renderer, activeTab]);
}
