import type { ShortlistedSite } from '../deals/deal';
import { type AgentLayer, useAgentLayerStore } from '../../store/agentLayers';
import { completeFeatures, matchingFeatures } from '../featureDisplay/featureFilter';
import {
  type Competitors,
  inReadingOrder,
  scoreSitesMeasure,
  type SiteMeasure,
  tradeAreaMeasure,
  type TravelTime,
  withCompetitorWording,
} from './siteMeasures';

type SiteProperties = Record<string, unknown>;

export const DEFAULT_WEIGHT = 1;
const RAW_SUFFIX = '_raw';
const SCORE_SUFFIX = '_score';
const WEIGHT_SUFFIX = '_weight';
const TOTAL_SCORE_COLUMN = 'total_score';
const RANK_COLUMN = 'rank';
// a new ranking writes these, so a filter on them cannot pick the sites to rank
const RANKING_COLUMNS = [TOTAL_SCORE_COLUMN, RANK_COLUMN];
const SCORED_SITE_COLUMN = 'name';
const TRADE_AREA_SITE_COLUMN = 'site';
const FEATURE_ID_COLUMN = 'feature_id';
const ALSO_LISTED_AS_COLUMN = 'also_listed_as';
// geolang writes the names it left out as a JSON array, the same one on every row
const LEFT_OUT_COLUMN = 'sites_left_out';
// geolang takes site names separated by semicolons, so no name has one
const NAME_SEPARATOR = '; ';
const MAXIMUM_CRITERION_SCORE = 100;
// score_sites gives every site this when their raw values are all equal
const UNDIVIDED_CRITERION_SCORE = 50;
// score_sites rounds coordinates to four decimals and trade_area to six
const SAME_PLACE_DEGREES = 0.00006;
const TRADE_AREA_TEXT_COLUMNS = [
  TRADE_AREA_SITE_COLUMN,
  'lat',
  'lon',
  'minutes',
  'mode',
  'population_source',
  FEATURE_ID_COLUMN,
  ALSO_LISTED_AS_COLUMN,
  LEFT_OUT_COLUMN,
];

export interface SitePosition {
  lng: number;
  lat: number;
}

export interface ScoredSite {
  row: number;
  name: string;
  alsoListedAs: string[];
  featureId: string | null;
  position: SitePosition;
  drawnRank: number | null;
  scores: Record<string, number>;
  figures: Record<string, number | null>;
}

export interface RecordedSources {
  population: string[];
  competitors: Competitors;
  osmDate: string | null;
}

export interface SiteShortlist {
  source: 'score_sites' | 'trade_area';
  travelTime: TravelTime | null;
  layerId: string;
  layerName: string;
  geojson: GeoJSON.FeatureCollection;
  measures: SiteMeasure[];
  weights: Record<string, number>;
  sites: ScoredSite[];
  leftOut: string[];
  sources: RecordedSources;
}

export interface RankedSite extends ScoredSite {
  rank: number;
  total: number;
}

export interface TradeArea extends TravelTime {
  name: string;
  position: SitePosition;
  figures: Record<string, number | null>;
  geometry: GeoJSON.Geometry;
}

export interface TradeAreas {
  measures: SiteMeasure[];
  areas: TradeArea[];
  leftOut: string[];
  sources: RecordedSources;
}

function layerFeatures(layer: AgentLayer): GeoJSON.Feature[] {
  const { features } = completeFeatures(layer);
  const ownConditions = (layer.filter ?? []).filter(({ field }) => !RANKING_COLUMNS.includes(field));
  return matchingFeatures(features, ownConditions);
}

function isScoreSitesOutput(layer: AgentLayer): boolean {
  const columns = Object.keys(layerFeatures(layer)[0]?.properties ?? {});
  return RANKING_COLUMNS.every((column) => columns.includes(column));
}

function isTradeAreaOutput(layer: AgentLayer): boolean {
  const columns = Object.keys(layerFeatures(layer)[0]?.properties ?? {});
  return [TRADE_AREA_SITE_COLUMN, 'population', 'minutes'].every((column) => columns.includes(column));
}

function latestLayer(layers: AgentLayer[], matches: (layer: AgentLayer) => boolean): AgentLayer | null {
  const matching = layers.filter(matches);
  const shown = matching.filter((layer) => layer.visible !== false);
  return shown.at(-1) ?? matching.at(-1) ?? null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function samePlace(first: SitePosition, second: SitePosition): boolean {
  return (
    Math.abs(first.lat - second.lat) < SAME_PLACE_DEGREES &&
    Math.abs(first.lng - second.lng) < SAME_PLACE_DEGREES
  );
}

function sitePosition(feature: GeoJSON.Feature): SitePosition {
  if (feature.geometry.type === 'Point') {
    const [lng, lat] = feature.geometry.coordinates;
    return { lng, lat };
  }
  return { lng: Number(feature.properties?.lon), lat: Number(feature.properties?.lat) };
}

function siteName(properties: SiteProperties): string {
  return String(properties[SCORED_SITE_COLUMN] ?? properties[TRADE_AREA_SITE_COLUMN]);
}

function alsoListedAs(properties: SiteProperties): string[] {
  const names = properties[ALSO_LISTED_AS_COLUMN];
  return typeof names === 'string' ? names.split(NAME_SEPARATOR) : [];
}

function leftOutNames(layer: AgentLayer): string[] {
  const names = layerFeatures(layer)[0].properties?.[LEFT_OUT_COLUMN];
  return typeof names === 'string' ? (JSON.parse(names) as string[]) : [];
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function recordedSources(features: GeoJSON.Feature[]): RecordedSources {
  const first = features[0].properties ?? {};
  const population = features.flatMap((feature) => textOf(feature.properties?.population_source) ?? []);
  return {
    population: [...new Set(population)],
    competitors: { type: textOf(first.competition_type), file: textOf(first.competitors_path) },
    osmDate: textOf(first.osm_date),
  };
}

function mergeRepeatedSites(features: GeoJSON.Feature[]): GeoJSON.Feature[] {
  const merged: GeoJSON.Feature[] = [];
  for (const feature of features) {
    const position = sitePosition(feature);
    const index = merged.findIndex((kept) => samePlace(sitePosition(kept), position));
    if (index < 0) {
      merged.push(feature);
      continue;
    }
    const kept = merged[index];
    const names = [...alsoListedAs(kept.properties ?? {}), siteName(feature.properties ?? {})];
    merged[index] = {
      ...kept,
      properties: { ...kept.properties, [ALSO_LISTED_AS_COLUMN]: names.join(NAME_SEPARATOR) },
    };
  }
  return merged;
}

function rowNumbers(layer: AgentLayer): Map<GeoJSON.Feature, number> {
  return new Map(completeFeatures(layer).features.map((feature, row) => [feature, row]));
}

function scoredSite(
  feature: GeoJSON.Feature,
  row: number,
): Omit<ScoredSite, 'scores' | 'figures'> {
  const properties = feature.properties ?? {};
  // only sites the tools read from a ptolemy layer carry one
  const featureId = properties[FEATURE_ID_COLUMN];
  return {
    row,
    name: siteName(properties),
    alsoListedAs: alsoListedAs(properties),
    featureId: typeof featureId === 'string' ? featureId : null,
    position: sitePosition(feature),
    drawnRank: finiteNumber(properties[RANK_COLUMN]),
  };
}

function layerWeights(properties: SiteProperties, criteria: string[]): Record<string, number> {
  return Object.fromEntries(
    criteria.map((criterion) => [
      criterion,
      finiteNumber(properties[criterion + WEIGHT_SUFFIX]) ?? DEFAULT_WEIGHT,
    ]),
  );
}

// score_sites writes both columns when it measured inside a travel time and neither when it used distances
function layerTravelTime(properties: SiteProperties): TravelTime | null {
  const { minutes, mode } = properties;
  return typeof minutes === 'number' && typeof mode === 'string' ? { minutes, mode } : null;
}

function scoreSitesShortlist(layer: AgentLayer): SiteShortlist {
  const features = layerFeatures(layer);
  const first = features[0].properties ?? {};
  const travelTime = layerTravelTime(first);
  const sources = recordedSources(features);
  const criteria = Object.keys(first)
    .filter((column) => column.endsWith(SCORE_SUFFIX) && column !== TOTAL_SCORE_COLUMN)
    .map((column) => column.slice(0, -SCORE_SUFFIX.length));
  const rows = rowNumbers(layer);
  const sites = features.map((feature) => ({
    ...scoredSite(feature, rows.get(feature)!),
    scores: Object.fromEntries(
      criteria.map((criterion) => [
        criterion,
        finiteNumber(feature.properties?.[criterion + SCORE_SUFFIX]) ?? 0,
      ]),
    ),
    figures: Object.fromEntries(
      criteria.map((criterion) => [criterion, finiteNumber(feature.properties?.[criterion + RAW_SUFFIX])]),
    ),
  }));
  return {
    source: 'score_sites',
    travelTime,
    layerId: layer.id,
    layerName: layer.name,
    geojson: completeFeatures(layer),
    measures: withCompetitorWording(
      inReadingOrder(criteria.map((criterion) => scoreSitesMeasure(criterion, travelTime))),
      sources.competitors,
    ),
    weights: layerWeights(first, criteria),
    sites,
    leftOut: leftOutNames(layer),
    sources,
  };
}

function scaledScores(values: number[], fewerIsBetter: boolean): number[] {
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  if (highest === lowest) return values.map(() => UNDIVIDED_CRITERION_SCORE);
  return values.map((value) => {
    const share = (value - lowest) / (highest - lowest);
    return (fewerIsBetter ? 1 - share : share) * MAXIMUM_CRITERION_SCORE;
  });
}

function tradeAreaFigureColumns(features: GeoJSON.Feature[]): string[] {
  return Object.keys(features[0].properties ?? {}).filter(
    (column) =>
      !TRADE_AREA_TEXT_COLUMNS.includes(column) &&
      !column.endsWith(WEIGHT_SUFFIX) &&
      features.some((feature) => finiteNumber(feature.properties?.[column]) !== null),
  );
}

function tradeAreaShortlist(layer: AgentLayer): SiteShortlist {
  const features = layerFeatures(layer);
  // a figure missing for any site cannot rank them
  const criteriaColumns = tradeAreaFigureColumns(features).filter(
    (column) =>
      column !== 'area_km2' &&
      features.every((feature) => finiteNumber(feature.properties?.[column]) !== null),
  );
  const sources = recordedSources(features);
  const measures = withCompetitorWording(
    inReadingOrder(criteriaColumns.map(tradeAreaMeasure)),
    sources.competitors,
  );
  const criteria = measures.map((measure) => measure.key);
  const scoresByCriterion = Object.fromEntries(
    measures.map((measure) => [
      measure.key,
      scaledScores(
        features.map((feature) => feature.properties?.[measure.key] as number),
        measure.fewerIsBetter,
      ),
    ]),
  );
  const rows = rowNumbers(layer);
  const sites = features.map((feature, index) => ({
    ...scoredSite(feature, rows.get(feature)!),
    scores: Object.fromEntries(criteria.map((key) => [key, scoresByCriterion[key][index]])),
    figures: Object.fromEntries(criteria.map((key) => [key, feature.properties?.[key] as number])),
  }));
  return {
    source: 'trade_area',
    travelTime: layerTravelTime(features[0].properties ?? {}),
    layerId: layer.id,
    layerName: layer.name,
    geojson: completeFeatures(layer),
    measures,
    weights: layerWeights(features[0].properties ?? {}, criteria),
    sites,
    leftOut: leftOutNames(layer),
    sources,
  };
}

function shareSites(first: AgentLayer, second: AgentLayer): boolean {
  const positions = layerFeatures(second).map(sitePosition);
  return layerFeatures(first).some((feature) =>
    positions.some((position) => samePlace(sitePosition(feature), position)),
  );
}

export function siteShortlist(layers: AgentLayer[]): SiteShortlist | null {
  const scored = latestLayer(layers, isScoreSitesOutput);
  const tradeArea = latestLayer(layers, isTradeAreaOutput);
  // a newer chat reply hides the scored layer, and its ranking still holds for the same sites
  if (scored && (scored.visible !== false || !tradeArea || shareSites(scored, tradeArea))) {
    return scoreSitesShortlist(scored);
  }
  return tradeArea ? tradeAreaShortlist(tradeArea) : null;
}

export function tradeAreas(layers: AgentLayer[]): TradeAreas | null {
  const layer = latestLayer(layers, isTradeAreaOutput);
  if (!layer) return null;
  const features = layerFeatures(layer);
  const sources = recordedSources(features);
  const measures = withCompetitorWording(
    inReadingOrder(tradeAreaFigureColumns(features).map(tradeAreaMeasure)),
    sources.competitors,
  );
  return {
    measures,
    sources,
    leftOut: leftOutNames(layer),
    areas: features.map((feature) => {
      const properties = feature.properties ?? {};
      return {
        name: siteName(properties),
        position: sitePosition(feature),
        minutes: Number(properties.minutes),
        mode: String(properties.mode),
        figures: Object.fromEntries(
          measures.map((measure) => [measure.key, finiteNumber(properties[measure.key])]),
        ),
        geometry: feature.geometry,
      };
    }),
  };
}

export function tradeAreaOf(site: ScoredSite, areas: TradeArea[]): TradeArea | null {
  return areas.find((area) => samePlace(area.position, site.position)) ?? null;
}

export function rankSites(sites: ScoredSite[], weights: Record<string, number>): RankedSite[] {
  const criteria = Object.keys(weights);
  const totalWeight = criteria.reduce((sum, criterion) => sum + weights[criterion], 0);
  return sites
    .map((site) => {
      const weighted = criteria.reduce(
        (sum, criterion) => sum + (site.scores[criterion] ?? 0) * weights[criterion],
        0,
      );
      return { ...site, total: totalWeight > 0 ? weighted / totalWeight : 0 };
    })
    .sort((first, second) => second.total - first.total)
    .map((site, index) => ({ ...site, rank: index + 1 }));
}

export interface DealSiteScores {
  sites: ScoredSite[];
  unscored: ShortlistedSite[];
}

function siteKey(name: string): string {
  return name.trim().toLowerCase();
}

export function dealSiteScores(scored: ScoredSite[], dealSites: ShortlistedSite[]): DealSiteScores {
  const byFeatureId = new Map(scored.flatMap((site) => (site.featureId ? [[site.featureId, site] as const] : [])));
  // a row geocoded from a typed name has no feature id
  const byName = new Map(
    scored
      .filter((site) => !site.featureId)
      .flatMap((site) => [site.name, ...site.alsoListedAs].map((name) => [siteKey(name), site] as const)),
  );
  const sites = new Set<ScoredSite>();
  const unscored: ShortlistedSite[] = [];
  for (const dealSite of dealSites) {
    const match = byFeatureId.get(dealSite.featureId) ?? byName.get(siteKey(dealSite.label));
    if (match) sites.add(match);
    else unscored.push(dealSite);
  }
  return { sites: [...sites], unscored };
}

function withWeights(features: GeoJSON.Feature[], weights: Record<string, number>): GeoJSON.Feature[] {
  const columns = Object.fromEntries(
    Object.entries(weights).map(([criterion, weight]) => [criterion + WEIGHT_SUFFIX, weight]),
  );
  return features.map((feature) => ({
    ...feature,
    properties: { ...feature.properties, ...columns },
  }));
}

function withRanks(features: GeoJSON.Feature[], ranked: RankedSite[]): GeoJSON.Feature[] {
  const byRow = new Map(ranked.map((site) => [site.row, site]));
  return features.map((feature, row) => {
    const site = byRow.get(row);
    return {
      ...feature,
      properties: {
        ...feature.properties,
        [RANK_COLUMN]: site?.rank ?? null,
        [TOTAL_SCORE_COLUMN]: site ? Number(site.total.toFixed(1)) : null,
      },
    };
  });
}

export function writeRankingToLayer(
  shortlist: SiteShortlist,
  ranked: RankedSite[],
  weights: Record<string, number>,
): void {
  const weighted = withWeights(shortlist.geojson.features, weights);
  useAgentLayerStore.getState().setLayerFeatures(shortlist.layerId, {
    ...shortlist.geojson,
    features: shortlist.source === 'score_sites' ? withRanks(weighted, ranked) : weighted,
  });
}

export function siteLayer(layer: AgentLayer): AgentLayer {
  const isScored = isScoreSitesOutput(layer);
  if (!isScored && !isTradeAreaOutput(layer)) return layer;
  const merged = {
    ...layer,
    geojson: { ...layer.geojson, features: mergeRepeatedSites(layer.geojson.features) },
  };
  if (!isScored) return merged;
  const { sites, weights } = scoreSitesShortlist(merged);
  return {
    ...merged,
    geojson: {
      ...merged.geojson,
      features: withRanks(merged.geojson.features, rankSites(sites, weights)),
    },
    style: { ...layer.style, markerNumberField: RANK_COLUMN, markerTitleField: SCORED_SITE_COLUMN },
  };
}
