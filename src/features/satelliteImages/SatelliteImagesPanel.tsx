import { Box, Button, Group, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconPlayerPlay, IconSatellite } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { PanelEmptyState, PanelSkeleton } from '../../components/PanelStates';
import { getViewBounds } from '../../lib/viewBounds';
import { readAccount } from '../auth/accountApi';
import { useAccountDialogStore } from '../auth/accountDialog';
import { useAuthStore } from '../auth/store';
import { RunStatus } from '../rasterTools/RunStatus';
import { followRun, useRasterOpRunStore } from '../rasterTools/runStore';
import type { NumberText } from '../rasterTools/settings';
import {
  listImageChoices,
  startImagePeriod,
  type ImageChoices,
  type ImagePeriodRequest,
  type Period,
} from './imagePeriods';
import { canShow, isYearly, RESULT_CHOICES, takesStatistic, type ResultChoice } from './imageResults';
import { daysIn, lastWholeMonth, lastWholeYear, middleDay, oneYearEarlier, yearOf } from './periods';

const MOST_CLOUD_PERCENT = 60;
// a percentile needs a number that no other statistic has, and only the HTTP API takes it
const STATISTICS_NOT_LISTED = ['percentile'];
const YEARS_BEFORE = 9;
const FEWEST_YEARS_BEFORE = { trend: 4, unusual: 5 };
const FEWEST_DAYS_OF_A_SEASON = 90;
const MOST_DAYS_OF_A_SEASON = 400;
const MOST_DAYS_OF_A_YEAR = 366;

function PeriodFields({ label, period, onChange }: { label: string; period: Period; onChange: (period: Period) => void }) {
  const [first, last] = period;
  return (
    <Group gap="xs" grow>
      <TextInput
        size="xs"
        type="date"
        label={`${label} from`}
        value={first}
        onChange={(event) => onChange([event.currentTarget.value, last])}
      />
      <TextInput
        size="xs"
        type="date"
        label="to"
        aria-label={`${label} to`}
        value={last}
        onChange={(event) => onChange([first, event.currentTarget.value])}
      />
    </Group>
  );
}

function periodProblem(period: Period, earlier: Period | null): string | null {
  const periods = earlier ? [period, earlier] : [period];
  if (periods.some((days) => days.includes(''))) return 'Set the first and the last day.';
  if (periods.some(([first, last]) => first > last)) return 'A period has to end after it starts.';
  if (earlier && earlier[0] >= period[0]) return 'The earlier period has to start before the other one.';
  return null;
}

function resultProblem(
  result: ResultChoice['value'],
  period: Period,
  firstYear: NumberText,
  day: string,
): string | null {
  const days = daysIn(period);
  if (result === 'trend' || result === 'unusual') {
    if (days > MOST_DAYS_OF_A_YEAR) return 'The days of each year have to be at most a year.';
    const latest = yearOf(period) - FEWEST_YEARS_BEFORE[result];
    if (firstYear === '' || Number(firstYear) > latest) return `The first year has to be ${latest} or earlier.`;
  }
  if (result === 'filled' && !(period[0] <= day && day <= period[1])) {
    return 'The day has to be between the first and the last day of the images.';
  }
  if (result === 'season' && (days < FEWEST_DAYS_OF_A_SEASON || days > MOST_DAYS_OF_A_SEASON)) {
    return `A growing season is looked for in ${FEWEST_DAYS_OF_A_SEASON} to ${MOST_DAYS_OF_A_SEASON} days.`;
  }
  return null;
}

function currentView(): ImagePeriodRequest['region'] {
  const { west, south, east, north } = getViewBounds();
  return [west, south, east, north];
}

interface Loaded {
  choices: ImageChoices;
  isViewer: boolean;
}

function SatelliteImagesForm({ choices, isViewer }: Loaded) {
  const { collections, statistics } = choices;
  const [collection, setCollection] = useState(collections[0]);
  const [measureKind, setMeasureKind] = useState(collection.measures[0]);
  const [statistic, setStatistic] = useState(statistics[0].kind);
  const [period, setPeriod] = useState<Period>(() => lastWholeMonth(new Date()));
  const [earlier, setEarlier] = useState<Period>(() => oneYearEarlier(period));
  const [result, setResult] = useState(RESULT_CHOICES[0]);
  const [firstYear, setFirstYear] = useState<NumberText>(() => yearOf(period) - YEARS_BEFORE);
  const [day, setDay] = useState(() => middleDay(period));
  const isCompared = result.value === 'change';
  const measures = choices.measures.filter(
    (one) => collection.measures.includes(one.kind) && canShow(one, result.value),
  );
  const measure = measures.find(({ kind }) => kind === measureKind);
  const [leastChange, setLeastChange] = useState<NumberText>(measure?.least_change ?? '');
  const [mostCloud, setMostCloud] = useState<NumberText>(MOST_CLOUD_PERCENT);
  const [cellSize, setCellSize] = useState<NumberText>('');
  const run = useRasterOpRunStore((state) => state.run);
  const isRunning = run?.phase === 'starting' || run?.phase === 'running';

  const chooseMeasure = (kind: string) => {
    setMeasureKind(kind);
    setLeastChange(choices.measures.find((candidate) => candidate.kind === kind)?.least_change ?? '');
  };
  const chooseCollection = (id: string) => {
    const chosen = collections.find((candidate) => candidate.id === id);
    if (!chosen) return;
    setCollection(chosen);
    setCellSize('');
    if (!chosen.measures.includes(measureKind)) chooseMeasure(chosen.measures[0]);
  };
  const chooseResult = (value: string) => {
    const chosen = RESULT_CHOICES.find((candidate) => candidate.value === value);
    if (!chosen) return;
    setResult(chosen);
    if (chosen.value === 'season') {
      if (daysIn(period) < FEWEST_DAYS_OF_A_SEASON) setPeriod(lastWholeYear(new Date()));
      const shown = choices.measures.filter(({ kind }) => collection.measures.includes(kind));
      const first = shown.find((one) => canShow(one, 'season'));
      if (first && !shown.some((one) => one.kind === measureKind && canShow(one, 'season'))) chooseMeasure(first.kind);
    }
    if (chosen.value === 'filled' && !(period[0] <= day && day <= period[1])) setDay(middleDay(period));
  };

  const missing = () => {
    if (isViewer) return null;
    if (!measure) return 'A growing season needs images of plants, such as Sentinel-2.';
    if (cellSize !== '' && Number(cellSize) < collection.cell_size) {
      return `The cells of these images are ${collection.cell_size} m, so the cell size cannot be smaller.`;
    }
    if (leastChange !== '' && !(Number(leastChange) > 0)) return 'The least change has to be above 0.';
    return periodProblem(period, isCompared ? earlier : null) ?? resultProblem(result.value, period, firstYear, day);
  };
  const missingText = missing();

  const start = () => {
    if (!measure) return;
    const request: ImagePeriodRequest = {
      collection: collection.id,
      measure: measure.kind,
      result: result.value === 'change' ? 'period' : result.value,
      period,
      region: currentView(),
      most_cloud_percent: mostCloud === '' ? MOST_CLOUD_PERCENT : Number(mostCloud),
      ...(takesStatistic(result.value) ? { statistic } : {}),
      ...(isYearly(result.value) ? { first_year: Number(firstYear) } : {}),
      ...(result.value === 'filled' ? { day } : {}),
      ...(isCompared ? { compare_with: earlier } : {}),
      ...(isCompared && leastChange !== '' ? { least_change: Number(leastChange) } : {}),
      ...(cellSize === '' ? {} : { cell_size: Number(cellSize) }),
    };
    void followRun(() => startImagePeriod(request));
  };

  const plainBands = measures.filter(({ formula, kind }) => formula === kind);
  const option = ({ kind, title }: { kind: string; title: string }) => ({ value: kind, label: title });
  return (
    <Stack gap="xs">
      {isViewer && (
        <Text size="xs" c="yellow">
          Your account can only view. To compute from satellite images it needs the editor role, which an admin of this
          server can give it.
        </Text>
      )}
      <Select
        size="xs"
        label="Images"
        allowDeselect={false}
        data={collections.map(({ id, title }) => ({ value: id, label: title }))}
        value={collection.id}
        onChange={(id) => id && chooseCollection(id)}
      />
      <Select
        size="xs"
        label="Show"
        allowDeselect={false}
        maxDropdownHeight={320}
        data={[
          { group: 'From several bands', items: measures.filter((one) => !plainBands.includes(one)).map(option) },
          { group: 'One band', items: plainBands.map(option) },
        ]}
        value={measure?.kind ?? null}
        onChange={(kind) => kind && chooseMeasure(kind)}
      />
      <Text size="xs" c="dimmed">
        {measure?.description}
      </Text>
      <Select
        size="xs"
        label="Result"
        allowDeselect={false}
        data={RESULT_CHOICES}
        value={result.value}
        onChange={(value) => value && chooseResult(value)}
      />
      <Text size="xs" c="dimmed">
        {result.description}
      </Text>
      {result.value === 'trend' && collection.note_for_trends && (
        <Text size="xs" c="dimmed">
          {collection.note_for_trends}
        </Text>
      )}
      {takesStatistic(result.value) && (
        <Select
          size="xs"
          label={isYearly(result.value) ? 'Statistic of the clear images of a year' : 'Statistic of the clear images'}
          allowDeselect={false}
          data={statistics.filter(({ kind }) => !STATISTICS_NOT_LISTED.includes(kind)).map(option)}
          value={statistic}
          onChange={(kind) => kind && setStatistic(kind)}
        />
      )}
      {result.value === 'filled' && (
        <TextInput size="xs" type="date" label="Day" value={day} onChange={(event) => setDay(event.currentTarget.value)} />
      )}
      <PeriodFields label="Images" period={period} onChange={setPeriod} />
      {isYearly(result.value) && (
        <NumberInput
          size="xs"
          label="Same days of each year since"
          clampBehavior="none"
          allowDecimal={false}
          thousandSeparator=""
          value={firstYear}
          onChange={setFirstYear}
        />
      )}
      {isCompared && (
        <>
          <PeriodFields label="Earlier" period={earlier} onChange={setEarlier} />
          <NumberInput
            size="xs"
            label="Measure the area that changed by"
            description="Leave empty for no areas."
            clampBehavior="none"
            min={0}
            step={0.05}
            value={leastChange}
            onChange={setLeastChange}
          />
        </>
      )}
      <Group gap="xs" grow>
        {collection.has_clouds && (
          <NumberInput
            size="xs"
            label="Most cloud, %"
            min={0}
            max={100}
            placeholder={String(MOST_CLOUD_PERCENT)}
            value={mostCloud}
            onChange={setMostCloud}
          />
        )}
        <NumberInput
          size="xs"
          label="Cell size, m"
          placeholder={String(collection.cell_size)}
          clampBehavior="none"
          min={0}
          value={cellSize}
          onChange={setCellSize}
        />
      </Group>
      {missingText && (
        <Text size="xs" c="dimmed" data-testid="satellite-images-missing">
          {missingText}
        </Text>
      )}
      <Button
        size="xs"
        color="violet"
        leftSection={<IconPlayerPlay size={14} />}
        disabled={isViewer || missingText !== null || isRunning}
        onClick={start}
      >
        Run for the current view
      </Button>
      <RunStatus onCellSize={setCellSize} />
    </Stack>
  );
}

export function SatelliteImagesPanel({ onClose }: { onClose: () => void }) {
  const isSignedIn = useAuthStore((state) => state.token !== null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => {
    setProblem(null);
    Promise.all([listImageChoices(), readAccount()])
      .then(([choices, account]) => setLoaded({ choices, isViewer: account.role === 'viewer' }))
      .catch((failure: Error) => setProblem(failure.message));
  }, []);
  useEffect(() => {
    if (isSignedIn) load();
  }, [isSignedIn, load]);

  const signIn = () => useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login' });
  const content = () => {
    if (!isSignedIn) {
      return (
        <PanelEmptyState
          message="Satellite images need an account. The results are stored in it."
          actionLabel="Sign in"
          onAction={signIn}
        />
      );
    }
    if (problem) return <PanelEmptyState message={problem} actionLabel="Try again" onAction={load} />;
    if (!loaded) return <PanelSkeleton />;
    if (loaded.choices.collections.length === 0) {
      return <PanelEmptyState message="This server has no satellite images set up. Its operator can add them." />;
    }
    return (
      <Box flex={1} style={{ overflowY: 'auto' }}>
        <SatelliteImagesForm {...loaded} />
      </Box>
    );
  };

  return (
    <PanelCard width={340} maxHeight="calc(100vh - 120px)" testId="satellite-images-panel">
      <PanelHeader icon={<IconSatellite size={16} />} title="Satellite images" onClose={onClose} />
      {content()}
    </PanelCard>
  );
}
