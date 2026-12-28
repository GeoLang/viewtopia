import { ScrollArea, Table, Text } from '@mantine/core';
import { distanceLabel } from '../../components/tools/distanceLabel';
import { numberText } from '../../lib/numberText';
import { ImageSummaryView } from '../satelliteImages/ImageSummaryView';
import { formatArea } from '../scenario/compare';
import { SurfaceQualityView } from '../surfaces/SurfaceQualityView';
import type { RasterOpSummary } from './rasterOps';

const MINUTES_PER_HOUR = 60;

function walkingTimeText(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
  return `${Math.floor(minutes / MINUTES_PER_HOUR)} h ${minutes % MINUTES_PER_HOUR} min`;
}

function SummaryTable({ columns, rows }: { columns: string[]; rows: string[][] }) {
  return (
    <ScrollArea.Autosize mah={220}>
      <Table fz="xs" verticalSpacing={2} data-testid="raster-tools-summary">
        <Table.Thead>
          <Table.Tr>
            {columns.map((column) => (
              <Table.Th key={column} ta="right">
                {column}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((cells) => (
            <Table.Tr key={cells[0]}>
              {cells.map((cell, index) => (
                <Table.Td key={columns[index]} ta="right">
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
