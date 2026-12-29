import { ScrollArea, Table, Text } from '@mantine/core';
import { totalOf, type GroupingQuantities, type Quantities } from './quantities';

function volumeText(cubicMetres: number): string {
  return cubicMetres.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function QuantityRow({
  name,
  quantities,
  showCarbon,
  bold = false,
}: {
  name: string;
  quantities: Quantities;
  showCarbon: boolean;
  bold?: boolean;
}) {
  return (
    <Table.Tr fw={bold ? 600 : undefined}>
      <Table.Td>{name}</Table.Td>
      <Table.Td ta="right">{quantities.elements.toLocaleString('en')}</Table.Td>
      <Table.Td ta="right">{volumeText(quantities.cubicMetres)}</Table.Td>
      {showCarbon && (
        <Table.Td ta="right">
          {quantities.cubicMetresWithFactor === 0
            ? '–'
            : quantities.kgCo2e.toLocaleString('en', { maximumFractionDigits: 0 })}
        </Table.Td>
      )}
    </Table.Tr>
  );
}

export function QuantityTable({ quantities }: { quantities: GroupingQuantities }) {
  const total = totalOf(quantities);
  const showCarbon = quantities.hasCarbonFactors;
  const coveredShare = total.cubicMetresWithFactor / total.cubicMetres;
  const filledGroups = quantities.groups.filter(({ elements }) => elements > 0);
  const emptyCount = quantities.groups.length - filledGroups.length;
  return (
    <>
      <ScrollArea.Autosize mah={320}>
        <Table fz="xs" verticalSpacing={2} data-testid="quantity-table">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Group</Table.Th>
              <Table.Th ta="right">Elements</Table.Th>
              <Table.Th ta="right">Volume, m³</Table.Th>
              {showCarbon && <Table.Th ta="right">Carbon, kg CO₂e</Table.Th>}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {filledGroups.map((group) => (
              <QuantityRow key={group.name} name={group.name} quantities={group} showCarbon={showCarbon} />
            ))}
            {quantities.notGrouped.elements > 0 && (
              <QuantityRow name="Not grouped" quantities={quantities.notGrouped} showCarbon={showCarbon} />
            )}
            <QuantityRow name="Total" quantities={total} showCarbon={showCarbon} bold />
          </Table.Tbody>
        </Table>
      </ScrollArea.Autosize>
      {showCarbon && total.cubicMetres > 0 && (
        <Text size="xs" c="dimmed" data-testid="quantities-carbon-share">
          The carbon covers {volumeText(total.cubicMetresWithFactor)} of {volumeText(total.cubicMetres)} m³,{' '}
          {coveredShare.toLocaleString('en', { style: 'percent', maximumFractionDigits: 1 })}. Volume with no material, no factor, or several materials without their shares is
          left out.
        </Text>
      )}
      {emptyCount > 0 && (
        <Text size="xs" c="dimmed" data-testid="quantities-empty-groups">
          {emptyCount === 1 ? '1 group has' : `${emptyCount} groups have`} no element with a shape.
        </Text>
      )}
      {total.elementsWithoutVolume > 0 && (
        <Text size="xs" c="yellow" data-testid="quantities-without-volume">
          {total.elementsWithoutVolume.toLocaleString('en')} of {total.elements.toLocaleString('en')} elements have no
          volume, because their shape is open or incomplete. The total leaves them out.
        </Text>
      )}
    </>
  );
}
