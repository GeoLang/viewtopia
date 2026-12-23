/**
 * Travel-time bands around one point: itinera draws each band, and the whole
 * set goes on the map as one layer. The Travel Time panel and the chat both
 * call it.
 */

import { transitServiceArea } from '../../lib/transit';
import {
  TRAVEL_PROFILES,
  serviceArea,
  serviceAreaCollection,
  type ServiceArea,
  type TravelPoint,
  type TravelProfile,
} from '../../lib/travelTime';
import { randomUuid } from '../../lib/randomUuid';
import { useAgentLayerStore } from '../../store/agentLayers';

/** The bands drawn when nobody has said which. */
export const DEFAULT_BAND_MINUTES = '5,10,15';

export const SECONDS_PER_MINUTE = 60;

const SERVICE_AREA_COLOR = '#4dabf7';

export const SERVICE_AREA_PROFILES = [...TRAVEL_PROFILES, 'transit'] as const;

export type ServiceAreaTravel =
  | { profile: TravelProfile }
  | { profile: 'transit'; departure: string };

export interface DrawnServiceAreas {
  areas: ServiceArea[];
  /** what to say about the bands that did not draw, null when they all did */
  failure: string | null;
}

export function newServiceAreaLayerId(): string {
  // members of a live map with the same layer id overwrite each other's bands
  return `travel-time-service-area-${randomUuid()}`;
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

/** Minutes from a written list, each one once and smallest first. */
export function parseBandMinutes(text: string): number[] {
  const parsed = text
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value) && value > 0);
  return [...new Set(parsed)].sort((a, b) => a - b);
}

export function travelText(travel: ServiceAreaTravel): string {
  if (travel.profile !== 'transit') return travel.profile;
  return `transit, leaving ${travel.departure.replace('T', ' ')}`;
}

/**
 * Draw one polygon per band around `centre`. A band itinera refuses is left
 * out rather than failing the rest, and the layer is taken off the map when
 * none of them came back.
 */
export async function drawServiceAreaBands(
  centre: TravelPoint,
  bandMinutes: number[],
  travel: ServiceAreaTravel,
  layerId: string,
): Promise<DrawnServiceAreas> {
  const settled = await Promise.allSettled(
    bandMinutes.map((minutes) => {
      const seconds = minutes * SECONDS_PER_MINUTE;
      return travel.profile === 'transit'
        ? transitServiceArea(centre, Math.round(seconds), travel.departure)
        : serviceArea(centre, seconds, travel.profile);
    }),
  );
  const areas = settled.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
  const failures = settled.flatMap((result) =>
    result.status === 'rejected' ? [message(result.reason)] : [],
  );
  const store = useAgentLayerStore.getState();

  if (areas.length === 0) {
    store.removeLayer(layerId);
    return { areas, failure: failures[0] ?? 'no service area came back' };
  }
  store.addLayer({
    id: layerId,
    name: `Service area (${travelText(travel)})`,
    color: SERVICE_AREA_COLOR,
    geojson: serviceAreaCollection(areas),
  });
  return {
    areas,
    failure:
      failures.length > 0 ? `${failures.length} of ${settled.length} bands: ${failures[0]}` : null,
  };
}
