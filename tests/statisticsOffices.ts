const square = (west: number) => ({ type: 'Polygon', coordinates: [[[west, 45], [west + 5, 45], [west + 5, 50], [west, 50], [west, 45]]] });

const outlines = (column: string, codes: string[]) => ({
  type: 'FeatureCollection',
  features: codes.map((code, at) => ({ type: 'Feature', geometry: square(at * 5), properties: { [column]: code } })),
});

const country = (ISO_A2_EH: string, ISO_A3_EH: string, west: number) => ({ type: 'Feature', geometry: square(west), properties: { ISO_A2_EH, ISO_A3_EH } });
export const COUNTRIES = {
  type: 'FeatureCollection',
  features: [country('DE', 'DEU', 5), country('FR', 'FRA', 0), country('GR', 'GRC', 20), country('XK', '-99', 25)],
};

export const REGIONS_2024 = outlines('NUTS_ID', ['DE11']);
export const REGIONS_2021 = outlines('NUTS_ID', ['DE11', 'FR10', 'ITC4']);

export const EUROSTAT_TABLES = {
  link: {
    item: [
      { label: 'Unemployment rates by sex and NUTS 2 region, long title', extension: { id: 'UNEMP_LONG' } },
      { label: 'Unemployment rates by sex and NUTS 2 region', extension: { id: 'UNEMP_R' } },
      { label: 'Unemployment rates by sex and NUTS 2 region', extension: { id: 'UNEMP_R$DV_1' } },
      { label: 'Population', extension: { id: 'POP' } },
    ],
  },
};

const xmlCodes = (id: string, codes: string[]) => `<c:KeyValue id="${id}">${codes.map((code) => `<c:Value>${code}</c:Value>`).join('')}</c:KeyValue>`;
export const EUROSTAT_CODES = `<m:Structure xmlns:m="m" xmlns:c="c">${xmlCodes('sex', ['M', 'T'])}${xmlCodes('geo', ['EU28', 'EA', 'DE', 'EL', 'FR', 'DE11', 'FR10', 'ITC4', 'ITZZ'])}</m:Structure>`;

const category = (labels: Record<string, string>) => ({
  index: Object.fromEntries(Object.keys(labels).map((code, at) => [code, at])),
  label: labels,
});

// men have values in thousands only, and the total in percent only
export function eurostatData(parameters: URLSearchParams) {
  const sexes: Record<string, string> = { M: 'Males', T: 'Total' };
  const units: Record<string, string> = { THS: 'Thousand persons', PC_ACT: 'Percent' };
  const areas: Record<string, string> = { DE11: 'Stuttgart', FR10: 'Paris', ITC4: 'Lombardia', ITZZ: 'Extra-Regio' };
  const periods = { '2022': '2022', '2023': '2023', '2024': '2024' };
  const sexCodes = Object.keys(sexes).filter((code) => [null, code].includes(parameters.get('sex')));
  const unitCodes = Object.keys(units).filter((code) => [null, code].includes(parameters.get('unit')));
  const value: Record<string, number> = {};
  let position = 0;
  for (const sex of sexCodes) {
    for (const unit of unitCodes) {
      Object.keys(areas).forEach((area, areaAt) => {
        for (const period of Object.keys(periods)) {
          const isFilled = (sex === 'T') === (unit === 'PC_ACT') && (period !== '2024' || area === 'DE11');
          if (isFilled) value[position] = Number(period) - 2020 + areaAt * 10;
          position += 1;
        }
      });
    }
  }
  const only = (labels: Record<string, string>, codes: string[]) => category(Object.fromEntries(codes.map((code) => [code, labels[code]])));
  return {
    id: ['sex', 'unit', 'geo', 'time'],
    size: [sexCodes.length, unitCodes.length, 4, 3],
    value,
    dimension: {
      sex: { label: 'Sex', category: only(sexes, sexCodes) },
      unit: { label: 'Unit of measure', category: only(units, unitCodes) },
      geo: { label: 'Area', category: category(areas) },
      time: { label: 'Time', category: category(periods) },
    },
  };
}

const censusAreas = (areas: string[][]) => ({
  type: 'FeatureCollection',
  features: areas.map(([GEOID, NAME, STUSAB], at) => ({ type: 'Feature', geometry: square(at * 5 - 120), properties: { GEOID, NAME, STUSAB } })),
});

export const STATES = censusAreas([['01', 'Alabama', 'AL'], ['02', 'Alaska', 'AK'], ['12', 'Florida', 'FL'], ['15', 'Hawaii', 'HI'], ['56', 'Wyoming', 'WY']]);
export const COUNTIES = censusAreas([['01001', 'Autauga County'], ['01003', 'Baldwin County'], ['01005', 'Barbour County'], ['46102', 'Oglala Lakota County'], ['02068', 'Denali Borough']]);
export const FORMER_COUNTIES = censusAreas([['09001', 'Fairfield County']]);
