import { Stack, Text } from '@mantine/core';
import { distanceLabel } from '../../components/tools/distanceLabel';
import { numberText } from '../../lib/numberText';
import { ImageSummaryView } from '../satelliteImages/ImageSummaryView';
import { formatArea } from '../scenario/compare';
import { SurfaceQualityView } from '../surfaces/SurfaceQualityView';
import { AccuracyView, ClassAreasView, ObjectsView } from './ClassSummaries';
import type { RasterOpReport, RasterOpSummary } from './rasterOps';
import { Notes, SummaryTable } from './SummaryTable';

const MINUTES_PER_HOUR = 60;
const LEAST_WHOLE_SHARE = 0.995;

function volumeText(cubicMetres: number): string {
  // Math.round returns -0 for -0.2, and toLocaleString writes that as -0
  return `${(Math.round(cubicMetres) + 0).toLocaleString('en')} m³`;
}

function walkingTimeText(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
  return `${Math.floor(minutes / MINUTES_PER_HOUR)} h ${minutes % MINUTES_PER_HOUR} min`;
}

function ReportSummary({ values, notes }: RasterOpReport) {
  const rows = values.map(({ name, value, unit }) => [
    name,
    unit === 'm²' ? formatArea(value) : `${numberText(value)} ${unit}`,
  ]);
  return (
    <>
      <Notes notes={notes} />
      <SummaryTable columns={['Measure', 'Value']} rows={rows} startsWithText />
    </>
  );
}

export function ResultSummary({ summary }: { summary: RasterOpSummary }) {
  if (summary.kind === 'classes') return <ClassAreasView summary={summary} />;
  if (summary.kind === 'accuracy') return <AccuracyView report={summary} />;
  if (summary.kind === 'objects') return <ObjectsView summary={summary} />;
  if (summary.kind === 'values') {
    const rows = summary.bands.map((band, index) => [
      summary.band_names?.[index] ?? String(index + 1),
      ...(band ? [band.lowest, band.mean, band.highest].map(numberText) : ['no values', '', '']),
    ]);
    const { images, change = null, credit = '', trend, unusual, filled, season } = summary;
    return (
      <>
        <SummaryTable columns={['Band', 'Lowest', 'Mean', 'Highest']} rows={rows} />
        {summary.ground && (
          <Text size="xs" c="dimmed">
            {summary.ground.points.toLocaleString('en')} ground points,{' '}
            {summary.ground.found_by_the_filter ? 'found by the ground filter' : 'classed as ground in the scan'}.
          </Text>
        )}
        {summary.surface && <SurfaceQualityView quality={summary.surface} />}
        {images && <ImageSummaryView {...{ images, change, credit, trend, unusual, filled, season }} />}
      </>
    );
  }
  if (summary.kind === 'buildings') {
    const { count, square_metres: squareMetres, notes } = summary;
    return (
      <>
        <Text size="xs" data-testid="raster-tools-summary">
          {count.toLocaleString('en')} {count === 1 ? 'building' : 'buildings'}
          {count > 0 && `, ${formatArea(squareMetres)}`}
        </Text>
        <Notes notes={notes} />
      </>
    );
  }
  if (summary.kind === 'report') return <ReportSummary {...summary} />;
  if (summary.kind === 'class_statistics') {
    const rows = summary.classes.map((statistics) => [
      numberText(statistics.value),
      formatArea(statistics.square_metres),
      ...[statistics.lowest, statistics.mean, statistics.highest, statistics.standard_deviation, statistics.sum].map(
        numberText,
      ),
    ]);
    return <SummaryTable columns={['Class', 'Area', 'Lowest', 'Mean', 'Highest', 'Std dev', 'Sum']} rows={rows} />;
  }
  if (summary.kind === 'height_change') {
    const rows = [
      ['Cut', volumeText(summary.cut_cubic_metres), formatArea(summary.lowered_square_metres)],
      ['Fill', volumeText(summary.fill_cubic_metres), formatArea(summary.raised_square_metres)],
      ['Net, fill minus cut', volumeText(summary.net_cubic_metres), ''],
      ['No change', '', formatArea(summary.unchanged_square_metres)],
    ];
    return (
      <Stack gap={4}>
        <SummaryTable startsWithText columns={['Ground', 'Volume', 'Area']} rows={rows} />
        <Text size="xs" c="dimmed">
          Changes from {summary.lowest.toFixed(2)} m to {summary.highest.toFixed(2)} m. Cut is red on the map, fill is
          blue.
        </Text>
      </Stack>
    );
  }
  if (summary.kind === 'cleaned_scan') {
    const rows = [
      ['Points before', summary.points_read],
      ['Points after', summary.points_written],
      ['Stray points removed', summary.stray_points],
      ['Ground points', summary.ground_points],
      ['Coloured points', summary.colored_points],
    ].flatMap(([label, count]) => (count === null ? [] : [[String(label), count.toLocaleString('en')]]));
    return (
      <>
        <SummaryTable startsWithText columns={['', 'Points']} rows={rows} />
        <Notes notes={summary.notes} />
      </>
    );
  }
  if (summary.kind === 'scene') {
    const { cell_size: cellSize, columns, rows, share_of_scene: share, polarisations } = summary;
    return (
      <Text size="xs" data-testid="raster-tools-summary">
        {columns.toLocaleString('en')} x {rows.toLocaleString('en')} cells of {numberText(cellSize)} m.
        {share < LEAST_WHOLE_SHARE &&
          ` The terrain covers ${Math.round(share * 100)} % of the scene, and the rest is left out.`}
        {polarisations &&
          ` Radar echo in dB: ${polarisations.map((name, index) => `band ${index + 1} is ${name}`).join(', ')}.`}
      </Text>
    );
  }
  const { count, length_metres: length, cost, walking_seconds: walkingSeconds } = summary;
  const parts = [
    `${count.toLocaleString('en')} ${count === 1 ? 'feature' : 'features'}`,
    length !== null && `length ${distanceLabel(length)}`,
    cost !== null && `cost ${numberText(cost)}`,
    walkingSeconds !== null && `walking time ${walkingTimeText(walkingSeconds)}`,
  ];
  return (
    <Text size="xs" data-testid="raster-tools-summary">
      {parts.filter((part) => part !== false).join(', ')}
    </Text>
  );
}
