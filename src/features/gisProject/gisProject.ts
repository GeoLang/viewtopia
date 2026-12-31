import type { LayerBounds } from '../../hooks/agentLayerBounds';
import type { ViewBounds } from '../../lib/viewBounds';
import type { ZoomRange } from '../../store/agentLayers';
import type { SymbolSize, Symbology } from '../symbology/symbology';
import type { RasterStyle } from './rasterStyle';

export interface ArcgisSelection {
  url: string;
  where: string;
  bounds?: ViewBounds;
}

export type LayerSource =
  | { kind: 'file'; path: string; layerName: string | null }
  | { kind: 'raster'; path: string; crs: string | null; style: RasterStyle | null }
  | { kind: 'tiles'; type: 'wms' | 'xyz'; url: string }
  | { kind: 'wfs'; url: string }
  | ({ kind: 'arcgisFeatures'; credit?: string } & ArcgisSelection)
  | { kind: 'sceneLayer'; url: string; credit: string | null }
  | { kind: 'leftOut'; reason: string };

export type RasterSource = Extract<LayerSource, { kind: 'raster' }>;

export interface LayerStyle {
  symbology: Symbology | null;
  color: string | null;
  size: SymbolSize;
  isHollow: boolean;
  losses: string[];
}

export interface GisProjectLayer {
  name: string;
  isVisible: boolean;
  source: LayerSource;
  // null when the project leaves the style to the service
  style: LayerStyle | null;
  opacity: number | null;
  zoomRange: ZoomRange | null;
  labelField: string | null;
  losses: string[];
}

export interface SceneView {
  camera: { longitude: number; latitude: number; height: number; heading: number; pitch: number } | null;
  terrainUrl: string | null;
}

export interface GisProjectMap {
  name: string;
  // the top layer is first
  layers: GisProjectLayer[];
  extent: { bounds: LayerBounds; crs: string } | null;
  // only 3d scenes have one, and they open on the globe
  scene?: SceneView;
}

export interface GisProject {
  program: string;
  maps: GisProjectMap[];
}

export const NEEDS_LOGIN = 'The project connects to it with a login, and logins are not imported.';

export function plainStyle(color: string | null = null): LayerStyle {
  return { symbology: null, color, size: {}, isHollow: false, losses: [] };
}
