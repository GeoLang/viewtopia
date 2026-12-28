import { WGS84_ECCENTRICITY_SQUARED, WGS84_SEMI_MAJOR_AXIS } from './projection';

const FLATTENING = 1 - Math.sqrt(1 - WGS84_ECCENTRICITY_SQUARED);
const SEMI_MINOR_AXIS = WGS84_SEMI_MAJOR_AXIS * (1 - FLATTENING);
const MAX_ROUNDS = 100;
const SMALLEST_CHANGE = 1e-12;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

export function geodesicMeters(
  [longitudeA, latitudeA]: GeoJSON.Position,
  [longitudeB, latitudeB]: GeoJSON.Position,
): number {
  // Vincenty 1975, the inverse formula
  const longitudeDifference = radians(longitudeB - longitudeA);
  const reducedA = Math.atan((1 - FLATTENING) * Math.tan(radians(latitudeA)));
  const reducedB = Math.atan((1 - FLATTENING) * Math.tan(radians(latitudeB)));
  const [sinA, cosA, sinB, cosB] = [
    Math.sin(reducedA),
    Math.cos(reducedA),
    Math.sin(reducedB),
    Math.cos(reducedB),
  ];

  let lambda = longitudeDifference;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const sinLambda = Math.sin(lambda);
    const cosLambda = Math.cos(lambda);
    const sinSigma = Math.hypot(cosB * sinLambda, cosA * sinB - sinA * cosB * cosLambda);
    if (sinSigma === 0) return 0;
    const cosSigma = sinA * sinB + cosA * cosB * cosLambda;
    const sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cosA * cosB * sinLambda) / sinSigma;
    const cosSquaredAlpha = 1 - sinAlpha ** 2;
    // a line along the equator has no highest point
    const cosTwoSigmaMiddle =
      cosSquaredAlpha === 0 ? 0 : cosSigma - (2 * sinA * sinB) / cosSquaredAlpha;
    const c = (FLATTENING / 16) * cosSquaredAlpha * (4 + FLATTENING * (4 - 3 * cosSquaredAlpha));
    const previous = lambda;
    lambda =
      longitudeDifference +
      (1 - c) *
        FLATTENING *
        sinAlpha *
        (sigma +
          c * sinSigma * (cosTwoSigmaMiddle + c * cosSigma * (2 * cosTwoSigmaMiddle ** 2 - 1)));
    if (Math.abs(lambda - previous) < SMALLEST_CHANGE) {
      const uSquared =
        (cosSquaredAlpha * (WGS84_SEMI_MAJOR_AXIS ** 2 - SEMI_MINOR_AXIS ** 2)) / SEMI_MINOR_AXIS ** 2;
      const a = 1 + (uSquared / 16384) * (4096 + uSquared * (-768 + uSquared * (320 - 175 * uSquared)));
      const b = (uSquared / 1024) * (256 + uSquared * (-128 + uSquared * (74 - 47 * uSquared)));
      const sigmaDifference =
        b *
        sinSigma *
        (cosTwoSigmaMiddle +
          (b / 4) *
            (cosSigma * (2 * cosTwoSigmaMiddle ** 2 - 1) -
              (b / 6) * cosTwoSigmaMiddle * (4 * sinSigma ** 2 - 3) * (4 * cosTwoSigmaMiddle ** 2 - 3)));
      return SEMI_MINOR_AXIS * a * (sigma - sigmaDifference);
    }
  }
  throw new Error('two of the features are on opposite sides of the earth, which this tool cannot measure');
}
