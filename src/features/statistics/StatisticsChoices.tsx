import { useEffect, useRef, useState } from 'react';
import { Button, Loader, Select, Stack, Text } from '@mantine/core';
import type { ImportStatus } from '../../lib/importFiles';
import { addStatistics } from './addStatistics';
import type { AreaLevel } from './areas';
import {
  codesByDimension,
  firstSeries,
  newestFullPeriod,
  periodsOf,
  seriesLabels,
  seriesWithCode,
  type Series,
  type StatisticsTable,
  type StatisticsValue,
  type TableChoices,
} from './statistics';

interface OpenedLevel {
  table: StatisticsTable;
  level: AreaLevel;
  choices: TableChoices;
  series: Series;
}

interface StatisticsChoicesProps {
  officeName: string;
  openTable: () => Promise<StatisticsTable>;
}

export function StatisticsChoices({ officeName, openTable }: StatisticsChoicesProps) {
  const [opened, setOpened] = useState<OpenedLevel | null>(null);
  const [values, setValues] = useState<StatisticsValue[]>([]);
  const [period, setPeriod] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [status, setStatus] = useState<ImportStatus | null>(null);

  const reading = async (work: () => Promise<void>) => {
    setIsReading(true);
    setStatus(null);
    try {
      await work();
    } catch (failure) {
      // the oecd refuses too many requests without the header that lets a browser read why, and fetch throws a TypeError
      const text = failure instanceof TypeError ? `No answer from ${officeName}. It may have had too many requests: try again later.` : failure instanceof Error ? failure.message : String(failure);
      setStatus({ text, failed: true });
    } finally {
      setIsReading(false);
    }
  };

  const showSeries = async (next: OpenedLevel) => {
    setOpened(next);
    setValues([]);
    const found = await next.table.values(next.level, codesByDimension(next.choices, next.series));
    if (found.length === 0) throw new Error('These areas have no values for this choice.');
    const periods = periodsOf(found);
    setValues(found);
    setPeriod((current) => (periods.some(({ name }) => name === current) ? current : newestFullPeriod(periods)));
  };

  const showLevel = async (table: StatisticsTable, level: AreaLevel) => {
    const choices = await table.choices(level);
    if (choices.series.length === 0) throw new Error('The table has no recent values for these areas.');
    await showSeries({ table, level, choices, series: firstSeries(choices) });
  };

  const hasStarted = useRef(false);
  useEffect(() => {
    // react runs an effect twice in development
    if (hasStarted.current) return;
    hasStarted.current = true;
    void reading(async () => {
      const table = await openTable();
      if (table.levels.length === 0) throw new Error('The table has no countries or regions that the map can draw.');
      await showLevel(table, table.levels[0]);
    });
  });

  const add = async ({ table, level, choices, series }: OpenedLevel, chosenPeriod: string) => {
    const name = [table.title, seriesLabels(choices, series).join(', ')].filter(Boolean).join(': ');
    setStatus(await addStatistics({ name, credit: table.credit, level, period: chosenPeriod, values }));
  };

  return (
    <Stack gap="xs" pl="xs" data-testid="statistics-choices">
      {opened && opened.table.levels.length > 1 && (
        <Select
          size="xs"
          label="Areas"
          allowDeselect={false}
          disabled={isReading}
          data={opened.table.levels.map(({ id, label }) => ({ value: id, label }))}
          value={opened.level.id}
          onChange={(chosen) => {
            const level = opened.table.levels.find(({ id }) => id === chosen);
            if (level) void reading(() => showLevel(opened.table, level));
          }}
        />
      )}
      {opened?.choices.dimensions.map(({ id, label, categories }, at) =>
        categories.length < 2 ? null : (
          <Select
            key={id}
            size="xs"
            label={label}
            searchable
            allowDeselect={false}
            disabled={isReading}
            data={categories.map((category) => ({ value: category.code, label: category.label }))}
            value={opened.series[at]}
            onChange={(code) => {
              if (code) void reading(() => showSeries({ ...opened, series: seriesWithCode(opened.choices, opened.series, at, code) }));
            }}
          />
        ),
      )}
      {opened && values.length > 0 && period && (
        <>
          <Select
            size="xs"
            label="Year"
            searchable
            allowDeselect={false}
            data={periodsOf(values).map(({ name, areaCount }) => ({ value: name, label: `${name} (${areaCount} areas)` }))}
            value={period}
            onChange={setPeriod}
          />
          {opened.level.notice && (
            <Text size="xs" c="yellow">
              {opened.level.notice}
            </Text>
          )}
          <Button size="xs" color="violet" disabled={isReading} onClick={() => void reading(() => add(opened, period))}>
            Add to map
          </Button>
        </>
      )}
      {isReading && <Loader size="xs" aria-label={`Reading from ${officeName}`} />}
      {status && (
        <Text size="xs" c={status.failed ? 'red' : 'green'} data-testid="statistics-status">
          {status.text}
        </Text>
      )}
    </Stack>
  );
}
