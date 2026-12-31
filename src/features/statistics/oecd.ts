import { portalJson } from '../openData/openData';
import { countryLevels, WORLD } from './areas';
import { sampleAreas, seriesWithValues, type StatisticsOffice, type StatisticsTable, type StatisticsValue, type TableChoices, type TableEntry } from './statistics';

const ADDRESS = 'https://sdmx.oecd.org/public/rest';
const STRUCTURE = { Accept: 'application/vnd.sdmx.structure+json; version=1.0' };
const DATA = { Accept: 'application/vnd.sdmx.data+json; version=1.0' };
const AREA = 'REF_AREA';
const TIME = 'TIME_PERIOD';

interface TableList {
  data: { dataflows: { id: string; agencyID: string; version: string; name: string }[] };
}

interface StructureAnswer {
  data: {
    dataStructures: { dataStructureComponents: { dimensionList: { dimensions: { id: string; position: number }[] } } }[];
    contentConstraints: { cubeRegions?: { keyValues: { id: string; values: string[] }[] }[] }[];
  };
}

interface Component {
  id: string;
  name: string;
  values: { id: string; name: string; order?: number }[];
}

interface DataAnswer {
  data: {
    structure: { dimensions: { observation: Component[] }; attributes: { observation: Component[] } };
    dataSets: { observations: Record<string, [number | string | null, ...(number | null)[]]> }[];
  };
}

async function readTables(): Promise<TableEntry[]> {
  const { data } = (await portalJson(`${ADDRESS}/dataflow/all/all/latest?detail=allstubs`, STRUCTURE)) as TableList;
  return data.dataflows.map(({ id, agencyID, version, name }) => ({ id: `${agencyID},${id},${version}`, title: name }));
}

const inOrder = ({ values }: Component) => [...values].sort((left, right) => (left.order ?? 0) - (right.order ?? 0));

function choicesOf({ data }: DataAnswer): TableChoices {
  const components = data.structure.dimensions.observation;
  const areaAt = components.findIndex(({ id }) => id === AREA);
  const timeAt = components.findIndex(({ id }) => id === TIME);
  const kept = components.flatMap((component, at) => (at === areaAt || at === timeAt ? [] : [{ at, id: component.id, label: component.name, ordered: inOrder(component) }]));
  const sample = Object.keys(data.dataSets[0].observations).map((key) => {
    const values = key.split(':').map((position, at) => components[at].values[Number(position)]);
    const rank = kept.map(({ at, ordered }) => ordered.indexOf(values[at]));
    return { rank, series: kept.map(({ at }) => values[at].id), areaCode: values[areaAt].id, period: values[timeAt].id };
  });
  sample.sort((left, right) => left.rank.map((place, at) => place - right.rank[at]).find((difference) => difference !== 0) ?? 0);
  return {
    dimensions: kept.map(({ id, label, ordered }) => ({ id, label, categories: ordered.map((value) => ({ code: value.id, label: value.name })) })),
    series: seriesWithValues(sample),
  };
}

function valuesOf({ data }: DataAnswer): StatisticsValue[] {
  const { dimensions, attributes } = data.structure;
  const areaAt = dimensions.observation.findIndex(({ id }) => id === AREA);
  const timeAt = dimensions.observation.findIndex(({ id }) => id === TIME);
  const multiplierAt = attributes.observation.findIndex(({ id }) => id === 'UNIT_MULT');
  return Object.entries(data.dataSets[0].observations).flatMap(([key, [value, ...positions]]) => {
    if (value === null) return [];
    const at = key.split(':').map(Number);
    const area = dimensions.observation[areaAt].values[at[areaAt]];
    const multiplier = positions[multiplierAt] ?? null;
    const exponent = multiplier === null ? 0 : Number(attributes.observation[multiplierAt].values[multiplier].id);
    return [{ areaCode: area.id, areaName: area.name, period: dimensions.observation[timeAt].values[at[timeAt]].id, value: Number(value) * 10 ** exponent }];
  });
}

async function openTable({ id, title }: TableEntry): Promise<StatisticsTable> {
  const { data } = (await portalJson(
    `${ADDRESS}/availableconstraint/${id}/all/all/${AREA}?mode=exact&references=datastructure`,
    STRUCTURE,
  )) as StructureAnswer;
  const dimensionIds = data.dataStructures[0].dataStructureComponents.dimensionList.dimensions
    .sort((left, right) => left.position - right.position)
    .map((dimension) => dimension.id);
  const keyValues = data.contentConstraints[0].cubeRegions?.flatMap((region) => region.keyValues) ?? [];
  const areaCodes = keyValues.find((entry) => entry.id === AREA)?.values ?? [];

  const read = async (areas: string[], chosenCodes: Record<string, string>, parameters: string) => {
    const codes = dimensionIds.map((dimension) => (dimension === AREA ? areas.join('+') : (chosenCodes[dimension] ?? '')));
    // the oecd repeats the keys of an object when its observations are grouped by series, and the json reader keeps the last one only
    return (await portalJson(`${ADDRESS}/data/${id}/${codes.join('.')}?dimensionAtObservation=AllDimensions&${parameters}`, DATA)) as DataAnswer;
  };
  return {
    title,
    credit: `OECD (${id.split(',')[1]})`,
    levels: await countryLevels(areaCodes, 'ISO_A3_EH', WORLD),
    choices: async (level) => choicesOf(await read(sampleAreas(level.codes), {}, 'detail=dataonly&lastNObservations=1')),
    values: async (level, chosenCodes) => valuesOf(await read(level.codes, chosenCodes, 'detail=full')),
  };
}

export const OECD: StatisticsOffice = {
  name: 'OECD',
  readTables,
  pageUrl: (id) => {
    const [agency, name] = id.split(',');
    return `https://data-explorer.oecd.org/vis?${new URLSearchParams({ 'df[ds]': 'dsDisseminateFinalDMZ', 'df[id]': name, 'df[ag]': agency })}`;
  },
  openTable,
};
