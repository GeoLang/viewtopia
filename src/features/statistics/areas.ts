import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { portalJson } from '../openData/openData';

export interface Outline {
  code: string;
  geometry: GeoJSON.Geometry;
}

export interface OutlineEdition {
  outlines: Outline[];
  credit: string;
}

export interface AreaLevel {
  id: string;
  label: string;
  codes: string[];
  notice: string | null;
  view: LayerBounds;
  editions: () => Promise<OutlineEdition[]>;
}

export const EUROPE: LayerBounds = [-25, 34, 45, 71.5];
export const WORLD: LayerBounds = [-55, 0, 75, 65];

const COUNTRIES_URL =
  'https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/ne_50m_admin_0_countries.geojson';

type CountryCodeColumn = 'ISO_A2_EH' | 'ISO_A3_EH';

const EUROSTAT_CODES: Record<string, string> = { GR: 'EL', GB: 'UK' };

const OECD_KOSOVO = 'XKV';

async function countryOutlines(column: CountryCodeColumn): Promise<OutlineEdition> {
  const { features } = (await portalJson(COUNTRIES_URL)) as GeoJSON.FeatureCollection;
  const outlines = features.map(({ properties, geometry }) => {
    const isKosovo = column === 'ISO_A3_EH' && properties?.ISO_A2_EH === 'XK';
    const code = isKosovo ? OECD_KOSOVO : String(properties?.[column]);
    return { code: EUROSTAT_CODES[code] ?? code, geometry };
  });
  return { outlines, credit: 'Made with Natural Earth' };
}

export async function countryLevels(codes: string[], column: CountryCodeColumn, view: LayerBounds): Promise<AreaLevel[]> {
  const edition = await countryOutlines(column);
  const outlined = new Set(edition.outlines.map(({ code }) => code));
  const countries = codes.filter((code) => outlined.has(code));
  if (countries.length < 2) return [];
  return [{ id: 'country', label: 'Countries', codes: countries, notice: null, view, editions: async () => [edition] }];
}

const NUTS_EDITIONS = [2024, 2021];
const NUTS_LEVELS = [
  { level: 3, label: 'Small regions (NUTS 3)' },
  { level: 2, label: 'Regions (NUTS 2)' },
  { level: 1, label: 'Large regions (NUTS 1)' },
];
// codes like EU28 and EA19 are groups of countries
const COUNTRY_GROUP = /^(EU|EA)/;

async function nutsOutlines(edition: number, level: number): Promise<OutlineEdition> {
  const { features } = (await portalJson(
    `https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_20M_${edition}_4326_LEVL_${level}.geojson`,
  )) as GeoJSON.FeatureCollection;
  return {
    outlines: features.map(({ properties, geometry }) => ({ code: String(properties?.NUTS_ID), geometry })),
    credit: '© EuroGeographics for the administrative boundaries',
  };
}

export function nutsLevels(codes: string[]): AreaLevel[] {
  return NUTS_LEVELS.flatMap(({ level, label }) => {
    const pattern = new RegExp(`^[A-Z]{2}[0-9A-Z]{${level}}$`);
    const regions = codes.filter((code) => pattern.test(code) && !COUNTRY_GROUP.test(code));
    if (regions.length < 2) return [];
    return [
      {
        id: `nuts${level}`,
        label,
        codes: regions,
        notice: 'Eurostat allows the use of these region outlines for non-commercial purposes only.',
        view: EUROPE,
        editions: () => Promise.all(NUTS_EDITIONS.map((edition) => nutsOutlines(edition, level))),
      },
    ];
  });
}
