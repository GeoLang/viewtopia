export interface Mast {
  frequencyMhz: number;
  radiatedPowerDbm: number;
  antennaHeightM: number;
}

export const RECEIVER_HEIGHT_M = 1.5;

const HATA_COST_231_CHANGE_MHZ = 1500;

export const SIGNAL_LIMITS = {
  frequencyMhz: { min: 150, max: 2000 },
  antennaHeightM: { min: 30, max: 200 },
  distanceKm: { min: 1, max: 20 },
};

export function isWithin({ min, max }: { min: number; max: number }, value: number): boolean {
  return value >= min && value <= max;
}

export function pathLossDb(frequencyMhz: number, antennaHeightM: number, distanceKm: number): number {
  const frequency = Math.log10(frequencyMhz);
  const height = Math.log10(antennaHeightM);
  const receiverGain = (1.1 * frequency - 0.7) * RECEIVER_HEIGHT_M - (1.56 * frequency - 0.8);
  // 3GPP TR 43.030 annex B, for a small or medium city
  const lossByFrequency =
    frequencyMhz <= HATA_COST_231_CHANGE_MHZ ? 69.55 + 26.16 * frequency : 46.3 + 33.9 * frequency;
  return (
    lossByFrequency - 13.82 * height - receiverGain + (44.9 - 6.55 * height) * Math.log10(distanceKm)
  );
}

export function signalDbm(mast: Mast, distanceKm: number): number {
  return mast.radiatedPowerDbm - pathLossDb(mast.frequencyMhz, mast.antennaHeightM, distanceKm);
}
