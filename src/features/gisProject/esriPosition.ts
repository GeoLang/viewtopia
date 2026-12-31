import { asNumber, asObject } from './esriRenderer';

const EARTH_RADIUS = 6378137;
const WEB_MERCATOR = 3857;
const WGS84 = 4326;
const degrees = (radians: number) => (radians * 180) / Math.PI;

export function esriPosition(value: unknown): { longitude: number; latitude: number; height: number } | null {
  const point = asObject(value);
  const reference = asObject(point?.spatialReference);
  const code = asNumber(reference?.latestWkid) ?? asNumber(reference?.wkid);
  const [x, y, height] = [point?.x, point?.y, point?.z].map(asNumber);
  if (x === null || y === null || height === null) return null;
  if (code === WGS84) return { longitude: x, latitude: y, height };
  // global scenes have their camera in one of these two systems
  if (code !== WEB_MERCATOR) return null;
  return { longitude: degrees(x / EARTH_RADIUS), latitude: degrees(Math.atan(Math.sinh(y / EARTH_RADIUS))), height };
}
