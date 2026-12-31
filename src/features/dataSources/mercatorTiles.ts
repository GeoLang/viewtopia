import type { TileZooms } from '../../store/ogcLayers';

const WORLD_RESOLUTION = 156543.03392804097;

export interface TileLevel {
  id: string;
  // metres on the ground at the equator for one pixel
  resolution: number;
  tileSize: number;
  left: number;
  top: number;
}

export interface MercatorLevels extends TileZooms {
  // what the id of every level has in front of its zoom
  prefix: string;
}

const WORLD_EDGE = 20037508.34;

export function isWebMercator(crs: string): boolean {
  return /(^|[:/])(3857|3785|900913|102100|102113)$/.test(crs);
}

function levelPrefix({ id, resolution, tileSize, left, top }: TileLevel): { prefix: string; zoom: number } | null {
  const exactZoom = Math.log2(WORLD_RESOLUTION / resolution);
  // Math.round gives -0 for a zoom a little below 0
  const zoom = Math.round(exactZoom) + 0;
  const isWorldGrid = tileSize === 256 && Math.abs(left + WORLD_EDGE) < 1 && Math.abs(top - WORLD_EDGE) < 1;
  if (!isWorldGrid || Math.abs(exactZoom - zoom) > 0.001 || !id.endsWith(String(zoom))) return null;
  return { prefix: id.slice(0, id.length - String(zoom).length), zoom };
}

/** Levels in the {z}/{x}/{y} order both renderers use, or null for another grid. */
export function mercatorLevels(levels: TileLevel[]): MercatorLevels | null {
  const read = levels.map(levelPrefix);
  const known = read.filter((level) => level !== null);
  if (known.length === 0 || known.length < read.length || known.some(({ prefix }) => prefix !== known[0].prefix)) return null;
  const zooms = known.map(({ zoom }) => zoom);
  return { prefix: known[0].prefix, lowest: Math.min(...zooms), highest: Math.max(...zooms) };
}
