import { ScrollArea, Table, Text } from '@mantine/core';
import { distanceLabel } from '../../components/tools/distanceLabel';
import { numberText } from '../../lib/numberText';
import { ImageSummaryView } from '../satelliteImages/ImageSummaryView';
import { formatArea } from '../scenario/compare';
import { SurfaceQualityView } from '../surfaces/SurfaceQualityView';
import type { RasterOpReport, RasterOpSummary } from './rasterOps';

const MINUTES_PER_HOUR = 60;

function walkingTimeText(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
  return `${Math.floor(minutes / MINUTES_PER_HOUR)} h ${minutes % MINUTES_PER_HOUR} min`;
}

interface SummaryTableProps {
  columns: string[];
  rows: string[][];
  startsWithText?: boolean;
}

function SummaryTable({ columns, rows, startsWithText = false }: SummaryTableProps) {
  const alignment = (index: number) => (index === 0 && startsWithText ? 'left' : 'right');
  return (
    <ScrollArea.Autosize mah={220}>
      <Table fz="xs" verticalSpacing={2} data-testid="raster-tools-summary">
        <Table.Thead>
          <Table.Tr>
            {columns.map((column, index) => (
              <Table.Th key={column} ta={alignment(index)}>
                {column}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((cells) => (
            <Table.Tr key={cells[0]}>
              {cells.map((cell, index) => (
                <Table.Td key={columns[index]} ta={alignment(index)}>
                  {cell}
                </Table.Td>
              ))}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </ScrollArea.Autosize>
  );
}

function ReportSummary({ values, notes }: RasterOpReport) {
  const rows = values.map(({ name, value, unit }) => [
    name,
    unit === 'm²' ? formatArea(value) : `${numberText(value)} ${unit}`,
  ]);
  return (
    <>
      {notes.map((note) => (
        <Text key={note} size="xs" c="dimmed">
          {note}
        </Text>
      ))}
      <SummaryTable columns={['Measure', 'Value']} rows={rows} startsWithText />
    </>
  );
}

export function ResultSummary({ summary }: { summary: RasterOpSummary }) {
  if (summary.kind === 'classes') {
    const rows = summary.areas.map(({ value, name, square_metres: area }) => [
      name ?? numberText(value),
      formatArea(area),
    ]);
    if (summary.other_square_metres > 0) rows.push(['Other', formatArea(summary.other_square_metres)]);
    return <SummaryTable columns={[summary.areas.some(({ name }) => name) ? 'Class' : 'Value', 'Area']} rows={rows} />;
  }
  if (summary.kind === 'values') {
    const rows = summary.bands.map((band, index) => [
      String(index + 1),
      ...(band ? [band.lowest, band.mean, band.highest].map(numberText) : ['no values', '', '']),
    ]);
    const { images, change = null, credit = '' } = summary;
    return (
      <>
        <SummaryTable columns={['Band', 'Lowest', 'Mean', 'Highest']} rows={rows} />
        {summary.surface && <SurfaceQualityView quality={summary.surface} />}
        {images && <ImageSummaryView images={images} change={change} credit={credit} />}
      </>
    );
  }
  if (summary.kind === 'report') return <ReportSummary {...summary} />;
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
