export interface SiteMeasure {
  key: string;
  label: string;
  meaning: string;
  unit: string;
  // null writes one decimal under 100 and none above
  decimals: number | null;
  fewerIsBetter: boolean;
}

export interface TravelTime {
  minutes: number;
  mode: string;
}

const TRAVEL_MODE_WORDS: Record<string, string> = {
  driving: 'drive',
  walking: 'walk',
  cycling: 'bike ride',
};

export function travelTimeText({ minutes, mode }: TravelTime): string {
  return `${minutes} minute ${TRAVEL_MODE_WORDS[mode] ?? mode}`;
}

type MeasureText = Omit<SiteMeasure, 'key'>;

const COMPETITORS_OF_UNKNOWN_TYPE = 'Businesses of the competing type named in the request';

const SCORE_SITES_MEASURES: Record<string, MeasureText> = {
  population: {
    label: 'Population within 2 km',
    meaning: 'People who live within 2 km of the site, in a straight line.',
    unit: '',
    decimals: 0,
    fewerIsBetter: false,
  },
  amenities: {
    label: 'Shops and food places within 1 km',
    meaning: 'Shops, cafes, restaurants and bars within 1 km of the site.',
    unit: '',
    decimals: 0,
    fewerIsBetter: false,
  },
  transport: {
    label: 'Transit stops within 1 km',
    meaning:
      'Bus stops, platforms and stations within 1 km of the site. A stop and its platform count separately.',
    unit: '',
    decimals: 0,
    fewerIsBetter: false,
  },
  flood_risk: {
    label: 'Ground elevation',
    meaning: 'Height of the ground at the site. Higher ground stands in for a lower flood risk.',
    unit: ' m',
    decimals: 0,
    fewerIsBetter: false,
  },
  green_space: {
    label: 'Green space within 1 km',
    meaning: 'Share of the land within 1 km that is park, garden, grass or forest.',
    unit: '%',
    decimals: 1,
    fewerIsBetter: false,
  },
  competition: {
    label: 'Competitors within 1 km',
    meaning: `${COMPETITORS_OF_UNKNOWN_TYPE}, within 1 km of the site.`,
    unit: '',
    decimals: 0,
    fewerIsBetter: true,
  },
};

const TRADE_AREA_MEASURES: Record<string, MeasureText> = {
  population: {
    label: 'Population',
    meaning: 'People who live in the trade area.',
    unit: '',
    decimals: 0,
    fewerIsBetter: false,
  },
  competitors: {
    label: 'Competitors',
    meaning: `${COMPETITORS_OF_UNKNOWN_TYPE}, in the trade area.`,
    unit: '',
    decimals: 0,
    fewerIsBetter: true,
  },
  anchor_transit: {
    label: 'Transit stops',
    meaning: 'Transit stops, platforms and stations in the trade area. A stop and its platform count separately.',
    unit: '',
    decimals: 0,
    fewerIsBetter: false,
  },
  area_km2: {
    label: 'Area',
    meaning: 'Land and water in the trade area.',
    unit: ' km²',
    decimals: 1,
    fewerIsBetter: false,
  },
};

const ANCHOR_COLUMN = /^anchor_(.+)$/;
const CENSUS_COLUMN = /^census_(.+)_(sum|mean)$/;

function columnText(column: string): string {
  const words = column.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const WITHIN_DISTANCE = /within [12] km/;

export function scoreSitesMeasure(criterion: string, travelTime: TravelTime | null): SiteMeasure {
  const text = SCORE_SITES_MEASURES[criterion] ?? {
    label: columnText(criterion),
    meaning: `The ${criterion} column of the scored sites.`,
    unit: '',
    decimals: null,
    fewerIsBetter: false,
  };
  if (!travelTime) return { key: criterion, ...text };
  const area = `within a ${travelTimeText(travelTime)}`;
  return {
    key: criterion,
    ...text,
    label: text.label.replace(WITHIN_DISTANCE, area),
    meaning: text.meaning.replace(', in a straight line', '').replace(WITHIN_DISTANCE, area),
  };
}

export function isAverageOfMedians(column: string): boolean {
  const census = CENSUS_COLUMN.exec(column);
  return census !== null && census[2] === 'mean' && census[1].includes('median');
}

function tradeAreaText(column: string): MeasureText {
  const known = TRADE_AREA_MEASURES[column];
  if (known) return known;

  const anchor = ANCHOR_COLUMN.exec(column)?.[1];
  if (anchor) {
    const label = columnText(anchor);
    return { label, meaning: `${label} in the trade area.`, unit: '', decimals: 0, fewerIsBetter: false };
  }

  const census = CENSUS_COLUMN.exec(column);
  if (census) {
    const label = columnText(census[1]);
    return census[2] === 'sum'
      ? {
          label: `${label} (census)`,
          meaning: `${label} of the census areas, by the share of each one in the trade area.`,
          unit: '',
          decimals: 0,
          fewerIsBetter: false,
        }
      : {
          label: `${label} (average of census areas)`,
          meaning: isAverageOfMedians(column)
            ? `Average of the ${label.toLowerCase()} of each census area, weighted by land area. It is not the median of the trade area.`
            : `Average of the ${label.toLowerCase()} of each census area, weighted by land area.`,
          unit: '',
          decimals: null,
          fewerIsBetter: false,
        };
  }

  const label = columnText(column);
  return { label, meaning: `The ${column} column of the trade areas.`, unit: '', decimals: 0, fewerIsBetter: false };
}

export function tradeAreaMeasure(column: string): SiteMeasure {
  return { key: column, ...tradeAreaText(column) };
}

export interface Competitors {
  type: string | null;
  file: string | null;
}

export function withCompetitorWording(measures: SiteMeasure[], { type, file }: Competitors): SiteMeasure[] {
  if (!type && !file) return measures;
  const counted = file ? `Places in the competitor list "${file}"` : `Places tagged as "${type}" in OpenStreetMap`;
  return measures.map((measure) => ({
    ...measure,
    meaning: measure.meaning.replace(COMPETITORS_OF_UNKNOWN_TYPE, () => counted),
  }));
}

const MISSING_FIGURE = 'n/a';

export function figureText(value: number | null, { unit, decimals }: SiteMeasure): string {
  if (value === null) return MISSING_FIGURE;
  const digits = decimals ?? (Math.abs(value) < 100 ? 1 : 0);
  const figure = value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${figure}${unit}`;
}

const MEASURE_ORDER = [
  'population',
  'transport',
  'amenities',
  'competition',
  'competitors',
  'green_space',
  'flood_risk',
];

// a shared map gives the columns back in alphabetical order
export function inReadingOrder(measures: SiteMeasure[]): SiteMeasure[] {
  const place = (measure: SiteMeasure) => {
    const index = MEASURE_ORDER.indexOf(measure.key);
    if (index >= 0) return index;
    return measure.key === 'area_km2' ? MEASURE_ORDER.length + 1 : MEASURE_ORDER.length;
  };
  return [...measures].sort(
    (first, second) => place(first) - place(second) || first.key.localeCompare(second.key),
  );
}
