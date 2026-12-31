import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Group, Loader, Modal, ScrollArea, Select, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { guessedNumber, parseCsv, type CsvTable, type DecimalMark } from '../../lib/csv';
import { useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import type { OutlineEdition } from '../statistics/areas';
import { joinBestEdition } from '../statistics/joinByAreaCode';
import { newestFullPeriod, periodsOf } from '../statistics/statistics';
import { addAreaTable } from './addAreaTable';
import { hasPolygons, KNOWN_AREAS, layerAreas, layerColumns, type AreaSource } from './areaSources';
import {
  areaRows,
  areaTable,
  chooseGroups,
  isPeriodColumn,
  isRowNumberColumn,
  nameColumnOf,
  periodColumnOf,
  repeatedAreas,
  tableName,
  valueColumnOf,
  type AreaTable,
  type TableColumn,
} from './areaTable';
import { findAreas, matchWeight, type FoundAreas } from './findAreas';
import { useAreaTableStore } from './store';

interface AreaChoice {
  codeColumn: number;
  source: AreaSource | null;
  // unset for the outlines that viewtopia knows
  layerId: string | null;
}

async function bestInLayer(table: AreaTable, layer: AgentLayer, codeColumn: number | null) {
  const { found } = await findAreas(table, layerColumns(layer).map((column) => layerAreas(layer, column)));
  const best = found.find((entry) => entry.codeColumn === codeColumn) ?? found[0];
  return best ? { ...best, layerId: layer.id } : null;
}

async function firstAreas(table: AreaTable, polygonLayers: AgentLayer[]) {
  const known = await findAreas(table, KNOWN_AREAS);
  // the row numbers of a layer are often the same numbers as these
  const codeColumns = table.columns.filter((column) => !isPeriodColumn(column) && !isRowNumberColumn(column));
  const inLayers = await Promise.all(polygonLayers.map((layer) => bestInLayer({ ...table, columns: codeColumns }, layer, null)));
  const suggested = known.found.filter(({ source, codeColumn }) => source.columnName?.test(table.columns[codeColumn].name) ?? true);
  const best = [...suggested.slice(0, 1).map((entry) => ({ ...entry, layerId: null })), ...inLayers.filter((entry) => entry !== null)];
  const first: AreaChoice | undefined = best.sort((one, other) => matchWeight(other) - matchWeight(one))[0];
  return { ...known, first };
}

const columnOptions = (columns: TableColumn[]) => columns.map(({ index, name }) => ({ value: String(index), label: name }));
const rowCount = (count: number) => `${count.toLocaleString('en')} ${count === 1 ? 'row' : 'rows'}`;
const NO_GROUP = '(empty)';

function AreaTableChoices({ table, onFinish, onRetry }: { table: AreaTable; onFinish: () => void; onRetry: () => void }) {
  const layers = useAgentLayerStore((s) => s.layers);
  const polygonLayers = useMemo(() => layers.filter(hasPolygons), [layers]);
  const [found, setFound] = useState<FoundAreas[] | null>(null);
  const [failures, setFailures] = useState<string[]>([]);
  const [choice, setChoice] = useState<AreaChoice>({ codeColumn: 0, source: null, layerId: null });
  const [outlines, setOutlines] = useState<{ source: AreaSource; editions: OutlineEdition[] } | null>(null);
  const [outlineFailure, setOutlineFailure] = useState<string | null>(null);
  const [wantedValue, setWantedValue] = useState<number | null>(null);
  // undefined until the user chooses, null for none
  const [wantedPeriodColumn, setWantedPeriodColumn] = useState<number | null | undefined>(undefined);
  const [wantedPeriod, setWantedPeriod] = useState<string | null>(null);
  const [wantedGroups, setWantedGroups] = useState<Record<number, string>>({});

  useEffect(() => {
    let isCurrent = true;
    void firstAreas(table, useAgentLayerStore.getState().layers.filter(hasPolygons)).then((known) => {
      if (!isCurrent) return;
      if (known.first) setChoice(known.first);
      setFailures(known.failures);
      setFound(known.found);
    });
    return () => {
      isCurrent = false;
    };
  }, [table]);

  const { codeColumn, source, layerId } = choice;
  useEffect(() => {
    if (!source) return;
    let isCurrent = true;
    setOutlineFailure(null);
    source.editions().then(
      (editions) => isCurrent && setOutlines({ source, editions }),
      (failure: Error) => isCurrent && setOutlineFailure(failure.message),
    );
    return () => {
      isCurrent = false;
    };
  }, [source]);

  const periodColumn = wantedPeriodColumn === undefined || wantedPeriodColumn === codeColumn ? (periodColumnOf(table, codeColumn)?.index ?? null) : wantedPeriodColumn;
  const taken = [codeColumn, periodColumn];
  const valueColumn = wantedValue === null || taken.includes(wantedValue) ? valueColumnOf(table, taken, codeColumn) : table.columns[wantedValue];

  const selection = useMemo(() => {
    if (!valueColumn) return null;
    const columns = { codeColumn, periodColumn, valueColumn: valueColumn.index };
    const all = areaRows(table, columns);
    const usable = all.filter(({ areaCode, value }) => areaCode !== '' && value !== null);
    if (usable.length === 0) return null;
    const periods = periodsOf(usable);
    const period = periods.some(({ name }) => name === wantedPeriod) ? wantedPeriod! : newestFullPeriod(periods);
    const { groupChoices, rows } = chooseGroups(table, columns, usable.filter((row) => row.period === period), wantedGroups);
    const inGroups = all.filter((row) => row.period === period && groupChoices.every(({ column, chosen }) => (row.cells[column.index] ?? '') === chosen));
    return {
      periods,
      period,
      groupChoices,
      rows,
      withoutCode: inGroups.filter(({ areaCode }) => areaCode === '').length,
      withoutValue: inGroups.filter(({ areaCode, value }) => areaCode !== '' && value === null).length,
      repeatedCount: repeatedAreas(rows),
      nameColumn: nameColumnOf(table, codeColumn, rows),
    };
  }, [table, codeColumn, periodColumn, valueColumn, wantedPeriod, wantedGroups]);

  const join = useMemo(() => {
    if (!selection || !source || outlines?.source !== source) return null;
    const joined = joinBestEdition(selection.rows, outlines.editions);
    const missing = new Set(joined.unmatched.map(({ areaCode }) => areaCode));
    return { ...joined, matchedRows: selection.rows.filter(({ areaCode }) => !missing.has(areaCode)).length };
  }, [selection, source, outlines]);

  if (!found) {
    return (
      <Group gap="xs">
        <Loader size="xs" />
        <Text size="sm">Comparing the columns with the codes of known areas</Text>
      </Group>
    );
  }

  const chooseCodeColumn = (index: number) => {
    const best = found.find((entry) => entry.codeColumn === index);
    setChoice(layerId || !best ? { ...choice, codeColumn: index } : { ...best, layerId: null });
  };

  const chooseAreas = async (id: string) => {
    const known = KNOWN_AREAS.find((entry) => entry.id === id);
    if (known) {
      setChoice({ codeColumn, source: known, layerId: null });
      return;
    }
    const layer = polygonLayers.find((entry) => entry.id === id)!;
    const best = await bestInLayer(table, layer, codeColumn);
    setChoice(best ?? { codeColumn, source: null, layerId: id });
  };

  const chosenLayer = polygonLayers.find(({ id }) => id === layerId);
  const addToMap = () => {
    if (!join || !selection || !source || !valueColumn) return;
    const { drawn, matchedRows, credit } = join;
    const groups = selection.groupChoices.map(({ chosen }) => chosen).filter(Boolean);
    const name = [`${selection.period} ${valueColumn.name}`.trim(), ...groups].join(', ');
    addAreaTable({ table, codeColumn, valueColumn, name: `${name}: ${table.name}`, credit, drawn, view: source.view });
    notifications.show({
      title: 'Imported',
      message: `${table.name}: ${matchedRows.toLocaleString('en')} of ${rowCount(selection.rows.length)} matched an area`,
      color: 'green',
    });
    onFinish();
  };

  const nameOf = (cells: string[]) => {
    const name = selection?.nameColumn && cells[selection.nameColumn.index];
    return [cells[codeColumn], name].filter(Boolean).join(' ');
  };
  const possibleColumns = [...new Set(found.map((entry) => table.columns[entry.codeColumn].name))];
  const possibleNote = possibleColumns.length > 0 ? ` The numbers in ${possibleColumns.join(', ')} are also the numbers of areas. If they are codes, choose their kind of area.` : '';
  const leftOut = selection && [
    { count: selection.withoutCode, reason: `without a code in ${table.columns[codeColumn].name}` },
    { count: selection.withoutValue, reason: `without a number in ${valueColumn?.name}` },
    { count: table.misalignedRowCount, reason: 'with more cells than the header' },
  ].filter(({ count }) => count > 0);

  return (
    <Stack gap="xs" data-testid="area-table">
      <Text size="sm">
        {source
          ? 'The file has no coordinates, so its rows are drawn as areas, matched by a column of codes or names.'
          : `The file has no coordinates, and no column has the codes of areas known here. Choose a layer with these areas. If it is not on the map yet, add it first, then import this file again.${possibleNote}`}
      </Text>
      <Select
        size="xs"
        label="Column with the areas"
        searchable
        allowDeselect={false}
        data={columnOptions(table.columns)}
        value={String(codeColumn)}
        onChange={(index) => index && chooseCodeColumn(Number(index))}
      />
      <Select
        size="xs"
        label="Kind of area"
        placeholder="Choose the areas"
        searchable
        allowDeselect={false}
        data={[
          { group: 'Known areas', items: KNOWN_AREAS.map(({ id, label }) => ({ value: id, label })) },
          { group: 'Layers on the map', items: polygonLayers.map(({ id, name }) => ({ value: id, label: name })) },
        ]}
        value={layerId ?? source?.id ?? null}
        onChange={(id) => id && void chooseAreas(id)}
      />
      {chosenLayer && (
        <Select
          size="xs"
          label="Column of the layer"
          placeholder="Choose the column with the same codes"
          searchable
          allowDeselect={false}
          data={layerColumns(chosenLayer)}
          value={source?.id ?? null}
          onChange={(column) => column && setChoice({ ...choice, source: layerAreas(chosenLayer, column) })}
        />
      )}
      <Select
        size="xs"
        label="Values"
        placeholder="No column of numbers"
        searchable
        allowDeselect={false}
        data={columnOptions(table.columns.filter(({ index, isNumeric }) => isNumeric && !taken.includes(index)))}
        value={valueColumn ? String(valueColumn.index) : null}
        onChange={(index) => index && setWantedValue(Number(index))}
      />
      <Group grow align="flex-start">
        <Select
          size="xs"
          label="Column with the year or period"
          placeholder="None"
          searchable
          clearable
          data={columnOptions(table.columns.filter(({ index }) => index !== codeColumn))}
          value={periodColumn === null ? null : String(periodColumn)}
          onChange={(index) => setWantedPeriodColumn(index === null ? null : Number(index))}
        />
        {selection && periodColumn !== null && (
          <Select
            size="xs"
            label="Year or period"
            searchable
            allowDeselect={false}
            data={selection.periods.map(({ name, areaCount }) => ({ value: name, label: `${name || NO_GROUP} (${areaCount} ${areaCount === 1 ? 'area' : 'areas'})` }))}
            value={selection.period}
            onChange={setWantedPeriod}
          />
        )}
      </Group>
      {selection?.groupChoices.map(({ column, groups, chosen }) => (
        <Select
          key={column.index}
          size="xs"
          label={column.name}
          searchable
          allowDeselect={false}
          data={groups.map((group) => ({ value: group, label: group || NO_GROUP }))}
          value={chosen}
          onChange={(group) => group !== null && setWantedGroups({ ...wantedGroups, [column.index]: group })}
        />
      ))}

      {source?.notice && (
        <Text size="xs" c="yellow">
          {source.notice}
        </Text>
      )}
      {failures.length > 0 && (
        <Alert color="yellow" p="xs" title="Some outlines could not be read">
          <Text size="xs">{failures.join('. ')}</Text>
          <Button size="compact-xs" variant="subtle" color="yellow" onClick={onRetry}>
            Try again
          </Button>
        </Alert>
      )}
      {outlineFailure && (
        <Text size="xs" c="red">
          The outlines could not be read: {outlineFailure}
        </Text>
      )}
      {source && !join && !outlineFailure && selection && <Loader size="xs" aria-label="Reading the outlines" />}
      {join && selection && (
        <Stack gap={4} data-testid="area-table-matches">
          <Text size="sm" c={join.matchedRows === 0 ? 'red' : 'green'}>
            {join.matchedRows.toLocaleString('en')} of {rowCount(selection.rows.length)} matched an area
          </Text>
          {selection.repeatedCount > 0 && (
            <Text size="xs" c="yellow">
              {selection.repeatedCount.toLocaleString('en')} areas have several rows, and only the last row of each is drawn.
            </Text>
          )}
          {leftOut?.map(({ count, reason }) => (
            <Text key={reason} size="xs" c="dimmed">
              {rowCount(count)} {reason} left out
            </Text>
          ))}
          {join.unmatched.length > 0 && (
            <>
              <Text size="xs">Not matched:</Text>
              <ScrollArea.Autosize mah={90} data-testid="area-table-unmatched">
                <Text size="xs" c="dimmed">
                  {join.unmatched.map(({ cells }) => nameOf(cells)).join(', ')}
                </Text>
              </ScrollArea.Autosize>
            </>
          )}
        </Stack>
      )}
      <Group justify="flex-end">
        <Button size="xs" variant="subtle" color="gray" onClick={onFinish}>
          Cancel
        </Button>
        <Button size="xs" color="violet" disabled={!join || join.matchedCount === 0} onClick={addToMap}>
          Add to map
        </Button>
      </Group>
    </Stack>
  );
}

const SEPARATOR_NAMES: Record<string, string> = { ';': 'semicolons', '\t': 'tabs', ',': 'commas' };

function FileFormat({ csv, onChooseMark }: { csv: CsvTable; onChooseMark: (mark: DecimalMark) => void }) {
  const { separator, hasDecimalCommas, linesAboveHeader, numberGuess } = csv;
  const notes = [
    separator !== ',' && `Columns are separated by ${SEPARATOR_NAMES[separator]}.`,
    hasDecimalCommas && 'Numbers have decimal commas.',
    linesAboveHeader > 0 && `${rowCount(linesAboveHeader)} above the header left out.`,
  ].filter(Boolean);
  return (
    <>
      {notes.length > 0 && (
        <Text size="xs" c="dimmed" data-testid="area-table-format">
          {notes.join(' ')}
        </Text>
      )}
      {numberGuess && (
        <Select
          size="xs"
          label={`Numbers like ${numberGuess.example}`}
          description="The file does not show whether these are thousands or decimals."
          allowDeselect={false}
          data={([',', '.'] as const).map((mark) => ({
            value: mark,
            label: `${numberGuess.example.includes(mark) ? 'Decimals' : 'Thousands'}: ${guessedNumber(numberGuess, mark)}`,
          }))}
          value={numberGuess.decimalMark}
          onChange={(mark) => mark && onChooseMark(mark as DecimalMark)}
        />
      )}
    </>
  );
}

function AreaTableFile({ fileName, text, onFinish }: { fileName: string; text: string; onFinish: () => void }) {
  const [chosenMark, setChosenMark] = useState<DecimalMark | undefined>(undefined);
  const [attempt, setAttempt] = useState(1);
  const csv = useMemo(() => parseCsv(text, chosenMark), [text, chosenMark]);
  const table = useMemo(() => areaTable(fileName, csv), [fileName, csv]);
  return (
    <Stack gap="xs">
      <FileFormat csv={csv} onChooseMark={setChosenMark} />
      <AreaTableChoices key={`${chosenMark} ${attempt}`} table={table} onFinish={onFinish} onRetry={() => setAttempt(attempt + 1)} />
    </Stack>
  );
}

export function AreaTableDialog() {
  const file = useAreaTableStore((s) => s.waiting[0]);
  const waitingCount = useAreaTableStore((s) => s.waiting.length);
  const finishFirst = useAreaTableStore((s) => s.finishFirst);
  if (!file) return null;
  return (
    <Modal opened centered closeOnClickOutside={false} onClose={finishFirst} title={`Areas of ${tableName(file.fileName)}${waitingCount > 1 ? `, 1 of ${waitingCount} files` : ''}`}>
      <AreaTableFile key={`${file.fileName} ${waitingCount}`} {...file} onFinish={finishFirst} />
    </Modal>
  );
}
