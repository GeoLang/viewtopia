import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addStatistics } from '../../src/features/statistics/addStatistics';
import { EUROSTAT } from '../../src/features/statistics/eurostat';
import { OECD } from '../../src/features/statistics/oecd';
import {
  codesByDimension,
  firstSeries,
  newestFullPeriod,
  periodsOf,
  seriesLabels,
  seriesWithCode,
  seriesWithValues,
  statisticsPortal,
} from '../../src/features/statistics/statistics';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { COUNTRIES, EUROSTAT_CODES, EUROSTAT_TABLES, eurostatData, REGIONS_2021, REGIONS_2024 } from '../statisticsOffices';

const requests: URL[] = [];

function serve(answers: (url: URL) => unknown) {
  vi.stubGlobal('fetch', async (address: string) => {
    const url = new URL(address);
    requests.push(url);
    if (url.hostname === 'cdn.jsdelivr.net') return new Response(JSON.stringify(COUNTRIES));
    const answer = answers(url);
    return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer));
  });
}

function eurostat({ pathname, searchParams }: URL): unknown {
  if (pathname.includes('/dataflow/')) return EUROSTAT_TABLES;
  if (pathname.includes('/contentconstraint/')) return EUROSTAT_CODES;
  if (pathname.includes('NUTS_RG')) return pathname.includes('2024') ? REGIONS_2024 : REGIONS_2021;
  return eurostatData(searchParams);
}

beforeEach(() => {
  requests.length = 0;
  useAgentLayerStore.setState({ layers: [] });
});
afterEach(() => vi.unstubAllGlobals());

async function openRegions() {
  serve(eurostat);
  const table = await EUROSTAT.openTable({ id: 'unemp_r', title: 'Unemployment' });
  const level = table.levels[0];
  return { table, level, choices: await table.choices(level) };
}

it('a search needs every word, lists short titles first, leaves out saved views and reads the list once', async () => {
  serve(eurostat);
  const { search } = statisticsPortal(EUROSTAT);
  const { datasets, hasMore } = await search('unemployment nuts', 0);
  expect(datasets.map(({ id }) => id)).toEqual(['Eurostat/unemp_r', 'Eurostat/unemp_long']);
  expect(hasMore).toBe(false);
  await search('population', 0);
  expect(requests).toHaveLength(1);
});

it('a eurostat table offers regions and countries, without groups of countries', async () => {
  const { table } = await openRegions();
  expect(table.levels.map(({ id, codes }) => [id, codes])).toEqual([
    ['nuts2', ['DE11', 'FR10', 'ITC4', 'ITZZ']],
    ['country', ['DE', 'EL', 'FR']],
  ]);
});

it('only combinations with values are offered, the total in percent first', async () => {
  const { choices } = await openRegions();
  expect(choices.series).toEqual([['M', 'THS'], ['T', 'PC_ACT']]);
  expect(firstSeries(choices)).toEqual(['T', 'PC_ACT']);
  expect(seriesWithCode(choices, ['T', 'PC_ACT'], 0, 'M')).toEqual(['M', 'THS']);
});

it('among equal choices the one with the most areas, then the newest values, comes first', () => {
  const sample = (name: string, areaCode: string, period: string) => ({ series: [name], areaCode, period });
  const samples = [sample('old', 'DE', '2013'), sample('old', 'FR', '2013'), sample('one area', 'DE', '2025'), sample('new', 'DE', '2024'), sample('new', 'FR', '2024')];
  expect(seriesWithValues(samples)).toEqual([['new'], ['old'], ['one area']]);
});

it('a year becomes a coloured layer with its credit, and areas without an outline are listed', async () => {
  const { table, level, choices } = await openRegions();
  const series = firstSeries(choices);
  const values = await table.values(level, codesByDimension(choices, series));
  const period = newestFullPeriod(periodsOf(values));
  expect(period).toBe('2023');

  const status = await addStatistics({ name: `Unemployment: ${seriesLabels(choices, series).join(', ')}`, credit: table.credit, level, period, values });
  expect(status.text).toBe('3 of 4 areas matched: 2023 Unemployment: Total, Percent. No outline for Extra-Regio');
  const [layer] = useAgentLayerStore.getState().layers;
  expect(layer.attribution).toBe('Eurostat (unemp_r), © EuroGeographics for the administrative boundaries');
  expect(layer.symbology).toMatchObject({ kind: 'graduated', field: 'value', method: 'quantile' });
  expect(layer.geojson.features.map(({ properties }) => [properties?.code, properties?.name, properties?.value])).toEqual([
    ['DE11', 'Stuttgart', 3],
    ['FR10', 'Paris', 13],
    ['ITC4', 'Lombardia', 23],
  ]);
});

const component = (id: string, ...codes: string[]) => ({ id, name: id, values: codes.map((code) => ({ id: code, name: `${code} name` })) });

it('an oecd table is read by its key, and values in thousands are multiplied', async () => {
  serve(({ pathname }) => {
    if (pathname.includes('/availableconstraint/')) {
      const dimensions = [{ id: 'MEASURE', position: 1 }, { id: 'FREQ', position: 0 }, { id: 'REF_AREA', position: 2 }];
      return {
        data: {
          dataStructures: [{ dataStructureComponents: { dimensionList: { dimensions } } }],
          contentConstraints: [{ cubeRegions: [{ keyValues: [{ id: 'REF_AREA', values: ['DEA', 'DEU', 'FRA', 'XKV', 'OECD'] }] }] }],
        },
      };
    }
    return {
      data: {
        structure: {
          dimensions: {
            observation: [component('FREQ', 'A'), component('MEASURE', 'POP'), component('REF_AREA', 'FRA', 'DEU'), component('TIME_PERIOD', '2021', '2022')],
          },
          attributes: { observation: [component('OBS_STATUS', 'A'), component('UNIT_MULT', '0', '3')] },
        },
        dataSets: [{ observations: { '0:0:0:0': [67.5, 0, 1], '0:0:0:1': [null, 0, 1], '0:0:1:1': ['83', 0, 0] } }],
      },
    };
  });
  const table = await OECD.openTable({ id: 'OECD.X,DSD@DF_POP,1.0', title: 'Population' });
  const [level] = table.levels;
  expect(level.codes).toEqual(['DEU', 'FRA', 'XKV']);
  const choices = await table.choices(level);
  const values = await table.values(level, codesByDimension(choices, firstSeries(choices)));
  expect(requests.at(-1)?.pathname).toContain('/OECD.X,DSD@DF_POP,1.0/A.POP.DEU+FRA+XKV');
  // answers grouped by series have repeated keys, which lose values
  expect(requests.at(-1)?.searchParams.get('dimensionAtObservation')).toBe('AllDimensions');
  expect(values.map(({ areaCode, period, value }) => [areaCode, period, value])).toEqual([
    ['FRA', '2021', 67500],
    ['DEU', '2022', 83],
  ]);
});
