import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import {
  ArcType,
  Cartesian3,
  Matrix4,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  type Cartesian2,
  type Cesium3DTileset,
  type Entity,
  type Viewer,
} from 'cesium';
import { notifications } from '@mantine/notifications';
import { useToolClicksCesium } from '../../hooks/useToolClicksCesium';
import type { ToolClickHandlers, ToolModeStore } from '../../hooks/useToolClicksMapLibre';
import { failureText } from '../../ifcPage/openIfcModels';
import { colorStyle, type ColorMode } from '../../scanPage/scanColors';
import { drawMarks, scanPositionAt } from '../../scanPage/scanScene';
import type { MapPlace } from '../../scanPage/scanViewer';
import { useAppStore } from '../../store/app';
import { useLayerLoadErrorStore } from '../../store/layerLoadErrors';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { setTilesetStyleInputs } from '../../viewer/tilesetStyle';
import { groundUnder } from '../localIfc/LocalIfcPlacePrompt';
import {
  changeLocalScan,
  findLocalScan,
  findProjections,
  isPlacingLocalScan,
  selectedLocalScan,
  useLocalScanStore,
  type LocalScan,
} from './localScans';
import { standOnGround } from './standOnGround';

const placingMode: ToolModeStore = {
  getState: () => ({ mode: isPlacingLocalScan() }),
  subscribe: (listener) => useLocalScanStore.subscribe(() => listener({ mode: isPlacingLocalScan() })),
};

const placingClicks: ToolClickHandlers = {
  onClick: (longitude, latitude) => void findProjections({ longitude, latitude }),
  onDoubleClick: () => {},
};

async function readPointAt(viewer: Viewer, { layerId, reader }: LocalScan, position: Cartesian2): Promise<void> {
  const tileset = useTiles3dLayerStore.getState().loaded[layerId];
  const picked = tileset && scanPositionAt(viewer.scene, tileset, position);
  if (!picked) return;
  const toReader = Matrix4.inverseTransformation(tileset.modelMatrix, new Matrix4());
  const { x, y, z } = Matrix4.multiplyByPoint(toReader, picked, new Cartesian3());
  try {
    changeLocalScan(layerId, { point: await reader.ask({ kind: 'nearest', mapPosition: [x, y, z] }) });
  } catch (failure) {
    if (!findLocalScan(layerId)) return;
    notifications.show({ title: 'The point is not read', message: failureText(failure), color: 'red' });
  }
}

function useScansOnTerrain(viewer: Viewer | null): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const standAllOnGround = async () => {
      const { loaded } = useTiles3dLayerStore.getState();
      for (const { layerId } of useLocalScanStore.getState().scans) {
        const tileset = loaded[layerId];
        if (!tileset) continue;
        changeLocalScan(layerId, { point: null });
        await standOnGround(viewer, layerId, tileset);
      }
    };
    const stopFollowingTerrain = viewer.scene.terrainProviderChanged.addEventListener(() => void standAllOnGround());
    const stopFollowingRetries = useLayerLoadErrorStore.subscribe(({ reloadRequests }, previous) => {
      if (reloadRequests !== previous.reloadRequests) void standAllOnGround();
    });
    return () => {
      stopFollowingTerrain();
      stopFollowingRetries();
    };
  }, [viewer]);
}

function useScanColors(): void {
  const scans = useLocalScanStore((state) => state.scans);
  const loaded = useTiles3dLayerStore((state) => state.loaded);
  const drawnModes = useRef(new WeakMap<Cesium3DTileset, ColorMode>());
  useEffect(() => {
    for (const { layerId, colorMode, summary, placed } of scans) {
      const tileset = loaded[layerId];
      if (!tileset || drawnModes.current.get(tileset) === colorMode) continue;
      drawnModes.current.set(tileset, colorMode);
      setTilesetStyleInputs(tileset, { base: colorStyle(colorMode, summary, placed) });
    }
  }, [scans, loaded]);
}

function useScanMarks(viewer: Viewer | null, scan: LocalScan | undefined): void {
  const scanToPlace = useLocalScanStore((state) => state.scanToPlace);
  const tileset = useTiles3dLayerStore((state) => scan && state.loaded[scan.layerId]);
  const point = scan?.point;
  const clickedPlace = scanToPlace?.clickedPlace;
  const chosen = scanToPlace?.chosen;
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const { entities } = viewer;
    let marks: Entity[] = [];
    if (clickedPlace) {
      const atHeightZero = ({ longitude, latitude }: MapPlace) => Cartesian3.fromDegrees(longitude, latitude);
      const places = [clickedPlace, chosen].filter((place) => place != null);
      marks = drawMarks(entities, places.map(atHeightZero), ArcType.GEODESIC);
    } else if (point && tileset) {
      const inReader = Cartesian3.fromArray(point.mapPosition);
      const onGlobe = Matrix4.multiplyByPoint(tileset.modelMatrix, inReader, inReader);
      marks = drawMarks(entities, [onGlobe], ArcType.NONE);
    }
    return () => {
      if (viewer.isDestroyed()) return;
      for (const mark of marks) entities.remove(mark);
    };
  }, [viewer, clickedPlace, chosen, point, tileset]);
}

export function useLocalScansCesium(viewerRef: MutableRefObject<Viewer | null>): void {
  const viewer = viewerRef.current;
  const isPanelOpen = useAppStore((state) => state.activePanel === 'localScan');
  const selected = useLocalScanStore(selectedLocalScan);
  const isPlacing = useLocalScanStore((state) => state.scanToPlace !== null);
  const shown = isPanelOpen ? selected : undefined;
  const readLayerId = isPlacing ? undefined : shown?.layerId;

  useScansOnTerrain(viewer);
  useScanColors();
  useScanMarks(viewer, shown);
  useToolClicksCesium(viewerRef, placingMode, placingClicks, groundUnder);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !readLayerId) return;
    const clicks = new ScreenSpaceEventHandler(viewer.scene.canvas);
    clicks.setInputAction(({ position }: ScreenSpaceEventHandler.PositionedEvent) => {
      const scan = selectedLocalScan(useLocalScanStore.getState());
      if (scan) void readPointAt(viewer, scan, position);
    }, ScreenSpaceEventType.LEFT_CLICK);
    return () => clicks.destroy();
  }, [viewer, readLayerId]);
}
