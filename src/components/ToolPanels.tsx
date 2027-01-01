import { useEffect } from 'react';
import { IconListDetails, IconStack2 } from '@tabler/icons-react';
import { editingText } from './UndoRedo';
import { useViewOnly } from '../live/visitor';
import { useAppStore } from '../store/app';
import { useSpaceTimeStore } from '../features/spacetime/store';
import { useDrawStore } from '../store/draw';
import { useMeasureStore } from '../store/measure';
import { useTourStore } from '../store/tour';
import { PluginPanel } from '../plugins/PluginHost';
import { PluginManagerPanel } from '../plugins/runtime/PluginManagerPanel';
import { MeasurementPanel } from './tools/MeasurementPanel';
import { FeaturePickerPanel } from './tools/FeaturePickerPanel';
import { GeoJsonEditorPanel } from './tools/GeoJsonEditorPanel';
import { DatasetEditorPanel } from './tools/DatasetEditorPanel';
import { ScenarioPanel } from './tools/ScenarioPanel';
import { StyleEditorPanel } from './tools/StyleEditorPanel';
import { ListingsPanel } from '../features/listings/ListingsPanel';
import { ProjectCataloguePanel } from '../features/twinPage/ProjectCataloguePanel';
import { PublicPagePanel } from '../features/twinPage/PublicPagePanel';
import { StacBrowserPanel } from '../features/stac/StacBrowserPanel';
import { useStacStore } from '../features/stac/store';
import { DashboardPanel } from '../features/dashboards/DashboardPanel';
import { ProjectPanel } from '../features/project/ProjectPanel';
import { DataSourcesPanel, dataSourceTab } from '../features/dataSources/DataSourcesPanel';
import { GeocodingPanel } from './tools/GeocodingPanel';
import { RoutingPanel } from './tools/RoutingPanel';
import { TravelTimePanel } from './tools/TravelTimePanel';
import { NetworksPanel } from '../features/lineNetworks/NetworksPanel';
import { DrawPanel } from './tools/DrawPanel';
import { AnnotatePanel } from './tools/AnnotatePanel';
import { GeofencePanel } from './tools/GeofencePanel';
import { BookmarkPanel } from './tools/BookmarkPanel';
import { LayerManager, useLayerRows } from './layers/LayerManager';
import { PanelCard, PanelHeader } from './PanelCard';
import { SiteRankingPanel } from '../features/siteRanking/SiteRankingPanel';
import { LocalScanPanel } from '../features/localScans/LocalScanPanel';
import { opensInViewOnly } from './viewOnlyPanels';
import { LegendPanel } from '../features/symbology/LegendPanel';
import { ClippingPanel } from './tools/ClippingPanel';
import { TilesetSectionPanel } from '../features/scene/TilesetSectionPanel';
import { UndergroundPanel } from '../features/scene/UndergroundPanel';
import { ElementPanel } from '../features/elements/ElementPanel';
import { CrossSectionPanel } from './tools/CrossSectionPanel';
import { HeatmapPanel } from './tools/HeatmapPanel';
import { TimelapsePanel } from './tools/TimelapsePanel';
import { WeatherPanel } from './tools/WeatherPanel';
import { WindPanel } from './tools/WindPanel';
import { LightingPanel } from './tools/LightingPanel';
import { TrafficPanel } from './tools/TrafficPanel';
import { PhotoPanel } from './tools/PhotoPanel';
import { OfflinePanel } from './tools/OfflinePanel';
import { IndoorPanel } from './tools/IndoorPanel';
import { DronePanel } from './tools/DronePanel';
import { AccessibilityPanel } from './tools/AccessibilityPanel';
import { Export3DPanel } from './tools/Export3DPanel';
import { FlythroughPanel } from './tools/FlythroughPanel';
import { ShadowsPanel } from './tools/ShadowsPanel';
import { VolumePanel } from './tools/VolumePanel';
import { LidarPanel } from '../features/lidar/LidarPanel';
import { LayerReportPanel } from '../features/rasterTools/LayerReportPanel';
import { RasterToolsPanel } from '../features/rasterTools/RasterToolsPanel';
import { RawScenePanel } from '../features/rawScenes/RawScenePanel';
import { SurfacePanel } from '../features/surfaces/SurfacePanel';
import { SatelliteImagesPanel } from '../features/satelliteImages/SatelliteImagesPanel';
import { TerrainProfilePanel } from './tools/TerrainProfilePanel';
import { SpatialStatsPanel } from './tools/SpatialStatsPanel';
import { ChartsPanel } from './tools/ChartsPanel';
import { SplitViewPanel } from './tools/SplitViewPanel';
import { StoriesPanel } from './tools/StoriesPanel';
import { CollaborationPanel } from './tools/CollaborationPanel';
import { RegionWatchPanel } from './tools/RegionWatchPanel';
import { TimelinePanel } from './tools/TimelinePanel';
import { DataTablePanel } from './tools/DataTablePanel';
import { TourLauncher } from './TourOverlay';
import { ShareLinkPanel } from './tools/ShareLinkPanel';
import { SettingsPanel } from './tools/SettingsPanel';
import { AssetsPanel } from './tools/AssetsPanel';
import { BuildingsPanel } from './tools/BuildingsPanel';
import { ModelImportPanel } from './tools/ModelImportPanel';
import { TrackImportPanel } from './tools/TrackImportPanel';
import { CesiumIonPanel } from './tools/CesiumIonPanel';
import { CollectaPanel } from './tools/CollectaPanel';
import { Google3DPanel } from './tools/Google3DPanel';
import { GlobalTerrainPanel } from './tools/GlobalTerrainPanel';
import { VectorTilesPanel } from './tools/VectorTilesPanel';
import { ToolboxPanel } from '../toolbox/ToolboxPanel';
import { ImageOverlayPanel } from '../overlay/ImageOverlayPanel';
import { ConvertPanel } from '../features/convert/ConvertPanel';
import { RunHistoryPanel } from '../features/runs/RunHistoryPanel';
import { PrintLayoutPanel } from '../features/printLayout/PrintLayoutPanel';
import { NotebookPanel } from '../notebooks/NotebookPanel';

export function ToolPanels() {
  const { activePanel, setActivePanel } = useAppStore();
  const { count: layerCount } = useLayerRows();
  const stacRasterAddress = useStacStore((s) => s.rasterToolsAddress);
  const flyTo = useSpaceTimeStore((s) => s.flyTo);
  // Space-Time lives in its own store but is one of the panels users open from
  // the toolbar, so Escape closes it here too rather than in a second listener.
  const spaceTimeOpen = useSpaceTimeStore((s) => s.panelOpen);
  const closeSpaceTime = useSpaceTimeStore((s) => s.closePanel);
  const tourOpen = useTourStore((s) => s.step !== null);
  const stopTour = useTourStore((s) => s.stop);

  const viewOnly = useViewOnly();

  const close = () => setActivePanel(null);

  // a temporary panel can sit under other controls (e.g. the nav toggle over its
  // close X), so Escape always closes whatever panel is open.
  useEffect(() => {
    if (!activePanel && !spaceTimeOpen && !tourOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activePanel === 'walk' && editingText(e.target)) return;
      // an armed draw or measure tool goes first, the panel on the next press
      const draw = useDrawStore.getState();
      const measure = useMeasureStore.getState();
      if (draw.mode !== null || measure.mode !== null) {
        draw.setMode(null);
        measure.setMode(null);
        return;
      }
      setActivePanel(null);
      closeSpaceTime();
      stopTour();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePanel, spaceTimeOpen, tourOpen, setActivePanel, closeSpaceTime, stopTour]);

  return renderPanel();

  function renderPanel() {
    if (viewOnly && !opensInViewOnly(activePanel)) return null;
    switch (activePanel) {
    case 'measure':
      return <MeasurementPanel onClose={close} />;
    case 'featurePicker':
      return <FeaturePickerPanel onClose={close} />;
    case 'geojsonEditor':
      return <GeoJsonEditorPanel onClose={close} />;
    case 'datasetEditor':
      return <DatasetEditorPanel onClose={close} />;
    case 'scenario':
      return <ScenarioPanel onClose={close} />;
    case 'styleEditor':
      return <StyleEditorPanel onClose={close} />;
    case 'listings':
      return <ListingsPanel onClose={close} />;
    case 'projectCatalogue':
      return <ProjectCataloguePanel onClose={close} />;
    case 'publicPage':
      return <PublicPagePanel onClose={close} />;
    case 'stacBrowser':
      return <StacBrowserPanel onClose={close} />;
    case 'dashboards':
      return <DashboardPanel onClose={close} />;
    case 'geocoding':
      return (
        <GeocodingPanel
          onFlyTo={(lat, lng, zoom) => flyTo(lng, lat, zoom)}
          onClose={close}
        />
      );
    case 'routing':
      return <RoutingPanel onClose={close} />;
    case 'travelTime':
      return <TravelTimePanel onClose={close} />;
    case 'networks':
      return <NetworksPanel onClose={close} />;
    case 'draw':
      return <DrawPanel onClose={close} />;
    case 'annotate':
      return <AnnotatePanel onClose={close} />;
    case 'geofence':
      return <GeofencePanel onClose={close} />;
    case 'bookmark':
      return <BookmarkPanel onClose={close} />;
    case 'layers':
      return (
        <PanelCard width={300} maxHeight="60vh">
          <PanelHeader icon={<IconStack2 size={16} />} title={`Layers (${layerCount})`} onClose={close} />
          <LayerManager />
        </PanelCard>
      );
    case 'siteRanking':
      return <SiteRankingPanel onClose={close} />;
    case 'layerReport':
      return <LayerReportPanel onClose={close} />;
    case 'legend':
      return (
        <PanelCard width={260} maxHeight="60vh">
          <PanelHeader icon={<IconListDetails size={16} />} title="Legend" onClose={close} />
          <LegendPanel />
        </PanelCard>
      );
    case 'dataSources':
    case 'ogc':
    case 'import':
    case 'sqlWorkspace':
      return (
        <DataSourcesPanel
          // the tab is the panel's own state, so a new id has to mount a new panel
          key={activePanel}
          tab={dataSourceTab(activePanel)}
          onClose={close}
        />
      );
    case 'project':
      return <ProjectPanel onClose={close} />;
    case 'clipping':
      return <ClippingPanel onClose={close} />;
    case 'modelSection':
      return <TilesetSectionPanel onClose={close} />;
    case 'modelElements':
      return <ElementPanel onClose={close} />;
    case 'localScan':
      return <LocalScanPanel onClose={close} />;
    case 'crossSection':
      return <CrossSectionPanel onClose={close} />;
    case 'heatmap':
      return <HeatmapPanel onClose={close} />;
    case 'timelapse':
      return <TimelapsePanel onClose={close} />;
    case 'weather':
      return <WeatherPanel onClose={close} />;
    case 'flood':
      return <RasterToolsPanel key="flood" firstOp="flood_depth" onClose={close} />;
    case 'wind':
      return <WindPanel onClose={close} />;
    case 'lighting':
      return <LightingPanel onClose={close} />;
    case 'solar':
      return <RasterToolsPanel key="solar" firstOp="solar_energy" onClose={close} />;
    case 'traffic':
      return <TrafficPanel onClose={close} />;
    case 'photo':
      return <PhotoPanel onClose={close} />;
    case 'offline':
      return <OfflinePanel onClose={close} />;
    case 'indoor':
      return <IndoorPanel onClose={close} />;
    case 'drone':
      return <DronePanel onClose={close} />;
    case 'accessibility':
      return <AccessibilityPanel onClose={close} />;
    case 'export3d':
      return <Export3DPanel onClose={close} />;
    case 'walk':
      return null;
    case 'flythrough':
      return <FlythroughPanel onClose={close} />;
    case 'shadows':
      return <ShadowsPanel onClose={close} />;
    case 'underground':
      return <UndergroundPanel onClose={close} />;
    case 'viewshed':
      return <RasterToolsPanel key="viewshed" firstOp="viewshed" onClose={close} />;
    case 'volume':
      return <VolumePanel onClose={close} />;
    case 'rasterTools':
      return <RasterToolsPanel key="rasterTools" webAddress={stacRasterAddress} onClose={close} />;
    case 'surfaces':
      return <SurfacePanel onClose={close} />;
    case 'satelliteImages':
      return <SatelliteImagesPanel onClose={close} />;
    case 'lidar':
      return <LidarPanel onClose={close} />;
    case 'rawScenes':
      return <RawScenePanel onClose={close} />;
    case 'terrainProfile':
      return <TerrainProfilePanel onClose={close} />;
    case 'spatialStats':
      return <SpatialStatsPanel onClose={close} />;
    case 'charts':
      return <ChartsPanel onClose={close} />;
    case 'splitView':
      return <SplitViewPanel onClose={close} />;
    case 'stories':
      return <StoriesPanel onClose={close} />;
    case 'collaboration':
      return <CollaborationPanel onClose={close} />;
    case 'regionWatch':
      return <RegionWatchPanel onClose={close} />;
    case 'timeline':
      return <TimelinePanel onClose={close} />;
    case 'dataTable':
      return <DataTablePanel onClose={close} />;
    case 'tour':
      return <TourLauncher onClose={close} />;
    case 'shareLink':
      return <ShareLinkPanel onClose={close} />;
    case 'settings':
      return <SettingsPanel onClose={close} />;
    case 'assets':
      return <AssetsPanel onClose={close} />;
    case 'buildings':
      return <BuildingsPanel onClose={close} />;
    case 'modelImport':
      return <ModelImportPanel onClose={close} />;
    case 'trackImport':
      return <TrackImportPanel onClose={close} />;
    case 'cesiumIon':
      return <CesiumIonPanel onClose={close} />;
    case 'collecta':
      return <CollectaPanel onClose={close} />;
    case 'google3d':
      return <Google3DPanel onClose={close} />;
    case 'globalTerrain':
      return <GlobalTerrainPanel onClose={close} />;
    case 'vectorTiles':
      return <VectorTilesPanel onClose={close} />;
    case 'toolbox':
      return <ToolboxPanel onClose={close} />;
    case 'runHistory':
      return <RunHistoryPanel onClose={close} />;
    case 'imageOverlay':
      return <ImageOverlayPanel onClose={close} />;
    case 'convert':
      return <ConvertPanel onClose={close} />;
    case 'printLayout':
    case 'printExport':
      return <PrintLayoutPanel onClose={close} />;
    case 'notebooks':
      return <NotebookPanel onClose={close} />;
    case 'pluginManager':
      return <PluginManagerPanel onClose={close} />;
    default:
      // Check if it's a plugin panel
      if (activePanel) {
        return <PluginPanel pluginId={activePanel} onClose={close} />;
      }
      return null;
    }
  }
}
