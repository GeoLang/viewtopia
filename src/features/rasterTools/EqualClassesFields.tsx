import { Button, Group, NumberInput } from '@mantine/core';
import { useState } from 'react';
import { equalClasses, type ReclassifyClass, type ValueRange } from './equalClasses';
import type { NumberText } from './settings';

const MOST_CLASSES = 256;

export function EqualClassesFields({
  range,
  onClasses,
}: {
  range: ValueRange | null;
  onClasses: (classes: ReclassifyClass[]) => void;
}) {
  const [lowest, setLowest] = useState<NumberText>(range?.lowest ?? '');
  const [highest, setHighest] = useState<NumberText>(range?.highest ?? '');
  const [count, setCount] = useState<NumberText>(5);
  const isFilledIn = lowest !== '' && highest !== '' && Number(highest) > Number(lowest);
  const isCount = Number.isInteger(Number(count)) && Number(count) >= 1 && Number(count) <= MOST_CLASSES;
  return (
    <Group gap="xs" align="flex-end" wrap="nowrap">
      <NumberInput size="xs" label="Lowest" value={lowest} onChange={setLowest} />
      <NumberInput size="xs" label="Highest" value={highest} onChange={setHighest} />
      <NumberInput size="xs" label="Number" min={1} max={MOST_CLASSES} value={count} onChange={setCount} />
      <Button
        size="xs"
        variant="default"
        style={{ flexShrink: 0 }}
        disabled={!isFilledIn || !isCount}
        onClick={() => onClasses(equalClasses({ lowest: Number(lowest), highest: Number(highest) }, Number(count)))}
      >
        Equal classes
      </Button>
    </Group>
  );
}
