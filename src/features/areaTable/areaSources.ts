import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { propertyKeys } from '../../lib/geojsonSources';
import { readOnce } from '../../lib/readOnce';
import type { AgentLayer } from '../../store/agentLayers';
import { shownFeatures } from '../featureDisplay/featureFilter';
import { portalJson } from '../openData/openData';
import {
  COUNTRIES_CREDIT,
  EUROSTAT_CODES,
  NUTS_LEVELS,
  NUTS_NOTICE,
  nutsEditions,
  nutsPattern,
  EUROPE,
  OECD_KOSOVO,
  readCountries,
  WORLD,
  type Outline,
  type OutlineEdition,
} from '../statistics/areas';
import { areaCodeOf } from './areaTable';

export interface AreaSource {
  id: string;
  label: string;
  notice: string | null;
  view: LayerBounds;
  codePattern: RegExp;
  // the part of a column's codes that must have an outline
  leastMatched: number;
  // unset when a column is suggested whatever its name is
  columnName?: RegExp;
  editions: () => Promise<OutlineEdition[]>;
}

const MOST_CODES = 0.5;
// years, ages and row numbers are the numbers of some areas too
const MOST_NUMBERS = 0.8;

const UNITED_STATES: LayerBounds = [-125, 24, -66.5, 49.5];

const LETTERS_2 = /^[A-Z]{2}$/;
const NAME = /^[^\d]{4,}$/;

const NATURAL_EARTH_NONE = '-99';

function outlinesByCodes(features: GeoJSON.Feature[], codes: (feature: GeoJSON.Feature) => unknown[], nameField: string): Outline[] {
  return features.flatMap((feature) => {
    const { geometry, properties } = feature;
    const written = codes(feature).filter((code) => code && code !== NATURAL_EARTH_NONE);
    return [...new Set(written.map((code) => areaCodeOf(String(code))))].map((code) => ({
      code,
      geometry,
      properties: { area: properties?.[nameField] },
    }));
  });
}

const COUNTRY_NAMES = ['NAME', 'NAME_LONG', 'NAME_EN', 'NAME_CIAWF', 'ADMIN', 'FORMAL_EN'];

function countries(id: string, codeLabel: string, codePattern: RegExp, leastMatched: number, codes: (feature: GeoJSON.Feature) => unknown[]): AreaSource {
  return {
    id,
    label: `Countries, ${codeLabel}`,
    notice: null,
    view: WORLD,
    codePattern,
    leastMatched,
    editions: async () => [{ outlines: outlinesByCodes(await readCountries(), codes, 'NAME'), credit: COUNTRIES_CREDIT }],
  };
}

const isKosovo = ({ properties }: GeoJSON.Feature) => properties?.ISO_A2_EH === 'XK';
// the world bank and our world in data have codes of their own for it
const KOSOVO_CODES = [OECD_KOSOVO, 'XKX', 'OWID_KOS'];

const CENSUS_ADDRESS = 'https://tigerweb.geo.census.gov/arcgis/rest/services';
const CENSUS_CREDIT = 'U.S. Census Bureau';

async function censusOutlines(year: number, layer: number, where: string, fields: string): Promise<GeoJSON.Feature[]> {
  const parameters = new URLSearchParams({ where, outFields: fields, outSR: '4326', geometryPrecision: '4', f: 'geojson' });
  const answer = (await portalJson(`${CENSUS_ADDRESS}/Generalized_ACS${year}/State_County/MapServer/${layer}/query?${parameters}`)) as {
    features?: GeoJSON.Feature[];
    error?: { message: string };
  };
  // arcgis servers answer HTTP 200 with an error inside
  if (!answer.features) throw new Error(`The Census Bureau answered: ${answer.error?.message}`);
  return answer.features;
}

// the layers with the fewest points, 1:20 million
const STATES = 9;
const COUNTIES = 13;

const readStates = readOnce(() => censusOutlines(2025, STATES, '1=1', 'GEOID,NAME,STUSAB'));

const readCounties = readOnce(async () => {
  const [current, former] = await Promise.all([
    censusOutlines(2025, COUNTIES, '1=1', 'GEOID,NAME'),
    // connecticut replaced its counties in 2022, and alaska split valdez-cordova in 2019
    censusOutlines(2018, COUNTIES, "STATE='09' OR GEOID='02261'", 'GEOID,NAME'),
  ]);
  return [...current, ...former];
});

// oglala lakota and kusilvak got new numbers with their new names in 2015
const FORMER_COUNTY_NUMBERS: Record<string, string> = { '46102': '46113', '02158': '02270' };

function unitedStates(id: string, label: string, codePattern: RegExp, leastMatched: number, read: () => Promise<GeoJSON.Feature[]>, codes: (properties: GeoJSON.GeoJsonProperties) => unknown[]): AreaSource {
  return {
    id,
    label,
    notice: null,
    view: UNITED_STATES,
    codePattern,
    leastMatched,
    editions: async () => [{ outlines: outlinesByCodes(await read(), ({ properties }) => codes(properties), 'NAME'), credit: CENSUS_CREDIT }],
  };
}

export const KNOWN_AREAS: AreaSource[] = [
  countries('country-2', '2-letter codes', LETTERS_2, MOST_CODES, ({ properties }) => [properties?.ISO_A2_EH, EUROSTAT_CODES[properties?.ISO_A2_EH]]),
  countries('country-3', '3-letter codes', /^[A-Z]{3}$/, MOST_CODES, (feature) =>
    isKosovo(feature) ? KOSOVO_CODES : [feature.properties?.ISO_A3_EH],
  ),
  countries('country-name', 'English names', NAME, MOST_CODES, ({ properties }) => COUNTRY_NAMES.map((field) => properties?.[field])),
  {
    ...countries('country-number', 'ISO numbers', /^\d{1,3}$/, MOST_NUMBERS, ({ properties }) => [properties?.ISO_N3_EH]),
    columnName: /country|code|m49|iso_?n3|\biso\b|3166/i,
  },
  unitedStates('us-state', 'US states, 2-letter codes', LETTERS_2, MOST_CODES, readStates, (state) => [state?.STUSAB]),
  unitedStates('us-state-name', 'US states, names', NAME, MOST_CODES, readStates, (state) => [state?.NAME]),
  {
    ...unitedStates('us-state-number', 'US states, FIPS numbers', /^\d{1,2}$/, MOST_NUMBERS, readStates, (state) => [state?.GEOID]),
    columnName: /state|fips|geo_?id|code|^st$/i,
  },
  unitedStates('us-county', 'US counties, FIPS numbers', /^\d{4,5}$/, MOST_NUMBERS, readCounties, (county) => [county?.GEOID, FORMER_COUNTY_NUMBERS[county?.GEOID]]),
  ...NUTS_LEVELS.map(
    ({ level, label }): AreaSource => ({
      id: `nuts${level}`,
      label: `European ${label.charAt(0).toLowerCase()}${label.slice(1)}`,
      notice: NUTS_NOTICE,
      view: EUROPE,
      codePattern: nutsPattern(level),
      leastMatched: MOST_CODES,
      editions: readOnce(() => nutsEditions(level)),
    }),
  ),
];

const ANY_CODE = /./;
const WHOLE_EARTH: LayerBounds = [-180, -90, 180, 90];

const polygonsOf = (layer: AgentLayer) => shownFeatures(layer).features.filter(({ geometry }) => geometry?.type === 'Polygon' || geometry?.type === 'MultiPolygon');

export const hasPolygons = (layer: AgentLayer) => polygonsOf(layer).length > 0;

export const layerColumns = (layer: AgentLayer) => propertyKeys({ id: layer.id, name: layer.name, geojson: shownFeatures(layer) });

export function layerAreas(layer: AgentLayer, column: string): AreaSource {
  const editions = async (): Promise<OutlineEdition[]> => {
    const outlines = polygonsOf(layer).flatMap(({ geometry, properties }) => {
      const code: unknown = properties?.[column];
      return code === null || code === undefined || code === '' ? [] : [{ code: areaCodeOf(String(code)), geometry, properties }];
    });
    return [{ outlines, credit: layer.attribution ?? '' }];
  };
  return {
    id: column,
    label: `${layer.name}, ${column}`,
    notice: null,
    view: WHOLE_EARTH,
    codePattern: ANY_CODE,
    leastMatched: MOST_CODES,
    editions,
  };
}
