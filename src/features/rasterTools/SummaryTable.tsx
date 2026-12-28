import { ScrollArea, Table, Text } from '@mantine/core';

function Swatch({ color }: { color: string }) {
  return (
    <span
      data-testid="class-color"
      style={{ background: color, display: 'inline-block', width: 10, height: 10, borderRadius: 2, marginRight: 6 }}
    />
  );
}

interface SummaryTableProps {
  columns: string[];
  rows: string[][];
  startsWithText?: boolean;
  // of the first cell of each row
  colors?: (string | undefined)[];
  testId?: string;
}

export function SummaryTable({ columns, rows, startsWithText = false, colors = [], testId = 'raster-tools-summary' }: SummaryTableProps) {
  const alignment = (index: number) => (index === 0 && startsWithText ? 'left' : 'right');
  return (
    <ScrollArea.Autosize mah={220}>
      <Table fz="xs" verticalSpacing={2} data-testid={testId}>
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
          {rows.map((cells, row) => (
            <Table.Tr key={cells[0]}>
              {cells.map((cell, index) => (
                <Table.Td
                  key={columns[index]}
                  ta={alignment(index)}
                  style={alignment(index) === 'right' ? { whiteSpace: 'nowrap' } : undefined}
                >
                  {index === 0 && colors[row] && <Swatch color={colors[row]} />}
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

export function Notes({ notes }: { notes: string[] }) {
  return notes.map((note) => (
    <Text key={note} size="xs" c="dimmed">
      {note}
    </Text>
  ));
}
