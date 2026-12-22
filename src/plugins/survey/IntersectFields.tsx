import { useState } from 'react';
import { Button, Group, Select, Text, TextInput } from '@mantine/core';
import { intersectLoci, type Locus } from '../../overlay/projicio';
import { type Deed, isNumber, missingFromSettings, surveySettings } from './deed';
import { useAction } from './useAction';

interface LocusFields {
  type: Locus['type'];
  easting: string;
  northing: string;
  measured: string;
}

const BLANK_LOCUS: LocusFields = { type: 'line', easting: '', northing: '', measured: '' };

function isFilled({ easting, northing, measured }: LocusFields): boolean {
  return isNumber(easting) && isNumber(northing) && measured.trim() !== '';
}

function locusOf({ type, easting, northing, measured }: LocusFields): Locus {
  const point: [number, number] = [Number(easting), Number(northing)];
  return type === 'line'
    ? { type, through: point, direction: measured }
    : { type, center: point, radius: measured };
}

interface IntersectFieldsProps {
  deed: Deed;
  onStartHere: (point: [number, number]) => void;
  onAddToMap: (point: [number, number]) => Promise<void>;
}

export function IntersectFields({ deed, onStartHere, onAddToMap }: IntersectFieldsProps) {
  const [loci, setLoci] = useState([BLANK_LOCUS, BLANK_LOCUS]);
  const [found, setFound] = useState<{ deed: Deed; points: [number, number][] } | null>(null);
  const { failure, run } = useAction();
  const points = found?.deed === deed ? found.points : null;

  const change = (index: number, changes: Partial<LocusFields>) => {
    setFound(null);
    setLoci(loci.map((locus, at) => (at === index ? { ...locus, ...changes } : locus)));
  };

  async function intersect() {
    const [first, second] = loci.map(locusOf);
    setFound({ deed, points: await intersectLoci(surveySettings(deed), first, second) });
  }

  return (
    <>
      {loci.map((locus, index) => {
        const number = index + 1;
        const measuredLabel = locus.type === 'line' ? 'direction' : 'distance';
        return (
          <Group key={number} grow gap="xs" wrap="nowrap">
            <Select
              size="xs"
              aria-label={`Intersect ${number} by`}
              data={[
                { value: 'line', label: 'Direction' },
                { value: 'circle', label: 'Distance' },
              ]}
              value={locus.type}
              allowDeselect={false}
              onChange={(value) => change(index, { type: value as Locus['type'] })}
            />
            <TextInput
              size="xs"
              aria-label={`Intersect ${number} easting`}
              placeholder="From easting"
              value={locus.easting}
              onChange={(event) => change(index, { easting: event.currentTarget.value })}
            />
            <TextInput
              size="xs"
              aria-label={`Intersect ${number} northing`}
              placeholder="From northing"
              value={locus.northing}
              onChange={(event) => change(index, { northing: event.currentTarget.value })}
            />
            <TextInput
              size="xs"
              aria-label={`Intersect ${number} ${measuredLabel}`}
              placeholder={locus.type === 'line' ? 'N 45°30\'40" E' : '100.00'}
              value={locus.measured}
              onChange={(event) => change(index, { measured: event.currentTarget.value })}
            />
          </Group>
        );
      })}
      <Button
        size="xs"
        variant="light"
        disabled={missingFromSettings(deed) !== null || !loci.every(isFilled)}
        onClick={() => void run(intersect)}
      >
        Find crossings
      </Button>
      {failure}
      {points?.length === 0 && <Text size="xs">They do not meet.</Text>}
      {points?.map(([easting, northing]) => (
        <Group key={`${easting} ${northing}`} gap="xs" data-testid="survey-intersection">
          <Text size="xs">
            {easting.toFixed(3)}, {northing.toFixed(3)}
          </Text>
          <Button size="compact-xs" variant="light" onClick={() => onStartHere([easting, northing])}>
            Start here
          </Button>
          <Button
            size="compact-xs"
            variant="light"
            onClick={() => void run(() => onAddToMap([easting, northing]))}
          >
            Add point to map
          </Button>
        </Group>
      ))}
    </>
  );
}
