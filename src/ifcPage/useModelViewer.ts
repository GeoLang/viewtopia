import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  Cartesian3,
  Cesium3DTileFeature,
  Color,
  HeadingPitchRange,
  KeyboardEventModifier,
  Math as CesiumMath,
  PerspectiveFrustum,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  Transforms,
  Viewer,
} from 'cesium';
import type { BoundingSphere } from 'cesium';
import { endStoreyView, enterBimMode, setBimNavigation } from '../features/bim/bimMode';
import { setEdgesShown } from '../features/bim/edges';
import { requireBimSession } from '../features/bim/store';
import { removeSection } from '../features/bim/storeys';
import { useBimNavigationCesium } from '../features/bim/useBimNavigationCesium';
import { elementIdOf, useElementStore } from '../features/elements/store';
import { useElementStyleCesium } from '../features/elements/useElementStyleCesium';
import { armedFaceClipTileset, clearTilesetSection } from '../features/scene/tilesetSection';
import { useFaceClipCesium } from '../features/scene/useFaceClipCesium';
import { useMeasureCesium } from '../hooks/useMeasureCesium';
import { useTilesets3dCesium } from '../hooks/useTilesets3dCesium';
import { useAppStore } from '../store/app';
import { useMeasureStore } from '../store/measure';
import { useTiles3dLayerStore } from '../store/tiles3dLayers';
import { setActiveCesiumViewer } from '../viewer/registry';

const FIRST_VIEW_HEADING_DEGREES = 30;
const FIRST_VIEW_PITCH_DEGREES = -30;
const FIRST_VIEW_RANGE_IN_RADII = 2.5;
// cesium's Camera starts with this angle
const FIRST_VIEW_FIELD_OF_VIEW_DEGREES = 60;

function selectPickedElement(viewer: Viewer, { position }: ScreenSpaceEventHandler.PositionedEvent, additive: boolean) {
  if (armedFaceClipTileset() || useMeasureStore.getState().mode) return;
  const elements = useElementStore.getState();
  const picked: unknown = viewer.scene.pick(position);
  const id = picked instanceof Cesium3DTileFeature ? elementIdOf(picked) : undefined;
  if (id !== undefined) elements.selectElement(id, { additive, fromScene: true });
  else if (!additive) elements.clearSelection();
}

export function orbitAroundSphere(viewer: Viewer, { center, radius }: BoundingSphere): void {
  viewer.camera.constrainedAxis = Cartesian3.UNIT_Z;
  viewer.camera.lookAtTransform(
    Transforms.eastNorthUpToFixedFrame(center),
    new HeadingPitchRange(
      CesiumMath.toRadians(FIRST_VIEW_HEADING_DEGREES),
      CesiumMath.toRadians(FIRST_VIEW_PITCH_DEGREES),
      radius * FIRST_VIEW_RANGE_IN_RADII,
    ),
  );
}

export function resetModelView(): void {
  const { viewer, tileset } = requireBimSession();
  const measuring = useMeasureStore.getState();
  measuring.setMode(null);
  measuring.clearAll();
  endStoreyView();
  const elements = useElementStore.getState();
  elements.showHidden();
  elements.endIsolation();
  elements.clearSelection();
  elements.setColorById(null);
  removeSection();
  clearTilesetSection(tileset, () => viewer.scene.requestRender());
  viewer.camera.cancelFlight();
  setBimNavigation('orbit');
  setEdgesShown({ shown: true });
  const { frustum } = viewer.camera;
  if (frustum instanceof PerspectiveFrustum) frustum.fov = CesiumMath.toRadians(FIRST_VIEW_FIELD_OF_VIEW_DEGREES);
  orbitAroundSphere(viewer, tileset.boundingSphere);
}

export function useModelViewer(containerRef: RefObject<HTMLDivElement | null>): void {
  const viewerRef = useRef<Viewer | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    // the section panel and the model hooks draw only while the app shows its cesium globe
    useAppStore.setState({ renderer: 'cesium', activeTab: 'globe' });
    const created = new Viewer(containerRef.current, {
      animation: false,
      baseLayer: false,
      baseLayerPicker: false,
      // cesium draws its ion logo in the credit container
      creditContainer: document.createElement('div'),
      fullscreenButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      navigationHelpButton: false,
      sceneModePicker: false,
      selectionIndicator: false,
      skyAtmosphere: false,
      skyBox: false,
      timeline: false,
    });
    created.scene.globe.show = false;
    created.scene.backgroundColor = Color.fromCssColorString('#161b22');
    // cesium's viewer flies to a double-clicked entity, such as a measured point
    created.screenSpaceEventHandler.removeInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    const clicks = new ScreenSpaceEventHandler(created.scene.canvas);
    clicks.setInputAction(
      (click: ScreenSpaceEventHandler.PositionedEvent) => selectPickedElement(created, click, false),
      ScreenSpaceEventType.LEFT_CLICK,
    );
    for (const modifier of [KeyboardEventModifier.CTRL, KeyboardEventModifier.SHIFT]) {
      clicks.setInputAction(
        (click: ScreenSpaceEventHandler.PositionedEvent) => selectPickedElement(created, click, true),
        ScreenSpaceEventType.LEFT_CLICK,
        modifier,
      );
    }
    viewerRef.current = created;
    setActiveCesiumViewer(created);
    setViewer(created);
    return () => {
      clicks.destroy();
      setActiveCesiumViewer(null);
      viewerRef.current = null;
      created.destroy();
    };
  }, [containerRef]);

  useTilesets3dCesium(viewerRef);
  useElementStyleCesium();
  useFaceClipCesium(viewerRef);
  useMeasureCesium(viewerRef);
  useBimNavigationCesium();

  const model = useElementStore((state) => state.model);
  const tileset = useTiles3dLayerStore((state) => (model ? state.loaded[model.layerId] : undefined));
  useEffect(() => {
    if (!viewer || !model || !tileset) return;
    enterBimMode({ viewer, tileset, model, navigation: 'orbit' });
    setEdgesShown({ shown: true });
    orbitAroundSphere(viewer, tileset.boundingSphere);
  }, [viewer, model, tileset]);
}
