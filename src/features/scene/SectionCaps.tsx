import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { Text } from '@mantine/core';
import type { Cesium3DTileset } from 'cesium';
import { create } from 'zustand';
import { appearanceOf, elementSetsOf, tiletopiaAssetId, useElementStore, type BrowserModel } from '../elements/store';
import { placementOf, useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { elementIsShown } from '../../viewer/tilesetStyle';
import { fetchSectionCut, sectionCapPrimitives, type CutHalfSpace, type CutPlane, type SectionCut } from './sectionCut';
import {
  readClippingBoxPlanes,
  readFacePlanes,
  readTilesetSection,
  sectionFrameIsRootFrame,
  subscribeTilesetSections,
  tilesetSectionChangeCount,
  type FacePlane,
  type TilesetSection,
} from './tilesetSection';

export const SECTION_REQUEST_DELAY_MILLISECONDS = 300;

type CapRequest =
  | { kind: 'waiting' }
  | { kind: 'answered'; tileset: Cesium3DTileset; cut: SectionCut }
  | { kind: 'failed'; message: string };

const WAITING: CapRequest = { kind: 'waiting' };

const useCapRequestStore = create<{ requestsByKey: Record<string, CapRequest> }>(() => ({
  requestsByKey: {},
}));

function setCapRequest(key: string, request: CapRequest): void {
  useCapRequestStore.setState(({ requestsByKey }) => ({
    requestsByKey: { ...requestsByKey, [key]: request },
  }));
}

function dropCapRequest(key: string): void {
  useCapRequestStore.setState(({ requestsByKey }) => {
    const rest = { ...requestsByKey };
    delete rest[key];
    return { requestsByKey: rest };
  });
}

function requestsForLayer(requestsByKey: Record<string, CapRequest>, layerId: string): CapRequest[] {
  const prefix = `${layerId}:`;
  return Object.entries(requestsByKey).flatMap(([key, request]) => (key.startsWith(prefix) ? [request] : []));
}

interface CapPlane {
  id: string;
  section: TilesetSection | null;
  face: FacePlane | null;
}

function removedSide(plane: CapPlane): CutHalfSpace {
  if (plane.face) return { normal: plane.face.normal, offset: plane.face.offset };
  const section = plane.section;
  if (!section) return { normal: [0, 0, 1], offset: 0 };
  const index = section.axis === 'x' ? 0 : section.axis === 'y' ? 1 : 2;
  const normal: [number, number, number] = [0, 0, 0];
  normal[index] = section.flip ? -1 : 1;
  return { normal, offset: section.flip ? -section.position : section.position };
}

function useBrowserModel(layerId: string): BrowserModel | null {
  return useElementStore(({ browserModels, olderVersion }) => {
    const older = olderVersion?.layerId === layerId ? olderVersion.browserModel : null;
    return browserModels.get(layerId) ?? older;
  });
}

function ModelSectionCaps({
  layer,
  tileset,
  plane,
  clippers,
}: {
  layer: Tiles3dLayer;
  tileset: Cesium3DTileset;
  plane: CapPlane;
  clippers: readonly CutHalfSpace[];
}) {
  const { id: layerId, visible } = layer;
  const requestKey = `${layerId}:${plane.id}`;
  const browserModel = useBrowserModel(layerId);
  const assetId = tiletopiaAssetId(layer.url);
  const readCut = useMemo(() => {
    if (browserModel) return browserModel.readSectionCut;
    if (assetId === null) return null;
    return (cut: CutPlane, signal: AbortSignal) => fetchSectionCut(assetId, cut, signal);
  }, [browserModel, assetId]);
  const request = useCapRequestStore((state) => state.requestsByKey[requestKey]);
  const selected = useElementStore((state) => elementSetsOf(state, layerId).selected);
  const hidden = useElementStore((state) => elementSetsOf(state, layerId).hidden);
  const isolated = useElementStore((state) => elementSetsOf(state, layerId).isolated);
  const suppressed = useElementStore((state) =>
    state.model?.layerId === layerId ? state.suppressed : browserModel?.hiddenRooms,
  );
  const notBuilt = useElementStore((state) => appearanceOf(state, layerId).notBuilt);
  const colorById = useElementStore((state) =>
    state.olderVersion?.layerId === layerId ? state.olderVersion.shownColorById : appearanceOf(state, layerId).colorById,
  );
  const onlyColoredAreShown = useElementStore((state) => state.olderVersion?.layerId === layerId);
  const flip = plane.section?.flip ?? false;
  const axis = plane.section?.axis;
  const position = plane.section?.position;
  const [normalX, normalY, normalZ] = plane.face?.normal ?? [];
  const faceOffset = plane.face?.offset;
  const clippersJson = JSON.stringify(clippers);

  useEffect(() => () => dropCapRequest(requestKey), [requestKey]);

  useEffect(() => {
    if (!readCut) return;
    setCapRequest(requestKey, WAITING);
    const abort = new AbortController();
    const timer = setTimeout(() => {
      const query: CutPlane =
        normalX !== undefined && normalY !== undefined && normalZ !== undefined && faceOffset !== undefined
          ? { normal: [normalX, normalY, normalZ], offset: faceOffset }
          : { axis: axis ?? 'z', position: position ?? 0 };
      readCut(query, abort.signal)
        .then((cut) => {
          if (!abort.signal.aborted) setCapRequest(requestKey, { kind: 'answered', tileset, cut });
        })
        .catch((failure: unknown) => {
          if (abort.signal.aborted) return;
          setCapRequest(requestKey, {
            kind: 'failed',
            message: failure instanceof Error ? failure.message : String(failure),
          });
        });
    }, SECTION_REQUEST_DELAY_MILLISECONDS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [requestKey, tileset, readCut, axis, position, normalX, normalY, normalZ, faceOffset]);

  const answer = request?.kind === 'answered' ? request : null;

  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (!answer || !viewer || !visible) return;
    const polygons = answer.cut.polygons.filter(({ elementId }) => {
      if (onlyColoredAreShown) return colorById?.has(elementId);
      return elementIsShown(elementId, { hidden, isolated, notBuilt, suppressed });
    });
    const primitives = sectionCapPrimitives({
      tileset: answer.tileset,
      cut: { ...answer.cut, polygons },
      flip,
      selected,
      colorById,
      clippers: JSON.parse(clippersJson),
    });
    for (const primitive of primitives) viewer.scene.primitives.add(primitive);
    viewer.scene.requestRender();
    return () => {
      // a renderer switch destroys the viewer and every primitive in it
      if (viewer.isDestroyed()) return;
      for (const primitive of primitives) viewer.scene.primitives.remove(primitive);
      viewer.scene.requestRender();
    };
  }, [
    answer,
    flip,
    visible,
    selected,
    hidden,
    isolated,
    suppressed,
    notBuilt,
    colorById,
    onlyColoredAreShown,
    clippersJson,
  ]);

  return null;
}

export function SectionCapsOnGlobe() {
  useSyncExternalStore(subscribeTilesetSections, tilesetSectionChangeCount);
  const layers = useTiles3dLayerStore((state) => state.layers);
  const loaded = useTiles3dLayerStore((state) => state.loaded);
  return (
    <>
      {layers.map((layer) => {
        const tileset = loaded[layer.id];
        if (!tileset) return null;
        const section = readTilesetSection(tileset);
        if (!sectionFrameIsRootFrame(tileset)) return null;
        const planes: CapPlane[] = [
          ...(section?.enabled ? [{ id: 'axis', section, face: null }] : []),
          ...[...readFacePlanes(tileset), ...readClippingBoxPlanes(tileset)].map((face) => ({
            id: face.id,
            section: null,
            face,
          })),
        ];
        if (planes.length === 0) return null;
        return planes.map((plane) => (
          <ModelSectionCaps
            key={`${layer.id}:${plane.id}:${JSON.stringify(placementOf(layer, layers))}`}
            layer={layer}
            tileset={tileset}
            plane={plane}
            clippers={planes.filter((other) => other.id !== plane.id).map(removedSide)}
          />
        ));
      })}
    </>
  );
}

export function SectionCapNote({
  layer,
  tileset,
  enabled,
}: {
  layer: Tiles3dLayer;
  tileset: Cesium3DTileset;
  enabled: boolean;
}) {
  const requestsByKey = useCapRequestStore((state) => state.requestsByKey);
  const browserModel = useBrowserModel(layer.id);
  const requests = requestsForLayer(requestsByKey, layer.id);
  const request = requests.find((known) => known.kind === 'failed')
    ?? requests.find((known) => known.kind === 'waiting')
    ?? requests.find((known) => known.kind === 'answered')
    ?? WAITING;

  if (!browserModel && tiletopiaAssetId(layer.url) === null) {
    return (
      <Text size="xs" c="dimmed" data-testid="model-section-cap-note">
        Only a model stored in tiletopia gets a filled cut, so this cut stays open and walls and slabs show
        their insides.
      </Text>
    );
  }
  if (!sectionFrameIsRootFrame(tileset)) {
    return (
      <Text size="xs" c="dimmed" data-testid="model-section-cap-note">
        This model's coordinates are earth-fixed, so its axes here are east, north and up, and tiletopia
        fills a cut only along the axes the model is stored in. The cut stays open.
      </Text>
    );
  }
  if (!enabled) return null;
  if (request.kind === 'failed') {
    return (
      <Text size="xs" c="red" data-testid="model-section-cap-error">
        {request.message}
      </Text>
    );
  }
  if (request.kind === 'waiting') {
    return (
      <Text size="xs" c="dimmed" data-testid="model-section-cap-note">
        {browserModel ? 'Filling the cut.' : 'Reading the cut from tiletopia.'}
      </Text>
    );
  }
  const dropped = request.cut.openChainsDropped;
  if (dropped === 0) return null;
  return (
    <Text size="xs" c="dimmed" data-testid="model-section-cap-note">
      {dropped === 1
        ? '1 outline of the cut did not close and stays open.'
        : `${dropped} outlines of the cut did not close and stay open.`}
    </Text>
  );
}
