import { Text } from '@mantine/core';
import { numberText } from '../../lib/numberText';
import { formatArea } from '../scenario/compare';
import type { AccuracyReport, ClassArea, ClassesSummary, ObjectsSummary, TrainingReport } from './rasterOps';
import { Notes, SummaryTable } from './SummaryTable';

function shareText(share: number | null): string {
  return share === null ? '–' : `${(share * 100).toFixed(1)} %`;
}

export function classLabel({ value, name }: ClassArea): string {
  return name ?? numberText(value);
}

function TrainingView({ training, samples }: { training: TrainingReport; samples: string }) {
  const { classes, right_share: rightShare, notes } = training;
  const rows = classes.map((of) => [
    of.name,
    String(of.examples),
    of.samples.toLocaleString('en'),
    shareText(of.right_share),
  ]);
  return (
    <>
      <Text size="xs">
        {rightShare === null
          ? 'The examples are too few to say how good this is.'
          : `Right on ${shareText(rightShare)} of the ${samples.toLowerCase()} of examples it had not seen.`}
      </Text>
      <Notes notes={notes} />
      <SummaryTable
        startsWithText
        columns={['Class', 'Examples', samples, 'Right']}
        rows={rows}
        testId="raster-tools-training"
      />
    </>
  );
}

export function ClassAreasView({ summary }: { summary: ClassesSummary }) {
  const { areas, other_square_metres: other, training } = summary;
  const rows = areas.map((area) => [classLabel(area), formatArea(area.square_metres)]);
  if (other > 0) rows.push(['Other', formatArea(other)]);
  const hasNames = areas.some(({ name }) => name);
  return (
    <>
      <SummaryTable
        startsWithText={hasNames}
        columns={[hasNames ? 'Class' : 'Value', 'Area']}
        rows={rows}
        colors={areas.map(({ color }) => color)}
      />
      {training && <TrainingView training={training} samples="Cells" />}
    </>
  );
}

export function ObjectsView({ summary }: { summary: ObjectsSummary }) {
  const { count, areas, training } = summary;
  return (
    <>
      <Text size="xs" data-testid="raster-tools-summary">
        {count.toLocaleString('en')} {count === 1 ? 'object' : 'objects'}
      </Text>
      {areas.length > 0 && (
        <SummaryTable
          startsWithText
          testId="raster-tools-object-classes"
          columns={['Class', 'Area']}
          rows={areas.map((area) => [classLabel(area), formatArea(area.square_metres)])}
        />
      )}
      {training && <TrainingView training={training} samples="Objects" />}
    </>
  );
}

function kappaText(kappa: number | null): string {
  return kappa === null ? '– (it takes two classes)' : kappa.toFixed(3);
}

export function accuracyRows({ right_share, kappa, classes, table, notes }: AccuracyReport): (string | number)[][] {
  const names = classes.map(({ name }) => name);
  return [
    ['Cells of the check places by class, rows, and their class on the map, columns', ...names, 'Recall'],
    ...classes.map(({ name, recall }, row) => [name, ...table[row], recall ?? '']),
    ['Precision', ...classes.map(({ precision }) => precision ?? ''), ''],
    ['Right', right_share],
    ['Kappa', kappa ?? ''],
    ...notes.map((note) => [note]),
  ];
}

export function AccuracyView({ report }: { report: AccuracyReport }) {
  const { right_share: rightShare, kappa, classes, table, notes, cells, places } = report;
  const names = classes.map(({ name }) => name);
  return (
    <>
      <Text size="xs" fw={600} data-testid="accuracy-overall">
        Right on {shareText(rightShare)} of {cells.toLocaleString('en')} cells in {places}{' '}
        {places === 1 ? 'place' : 'places'}, kappa {kappaText(kappa)}
      </Text>
      <Notes notes={notes} />
      <SummaryTable
        startsWithText
        columns={['Class', 'Precision', 'Recall']}
        rows={classes.map(({ name, precision, recall }) => [name, shareText(precision), shareText(recall)])}
      />
      <Text size="xs" c="dimmed">
        Precision: how much of what the map shows as a class is that class. Recall: how much of a class the map finds.
      </Text>
      <Text size="xs">Cells by class. Rows are the check places, columns the map.</Text>
      <SummaryTable
        startsWithText
        testId="raster-tools-error-table"
        columns={['', ...names]}
        rows={table.map((row, index) => [names[index], ...row.map((count) => count.toLocaleString('en'))])}
      />
    </>
  );
}
