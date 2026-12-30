import { Group, NumberInput, Select, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { listImageChoices } from '../satelliteImages/imagePeriods';
import type { NumberText } from './settings';
import { indexFormula, usualBand, type SpectralIndex } from './spectralIndices';

export function IndexFormula({ onFormula }: { onFormula: (formula: string) => void }) {
  const [indices, setIndices] = useState<SpectralIndex[]>([]);
  const [index, setIndex] = useState<SpectralIndex>();
  const [bandNumbers, setBandNumbers] = useState<NumberText[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    listImageChoices()
      .then(({ measures }) => setIndices(measures.filter(({ bands }) => bands.length > 1)))
      .catch((failure: Error) => setProblem(failure.message));
  }, []);

  const fillIn = (chosen: SpectralIndex, numbers: NumberText[]) => {
    setIndex(chosen);
    setBandNumbers(numbers);
    if (!numbers.includes('')) onFormula(indexFormula(chosen, numbers.map(Number)));
  };
  return (
    <>
      <Select
        size="xs"
        label="Formula of an index"
        placeholder="Optional"
        allowDeselect={false}
        data={indices.map(({ kind, title }) => ({ value: kind, label: title }))}
        value={index?.kind ?? null}
        onChange={(kind) => {
          const chosen = indices.find((candidate) => candidate.kind === kind);
          if (chosen) fillIn(chosen, chosen.bands.map(usualBand));
        }}
      />
      {index && (
        <>
          <Group gap="xs" grow>
            {index.bands.map((band, place) => (
              <NumberInput
                key={band}
                size="xs"
                label={`Number of ${band}`}
                min={0}
                allowDecimal={false}
                value={bandNumbers[place]}
                onChange={(number) => fillIn(index, bandNumbers.map((other, at) => (at === place ? number : other)))}
              />
            ))}
          </Group>
          <Text size="xs" c="dimmed">
            The first band is 0. {index.kind === 'evi' && 'EVI needs reflectance from 0 to 1, not the stored numbers.'}
          </Text>
        </>
      )}
      {problem && (
        <Text size="xs" c="red" role="alert">
          {problem}
        </Text>
      )}
    </>
  );
}
