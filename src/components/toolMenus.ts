import type { Icon } from '@tabler/icons-react';
import {
  IconAccessible,
  IconAffiliate,
  IconArrowsSplit2,
  IconBook,
  IconBooks,
  IconBookmark,
  IconBox,
  IconBuildingBank,
  IconBuildingSkyscraper,
  IconCamera,
  IconCar,
  IconChartAreaLine,
  IconChartBar,
  IconChartHistogram,
  IconClipboardList,
  IconClock,
  IconClockHour4,
  IconCloud,
  IconCube,
  IconDatabase,
  IconDeviceFloppy,
  IconDrone,
  IconDroplet,
  IconEye,
  IconEyeCheck,
  IconFlame,
  IconGrid4x4,
  IconGrain,
  IconHierarchy2,
  IconHistory,
  IconLayoutColumns,
  IconLayoutDashboard,
  IconLink,
  IconListDetails,
  IconMapPin,
  IconMapRoute,
  IconMoon,
  IconMountain,
  IconMovie,
  IconNotebook,
  IconPackage,
  IconPackageExport,
  IconPalette,
  IconPencil,
  IconPhotoPlus,
  IconPlanet,
  IconPlug,
  IconPrinter,
  IconRoute,
  IconRuler2,
  IconSatellite,
  IconSchool,
  IconSearch,
  IconSettings,
  IconScan,
  IconScissors,
  IconSlice,
  IconSolarPanel,
  IconStack2,
  IconStackBack,
  IconSun,
  IconTable,
  IconDatabaseEdit,
  IconDatabaseSearch,
  IconTimeline,
  IconTools,
  IconTransform,
  IconUsers,
  IconVectorTriangle,
  IconWalk,
  IconWind,
  IconWorldSearch,
} from '@tabler/icons-react';
import type { ToolPanel } from '../store/app';

export type Service =
  | 'agora'
  | 'collecta'
  | 'geodukt'
  | 'geokode'
  | 'geoplumb'
  | 'interiora'
  | 'itinera'
  | 'ptolemy'
  | 'tiletopia';

export interface ToolMenuItem {
  panel: NonNullable<ToolPanel>;
  label: string;
  icon: Icon;
  /** extra terms the command palette searches, for names the label drops */
  keywords?: string[];
  /** the service of the platform without which the tool cannot work */
  service?: Service;
  /** the service answers nothing without a login */
  needsAccount?: true;
}

export interface ToolMenuGroup {
  group: string;
  sections: ToolMenuItem[][];
}

/** each menu is a list of sections; the toolbar renders a divider between them */
export const ACTIONS_MENU: ToolMenuItem[][] = [
  [
    { panel: 'draw', label: 'Draw', icon: IconPencil },
    { panel: 'annotate', label: 'Annotate', icon: IconMapPin },
    { panel: 'routing', label: 'Route', icon: IconRoute },
    { panel: 'bookmark', label: 'Bookmarks', icon: IconBookmark },
    { panel: 'geocoding', label: 'Search', icon: IconSearch, service: 'geokode' },
    { panel: 'buildings', label: 'Buildings', icon: IconBuildingSkyscraper },
    { panel: 'geojsonEditor', label: 'GeoJSON Editor', icon: IconVectorTriangle },
    { panel: 'datasetEditor', label: 'Dataset Editor', icon: IconDatabaseEdit, service: 'ptolemy', keywords: ['ptolemy', 'branch', 'features', 'attributes', 'check', 'overlaps', 'gaps', 'repair'] },
    { panel: 'scenario', label: 'Scenario', icon: IconArrowsSplit2, service: 'ptolemy', keywords: ['ptolemy', 'branch', 'compare', 'coverage', 'merge'] },
    { panel: 'styleEditor', label: 'Style Editor', icon: IconPalette },
  ],
];

export const ANALYSIS_MENU: ToolMenuItem[][] = [
  [
    { panel: 'travelTime', label: 'Travel Time', icon: IconClockHour4, service: 'itinera' },
    {
      panel: 'networks',
      label: 'Networks',
      icon: IconAffiliate,
      service: 'ptolemy',
      keywords: ['trace', 'pipes', 'mains', 'power lines', 'shortest path', 'km', 'chainage', 'station', 'nearest facility', 'busiest roads', 'cut off roads'],
    },
    { panel: 'clipping', label: 'Clip', icon: IconScissors },
    { panel: 'modelSection', label: 'Model Section', icon: IconSlice, keywords: ['bim', 'ifc', 'clip', 'cut'] },
    { panel: 'crossSection', label: 'Section', icon: IconRuler2 },
    { panel: 'heatmap', label: 'Heatmap', icon: IconFlame },
    { panel: 'timelapse', label: 'Timelapse', icon: IconClock, service: 'geoplumb' },
  ],
  [
    { panel: 'shadows', label: 'Shadows', icon: IconMoon },
    {
      panel: 'underground',
      label: 'Underground',
      icon: IconStackBack,
      keywords: ['below ground', 'see-through ground', 'transparent terrain', 'pipes', 'sewer', 'tunnel', 'depth', 'subsurface'],
    },
    { panel: 'viewshed', label: 'Viewshed', icon: IconEye },
    { panel: 'volume', label: 'Volume', icon: IconCube },
    {
      panel: 'rasterTools',
      label: 'Raster tools',
      icon: IconGrid4x4,
      keywords: ['terrain', 'raster analysis', 'slope', 'aspect', 'hillshade', 'contours', 'viewshed', 'flood', 'solar', 'streams', 'watershed', 'runoff', 'ndvi', 'band math', 'reclassify', 'geotiff', 'cog', 'dem'],
    },
    {
      panel: 'surfaces',
      label: 'Surface from points',
      icon: IconGrain,
      keywords: ['kriging', 'variogram', 'interpolate', 'inverse distance', 'idw', 'spline', 'samples', 'soil', 'groundwater'],
    },
    {
      panel: 'satelliteImages',
      label: 'Satellite images',
      icon: IconSatellite,
      service: 'tiletopia',
      needsAccount: true,
      keywords: ['sentinel', 'landsat', 'ndvi', 'vegetation', 'burn', 'fire', 'water', 'moisture', 'built-up', 'temperature', 'change'],
    },
    {
      panel: 'lidar',
      label: 'Lidar',
      icon: IconScan,
      service: 'tiletopia',
      needsAccount: true,
      keywords: ['las', 'laz', 'point cloud', 'scan', 'terrain model', 'dtm', 'dsm', 'canopy', 'ground', 'thin'],
    },
    {
      panel: 'rawScenes',
      label: 'Raw satellite scene',
      icon: IconSatellite,
      service: 'tiletopia',
      needsAccount: true,
      keywords: ['orthorectify', 'rpc', 'pleiades', 'spot', 'worldview', 'dimap', 'ortho', 'radar', 'sar', 'sentinel-1', 'grd'],
    },
    { panel: 'terrainProfile', label: 'Profile', icon: IconChartAreaLine },
    { panel: 'spatialStats', label: 'Statistics', icon: IconChartHistogram },
  ],
];

export const SIMULATE_MENU: ToolMenuItem[][] = [
  [
    { panel: 'weather', label: 'Weather', icon: IconCloud },
    { panel: 'flood', label: 'Flood', icon: IconDroplet },
    { panel: 'wind', label: 'Wind', icon: IconWind },
    { panel: 'lighting', label: 'Lighting', icon: IconSun },
    { panel: 'solar', label: 'Solar', icon: IconSolarPanel, service: 'tiletopia', needsAccount: true },
    { panel: 'traffic', label: 'Traffic', icon: IconCar },
  ],
];

export const TOOLS_MENU: ToolMenuItem[][] = [
  [
    { panel: 'photo', label: 'Photo', icon: IconCamera },
    { panel: 'offline', label: 'Offline', icon: IconDeviceFloppy },
    { panel: 'indoor', label: 'Indoor', icon: IconBuildingBank, service: 'interiora', needsAccount: true },
    { panel: 'drone', label: 'Drone', icon: IconDrone },
    { panel: 'accessibility', label: 'A11y', icon: IconAccessible },
    { panel: 'export3d', label: 'Export', icon: IconPackageExport, service: 'tiletopia', needsAccount: true },
    { panel: 'flythrough', label: 'Flythrough', icon: IconMovie },
    { panel: 'walk', label: 'Walk', icon: IconWalk, keywords: ['first person', 'street level', 'eye height', 'pedestrian', 'run'] },
  ],
  [
    { panel: 'charts', label: 'Charts', icon: IconChartBar },
    { panel: 'dashboards', label: 'Dashboards', icon: IconLayoutDashboard, service: 'ptolemy' },
    { panel: 'splitView', label: 'Split View', icon: IconLayoutColumns },
    { panel: 'stories', label: 'Stories', icon: IconBook },
    { panel: 'timeline', label: 'Timeline', icon: IconTimeline },
    {
      panel: 'dataTable',
      label: 'Data Table',
      icon: IconTable,
      keywords: ['attributes', 'raster values', 'zonal statistics', 'sample points', 'join'],
    },
    { panel: 'collaboration', label: 'Collaborate', icon: IconUsers, service: 'agora', needsAccount: true },
    {
      panel: 'regionWatch',
      label: 'Region Watch',
      icon: IconEyeCheck,
      service: 'geoplumb',
      needsAccount: true,
      keywords: ['watch', 'alert', 'threshold', 'zonal', 'geoplumb', 'webhook'],
    },
    {
      panel: 'printLayout',
      label: 'Print Layout',
      icon: IconPrinter,
      keywords: ['print', 'export', 'pdf', 'atlas', 'map series'],
    },
    {
      panel: 'notebooks',
      label: 'Notebooks',
      icon: IconNotebook,
      keywords: ['jupyter', 'notebook', 'cells'],
    },
  ],
];

export const DATA_MENU: ToolMenuItem[][] = [
  [
    {
      panel: 'listings',
      label: 'Datasets',
      icon: IconDatabaseSearch,
      service: 'ptolemy',
      keywords: ['parcels', 'zoning', 'census', 'licence', 'ptolemy'],
    },
    { panel: 'projectCatalogue', label: 'Catalogue', icon: IconBooks, service: 'ptolemy', needsAccount: true, keywords: ['project', 'layers', 'folders', 'public page'] },
    { panel: 'stacBrowser', label: 'STAC Browser', icon: IconWorldSearch },
  ],
  [
    { panel: 'assets', label: 'Assets', icon: IconPackage, service: 'tiletopia', needsAccount: true },
    {
      panel: 'modelElements',
      label: 'Model Elements',
      icon: IconHierarchy2,
      keywords: ['bim', 'ifc', 'storey', 'property set', 'isolate', 'hide', 'walk', 'interior'],
    },
    {
      panel: 'dataSources',
      label: 'Data Sources',
      icon: IconDatabase,
      keywords: ['ogc', 'wms', 'wmts', 'wfs', 'sql', 'duckdb', 'import'],
    },
    { panel: 'project', label: 'Project', icon: IconDeviceFloppy },
    { panel: 'modelImport', label: 'glTF Models', icon: IconBox },
    { panel: 'trackImport', label: 'Tracks', icon: IconMapRoute, keywords: ['gpx', 'gps', 'driven roads', 'kilometres'] },
    {
      panel: 'collecta',
      label: 'Field Data',
      icon: IconClipboardList,
      service: 'collecta',
      needsAccount: true,
      keywords: ['collecta', 'odk', 'openrosa', 'submissions', 'forms'],
    },
    { panel: 'vectorTiles', label: 'Vector Tiles', icon: IconVectorTriangle },
    { panel: 'imageOverlay', label: 'Image Overlay', icon: IconPhotoPlus },
    { panel: 'toolbox', label: 'Geoprocessing', icon: IconTools },
    { panel: 'runHistory', label: 'Run History', icon: IconHistory, service: 'geodukt', needsAccount: true },
    { panel: 'convert', label: 'Convert', icon: IconTransform },
  ],
  [
    { panel: 'cesiumIon', label: 'Cesium Ion', icon: IconPlanet },
    { panel: 'google3d', label: 'Google 3D', icon: IconBuildingSkyscraper },
    { panel: 'globalTerrain', label: 'Terrain', icon: IconMountain },
  ],
];

export const MORE_MENU: ToolMenuItem[][] = [
  [
    { panel: 'shareLink', label: 'Share Link', icon: IconLink },
    { panel: 'tour', label: 'Tour', icon: IconSchool },
    { panel: 'pluginManager', label: 'Plugin Manager', icon: IconPlug },
  ],
];

/** menus in toolbar order, with the group label the command palette shows */
export const TOOL_MENU_GROUPS: ToolMenuGroup[] = [
  { group: 'Actions', sections: ACTIONS_MENU },
  { group: 'Analysis', sections: ANALYSIS_MENU },
  { group: 'Simulate', sections: SIMULATE_MENU },
  { group: 'Tools', sections: TOOLS_MENU },
  { group: 'Data', sections: DATA_MENU },
  { group: 'More', sections: MORE_MENU },
];

export const ALL_TOOL_MENU_ITEMS: ToolMenuItem[] = TOOL_MENU_GROUPS.map(
  (menu) => menu.sections,
).flat(2);

export const TOOLBAR_PANEL_ITEMS: ToolMenuItem[] = [
  { panel: 'layers', label: 'Layers', icon: IconStack2 },
  { panel: 'legend', label: 'Legend', icon: IconListDetails },
  { panel: 'settings', label: 'Settings', icon: IconSettings },
];

/** the plugins that cannot work without a service, by plugin id */
export const PLUGIN_SERVICES: Record<string, Service> = {
  agriculture: 'ptolemy',
  construction: 'ptolemy',
  emergency: 'ptolemy',
  environmental: 'ptolemy',
  'example-plugin': 'ptolemy',
  logistics: 'itinera',
  'real-estate': 'ptolemy',
  telecom: 'ptolemy',
};
