export const MERCATOR_HIGHEST_LATITUDE = 85.0511287798066;

const RADIANS = Math.PI / 180;

// from 0 at 180 west and the north edge to 1
export const mercatorX = (longitude: number) => (longitude + 180) / 360;
export const mercatorY = (latitude: number) =>
  0.5 - Math.asinh(Math.tan(latitude * RADIANS)) / (2 * Math.PI);
export const longitudeAt = (x: number) => x * 360 - 180;
export const latitudeAt = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RADIANS;
