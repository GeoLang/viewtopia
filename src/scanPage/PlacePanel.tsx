import { useState } from 'react';
import { Button, Group, NumberInput, Radio, Stack, Text } from '@mantine/core';
import type { ProjectionChoice } from './worker';

export const MOST_CHOICES = 5;
const FAR_FROM_CLICK_KILOMETRES = 100;

const kilometres = (distance: number) => (distance < 10 ? distance.toFixed(1) : distance.toFixed(0));

export function PlacePanel({
  choices,
  chosen,
  onChoose,
  failure,
  busy,
  onPlace,
  onCancel,
}: {
  choices: ProjectionChoice[] | null;
  chosen: ProjectionChoice | null;
  onChoose: (choice: ProjectionChoice) => void;
  failure: string | null;
  busy: boolean;
  onPlace: (epsgCode: number) => void;
  onCancel: () => void;
}) {
  const [typedCode, setTypedCode] = useState<number | null>(null);
  const chosenCode = typedCode ?? chosen?.systems[0].code;
  return (
    <Stack gap="xs" data-testid="scan-place-panel">
      <Text size="sm" fw={600}>
        Place on map
      </Text>
      <Text size="xs" c="dimmed">
        Click the map roughly where the scan was made. A line goes from the click to where the chosen coordinate
        system puts the scan.
      </Text>
      {choices && !choices.some(({ kilometresAway }) => kilometresAway < FAR_FROM_CLICK_KILOMETRES) && (
        <Text size="xs" c="yellow">
          No coordinate system puts the scan near that place.
        </Text>
      )}
      {choices && (
        <Stack gap={6} role="radiogroup" aria-label="Coordinate systems">
          {choices.map((choice) => (
            <Radio
              key={choice.systems[0].code}
              size="xs"
              checked={typedCode === null && choice === chosen}
              onChange={() => {
                setTypedCode(null);
                onChoose(choice);
              }}
              label={choice.projection}
              description={`${kilometres(choice.kilometresAway)} km from the click`}
            />
          ))}
        </Stack>
      )}
      <NumberInput
        size="xs"
        label="Or type an EPSG code"
        hideControls
        allowDecimal={false}
        allowNegative={false}
        value={typedCode ?? ''}
        onChange={(code) => setTypedCode(typeof code === 'number' ? code : null)}
      />
      {failure && (
        <Text size="xs" c="red">
          {failure}
        </Text>
      )}
      <Group gap="xs">
        <Button
          size="xs"
          loading={busy}
          disabled={chosenCode === undefined}
          onClick={() => chosenCode !== undefined && onPlace(chosenCode)}
        >
          Place the scan here
        </Button>
        <Button size="xs" variant="subtle" color="gray" onClick={onCancel}>
          Cancel
        </Button>
      </Group>
    </Stack>
  );
}
