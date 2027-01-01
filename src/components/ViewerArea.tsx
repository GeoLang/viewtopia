import { useEffect, useCallback, type CSSProperties } from 'react';
import { Box } from '@mantine/core';
import { Cartesian2, Cartesian3, Cartographic, Math as CesiumMath } from 'cesium';
import { useAppStore } from '../store/app';
import { useDrawStore } from '../store/draw';
import { useMeasureStore } from '../store/measure';
import { useSplitViewStore, paneLayout, VIEWER_PANE } from '../store/splitView';
import { DatasetAttributions } from '../features/attribution/DatasetAttributions';
import { useSpaceTimeStore } from '../features/spacetime/store';
import { useCesium } from '../hooks/useCesium';
import { useMapLibre } from '../hooks/useMapLibre';
import { useDeckOverlay } from '../hooks/useDeckOverlay';
import { fitLeafletToContainer, useLeaflet } from '../hooks/useLeaflet';
import { useSpaceTimeTracks } from '../hooks/useSpaceTimeTracks';
import { useSpaceTimeDeckLayers } from '../hooks/useSpaceTimeDeckLayers';
import { useSpaceTimeCesium } from '../hooks/useSpaceTimeCesium';
import { useSpaceTimeCubeCamera } from '../hooks/useSpaceTimeCubeCamera';
import { useSpaceTimeAnalysisDeckLayers } from '../hooks/useSpaceTimeAnalysisDeckLayers';
import { useBuildingsCesium } from '../hooks/useBuildingsCesium';
import { useBuildingsMapLibre } from '../hooks/useBuildingsMapLibre';
import { useHeatmapsMapLibre } from '../hooks/useHeatmapsMapLibre';
import { useAgentLayersCesium } from '../hooks/useAgentLayersCesium';
import { useAgentLayersMapLibre } from '../hooks/useAgentLayersMapLibre';
import { useAssetColorsCesium } from '../hooks/useAssetColorsCesium';
import { BimModeBadge } from '../features/bim/BimModeBadge';
import { useBimNavigationCesium } from '../features/bim/useBimNavigationCesium';
import { WalkOnGlobe } from '../features/walk/WalkOnGlobe';
import { useElementStyleCesium } from '../features/elements/useElementStyleCesium';
import { ElementEditPreviews } from '../features/scene/ElementEditPreviews';
import { ClippingBoxesOnGlobe } from '../features/scene/ClippingBoxes';
import { SectionCapsOnGlobe } from '../features/scene/SectionCaps';
import { useAssetColorsMapLibre } from '../hooks/useAssetColorsMapLibre';
import { UndergroundView } from '../features/scene/UndergroundView';
import { useLocalRastersLeaflet } from '../features/localRasters/useLocalRastersLeaflet';
import { useAgentLayersLeaflet } from '../hooks/useAgentLayersLeaflet';
import { useOgcLayersCesium } from '../hooks/useOgcLayersCesium';
import { useTilesets3dCesium } from '../hooks/useTilesets3dCesium';
import { useOgcLayersMapLibre } from '../hooks/useOgcLayersMapLibre';
import { useDrawCesium } from '../hooks/useDrawCesium';
import { useDrawMapLibre } from '../hooks/useDrawMapLibre';
import { useWatchRegionsMapLibre } from '../hooks/useWatchRegionsMapLibre';
import { useAnnotationsCesium } from '../hooks/useAnnotationsCesium';
import { useAnnotationsMapLibre } from '../hooks/useAnnotationsMapLibre';
import { useAnnotationsLeaflet } from '../hooks/useAnnotationsLeaflet';
import { useFaceClipCesium } from '../features/scene/useFaceClipCesium';
import { useMeasureCesium } from '../hooks/useMeasureCesium';
import { useFeaturePickerCesium } from '../hooks/useFeaturePickerCesium';
import { useFeaturePickerMapLibre } from '../hooks/useFeaturePickerMapLibre';
import { useMeasureMapLibre } from '../hooks/useMeasureMapLibre';
import { LocalIfcPlacePrompt, usePlaceLocalIfcCesium } from '../features/localIfc/LocalIfcPlacePrompt';
import { useLocalIfcRooms } from '../features/localIfc/useLocalIfcRooms';
import { LocalScanPlacePrompt } from '../features/localScans/LocalScanPlacePrompt';
import { useLocalScansCesium } from '../features/localScans/useLocalScansCesium';
import { useMapPointPickStore } from '../features/rasterTools/mapPointPick';
import { usePlacesOnMap } from '../features/rasterTools/usePlacesOnMap';
import { useShareLinkHash } from '../hooks/useShareLinkHash';
import { MapCommentsOverlay } from '../live/MapCommentsOverlay';
import { CesiumNavControl } from './CesiumNavControl';
import { Minimap } from './Minimap';
import { NoWebglNotice } from './NoWebglNotice';
import { CoordReadout } from './CoordReadout';
import { AssetTimeBar } from '../live/AssetTimeBar';
import { setPanelDockElement } from './PanelCard';
import { ContextMenu } from './ContextMenu';
import { BasemapRendererControl } from './BasemapRendererControl';
import { SplitPane } from './SplitPane';

const PANE_BORDER = '2px solid var(--mantine-color-dark-5)';

/** What each pane is addressed by, in pane index order. */
const PANE_TEST_IDS = [
  'viewer-pane-left',
  'viewer-pane-right',
  'viewer-pane-bottom-left',
  'viewer-pane-bottom-right',
];

/**
 * A frame over the pane the basemap and renderer pickers style. Pointer
 * transparent, so the pane under it still takes the click that picked it.
 */
function ActivePaneFrame() {
  return (
    <div
      data-testid="active-pane-frame"
      style={{
        position: 'absolute',
        inset: 0,
        border: '2px solid var(--mantine-color-violet-5)',
        pointerEvents: 'none',
        zIndex: 1,
      }}
    />
  );
}

/** Where a pane sits in a columns by rows tiling of the viewer area. */
function paneBox(index: number, columns: number, rows: number): CSSProperties {
  const column = index % columns;
  const row = Math.floor(index / columns);
  return {
    position: 'absolute',
    left: `${(column * 100) / columns}%`,
    top: `${(row * 100) / rows}%`,
    width: `${100 / columns}%`,
    height: `${100 / rows}%`,
    borderLeft: column > 0 ? PANE_BORDER : undefined,
    borderTop: row > 0 ? PANE_BORDER : undefined,
  };
}

export function ViewerArea() {
  const { activeTab, renderer, activePanel } = useAppStore();
  const splitActive = useSplitViewStore((s) => s.active);
  const swipeAt = useSplitViewStore((s) => s.swipeAt);
  const comparePanes = useSplitViewStore((s) => s.comparePanes);
  const activePane = useSplitViewStore((s) => s.activePane);
  const setActivePane = useSplitViewStore((s) => s.setActivePane);
  const layout = paneLayout(comparePanes.length + 1);
  // a swipe overlays two panes instead of tiling them, so it needs exactly two
  const swipe = splitActive && swipeAt !== null && comparePanes.length === 1;
  const tiled = splitActive && !swipe;
  const columns = tiled ? 2 : 1;
  const rows = tiled && layout === 'grid' ? 2 : 1;
  const setCursorCoords = useAppStore((s) => s.setCursorCoords);
  const showContextMenu = useAppStore((s) => s.showContextMenu);
  const hideContextMenu = useAppStore((s) => s.hideContextMenu);
  const flyToTarget = useSpaceTimeStore((s) => s.flyToTarget);
  const clearFlyTo = useSpaceTimeStore((s) => s.clearFlyTo);
  const drawModeActive = useDrawStore((s) => s.mode !== null);
  const measureModeActive = useMeasureStore((s) => s.mode !== null);
  const pointPickActive = useMapPointPickStore((s) => s.mode !== null);
  const toolCursorActive =
    drawModeActive || measureModeActive || pointPickActive || activePanel === 'walk';

  // Initialize all viewer engines (they mount into DOM containers below)
  const cesiumRef = useCesium({ containerId: 'cesium-container' });
  const maplibreRef = useMapLibre({ containerId: 'maplibre-container' });
  const leafletRef = useLeaflet({ containerId: 'leaflet-container' });

  // deck.gl draws through the MapLibre map, so it needs the map to exist first
  useDeckOverlay(maplibreRef);

  // Render spacetime tracks on all renderers
  useSpaceTimeTracks(maplibreRef);
  useSpaceTimeDeckLayers();
  useSpaceTimeCesium(cesiumRef);
  useSpaceTimeCubeCamera(maplibreRef);
  useSpaceTimeAnalysisDeckLayers();

  // Render OSM buildings on all 3D renderers (maplibre draws its own
  // fill-extrusions; a deck copy would z-fight with them)
  useBuildingsCesium(cesiumRef);
  useBuildingsMapLibre(maplibreRef);

  // Heatmaps are native maplibre layers: deck's HeatmapLayer is screen-space and
  // draws nothing under the globe projection
  useHeatmapsMapLibre(maplibreRef);

  // Render the agent's ui_spec layers on whichever renderer is active
  useAgentLayersCesium(cesiumRef);
  useAgentLayersMapLibre(maplibreRef);
  useAgentLayersLeaflet(leafletRef);

  // 3D models, whether one browser added them or a live document carries them
  useTilesets3dCesium(cesiumRef);

  // The live document's threshold rule repaints the asset layer the agent hook
  // just drew, so it runs after it.
  useAssetColorsMapLibre(maplibreRef);
  useAssetColorsCesium();
  useElementStyleCesium();
  useBimNavigationCesium();
  useLocalIfcRooms();

  // OGC/XYZ services the user added (raster imagery; no deck.gl equivalent)
  useOgcLayersCesium(cesiumRef);
  useOgcLayersMapLibre(maplibreRef);
  useLocalRastersLeaflet(leafletRef);

  // Drawing tools
  useDrawCesium(cesiumRef);
  useDrawMapLibre(maplibreRef);

  // The regions the live document's watches cover, which come off the socket
  // and are never document state
  useWatchRegionsMapLibre(maplibreRef);

  // Annotations, bound here rather than in the panel so one arriving from a
  // live peer still draws while the panel is closed
  useAnnotationsCesium(cesiumRef);
  useAnnotationsMapLibre(maplibreRef);
  useAnnotationsLeaflet(leafletRef);

  // Measurement tools (Cesium + MapLibre)
  useMeasureCesium(cesiumRef);
  useFaceClipCesium(cesiumRef);
  useMeasureMapLibre(maplibreRef);

  usePlacesOnMap(cesiumRef, maplibreRef);
  usePlaceLocalIfcCesium(cesiumRef);
  useLocalScansCesium(cesiumRef);

  // Feature picker — inspect clicked features (the MapLibre binding also picks
  // the deck overlay's layers)
  useFeaturePickerCesium(cesiumRef);
  useFeaturePickerMapLibre(maplibreRef);

  // Apply camera + renderer from a shared-link URL hash once on mount
  useShareLinkHash();

  // React to flyTo requests from spacetime store
  useEffect(() => {
    if (!flyToTarget) return;
    const { lng, lat, zoom } = flyToTarget;

    // Guard against invalid coordinates
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      clearFlyTo();
      return;
    }

    const altitude = zoom ? 4e7 / 2 ** zoom : 5_000_000;

    if (activeTab === 'globe') {
      if (renderer === 'cesium' && cesiumRef.current && !cesiumRef.current.isDestroyed()) {
        cesiumRef.current.camera.flyTo({
          destination: Cartesian3.fromDegrees(lng, lat, altitude),
          duration: 1.5,
        });
      } else if (renderer === 'maplibre' && maplibreRef.current) {
        maplibreRef.current.flyTo({ center: [lng, lat], zoom: zoom ?? 8, duration: 1500 });
      }
    } else if (activeTab === 'map' && leafletRef.current) {
      leafletRef.current.flyTo([lat, lng], zoom ?? 8, { duration: 1.5 });
    }

    clearFlyTo();
  }, [flyToTarget, clearFlyTo, activeTab, renderer, cesiumRef, maplibreRef, leafletRef]);

  // Real screen→geographic conversion on the active renderer. Null when the
  // pointer misses the globe (sky) or no renderer is up.
  const screenToLngLat = useCallback(
    (clientX: number, clientY: number): { lat: number; lng: number } | null => {
      if (activeTab === 'globe' && renderer === 'cesium') {
        const viewer = cesiumRef.current;
        if (!viewer || viewer.isDestroyed()) return null;
        const rect = viewer.canvas.getBoundingClientRect();
        const picked = viewer.camera.pickEllipsoid(
          new Cartesian2(clientX - rect.left, clientY - rect.top),
          viewer.scene.globe.ellipsoid,
        );
        if (!picked) return null;
        const carto = Cartographic.fromCartesian(picked);
        return {
          lat: CesiumMath.toDegrees(carto.latitude),
          lng: CesiumMath.toDegrees(carto.longitude),
        };
      }
      if (activeTab === 'globe' && renderer === 'maplibre') {
        const map = maplibreRef.current;
        if (!map) return null;
        const rect = map.getContainer().getBoundingClientRect();
        const p = map.unproject([clientX - rect.left, clientY - rect.top]);
        return { lat: p.lat, lng: p.lng };
      }
      if (activeTab === 'map') {
        const map = leafletRef.current;
        if (!map) return null;
        const rect = map.getContainer().getBoundingClientRect();
        const p = map.containerPointToLatLng([clientX - rect.left, clientY - rect.top]);
        return { lat: p.lat, lng: p.lng };
      }
      return null;
    },
    [activeTab, renderer, cesiumRef, maplibreRef, leafletRef],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      const coords = screenToLngLat(e.clientX, e.clientY);
      if (coords) setCursorCoords(coords);
    },
    [screenToLngLat, setCursorCoords],
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const coords = screenToLngLat(e.clientX, e.clientY);
      if (coords) showContextMenu({ x: e.clientX, y: e.clientY, ...coords });
    },
    [screenToLngLat, showContextMenu],
  );

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      hideContextMenu();
      const coords = screenToLngLat(e.clientX, e.clientY);
      if (coords) {
        window.dispatchEvent(new CustomEvent('viewtopia:map:click', { detail: coords }));
      }
    },
    [hideContextMenu, screenToLngLat],
  );

  // Resize viewers when switching renderer/tab or splitting (containers go
  // display:none→block, and the left pane halves its width)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (activeTab === 'globe') {
        if (renderer === 'cesium' && cesiumRef.current && !cesiumRef.current.isDestroyed()) {
          cesiumRef.current.resize();
        } else if (renderer === 'maplibre' && maplibreRef.current) {
          maplibreRef.current.resize();
        }
      } else if (activeTab === 'map' && leafletRef.current) {
        fitLeafletToContainer(leafletRef.current);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [activeTab, renderer, splitActive, swipe, layout, cesiumRef, maplibreRef, leafletRef]);

  return (
    <Box
      flex={1}
      className={toolCursorActive ? 'tool-crosshair' : undefined}
      style={{
        position: 'relative',
        background: 'var(--mantine-color-dark-8)',
        overflow: 'hidden',
      }}
      onMouseMove={handleMouseMove}
      onContextMenu={handleContextMenu}
      onClick={handleClick}
    >
      {/* The viewer pane: the app's active renderer, and the whole view when unsplit */}
      <Box
        data-testid={PANE_TEST_IDS[VIEWER_PANE]}
        style={paneBox(VIEWER_PANE, columns, rows)}
        onClick={() => setActivePane(VIEWER_PANE)}
      >
        {/* CesiumJS 3D Globe */}
        <div
          id="cesium-container"
          style={{
            position: 'absolute',
            inset: 0,
            display:
              activeTab === 'globe' && renderer === 'cesium' ? 'block' : 'none',
          }}
        />
        {/* cesium has no built-in zoom/compass, so match maplibre's control */}
        {activeTab === 'globe' && renderer === 'cesium' && <CesiumNavControl />}
        {activeTab === 'globe' && renderer === 'cesium' && <BimModeBadge />}
        {activeTab === 'globe' && renderer === 'cesium' && <LocalIfcPlacePrompt />}
        {activeTab === 'globe' && renderer === 'cesium' && <LocalScanPlacePrompt />}
        {activePanel === 'walk' && <WalkOnGlobe />}
        <UndergroundView viewer={cesiumRef.current} />
        {activeTab === 'globe' && renderer === 'cesium' && <SectionCapsOnGlobe />}
        {activeTab === 'globe' && renderer === 'cesium' && <ClippingBoxesOnGlobe />}
        {activeTab === 'globe' && renderer === 'cesium' && <ElementEditPreviews />}

        {/* MapLibre GL, with the deck.gl layers interleaved into it */}
        <div
          id="maplibre-container"
          style={{
            position: 'absolute',
            inset: 0,
            display:
              activeTab === 'globe' && renderer === 'maplibre' ? 'block' : 'none',
          }}
        />

        {activeTab === 'globe' && <NoWebglNotice />}

        {/* Leaflet 2D Map */}
        <div
          id="leaflet-container"
          style={{
            position: 'absolute',
            inset: 0,
            display: activeTab === 'map' ? 'block' : 'none',
            // leaflet panes carry z-index 400+; without an own stacking
            // context they paint over body-level dropdowns (z 300)
            zIndex: 0,
          }}
        />

        {/* placed live comments, projected onto whichever renderer is up */}
        <MapCommentsOverlay
          cesiumRef={cesiumRef}
          maplibreRef={maplibreRef}
          leafletRef={leafletRef}
        />

        <DatasetAttributions
          paneIndex={VIEWER_PANE}
          servicesRenderer={activeTab === 'globe' ? renderer : null}
        />

        {splitActive && activePane === VIEWER_PANE && <ActivePaneFrame />}
      </Box>

      {/* The panes beside it: their own renderer instances, synced to the viewer */}
      {splitActive &&
        comparePanes.map((pane, i) => {
          const index = i + 1;
          return (
            <Box
              key={index}
              data-testid={PANE_TEST_IDS[index] ?? `viewer-pane-${index}`}
              style={
                swipe
                  ? { position: 'absolute', inset: 0, clipPath: `inset(0 0 0 ${swipeAt}%)` }
                  : paneBox(index, columns, rows)
              }
              onClick={() => setActivePane(index)}
            >
              <SplitPane pane={pane} index={index} layout={layout} />
              {activePane === index && <ActivePaneFrame />}
            </Box>
          );
        })}

      {/* Overlay widgets */}
      <BasemapRendererControl />
      <Minimap />
      <CoordReadout />
      <AssetTimeBar />
      <ContextMenu />

      {/* right-anchored PanelCards portal in here and stack without collisions */}
      <div className="panel-dock" ref={setPanelDockElement} />
    </Box>
  );
}
