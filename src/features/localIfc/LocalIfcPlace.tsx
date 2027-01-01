import { useState } from 'react';
import { Button, Group, NumberInput, SimpleGrid, Stack, Text } from '@mantine/core';
import { failureText, type OpenIfcModel } from '../../ifcPage/openIfcModels';
import type { ModelPlacement } from '../../store/tiles3dLayers';
import { moveLocalIfc, pickPlaceAgain, putOnGround } from './localIfc';

const PLACE_FIELDS: { key: keyof ModelPlacement; label: string; limit?: number; decimals: number }[] = [
  { key: 'longitude', label: 'Longitude', limit: 180, decimals: 7 },
  { key: 'latitude', label: 'Latitude', limit: 90, decimals: 7 },
  { key: 'height', label: 'Height, m', decimals: 3 },
  { key: 'rotationDegrees', label: 'Rotation, degrees', limit: 360, decimals: 4 },
];

function PlaceField({
  label,
  limit,
  decimals,
  value,
  onSave,
}: {
  label: string;
  limit?: number;
  decimals: number;
  value: number;
  onSave: (value: number) => void;
}) {
  const shown = Number(value.toFixed(decimals));
  const [draft, setDraft] = useState<string | number>(shown);
  const save = () => {
    // mantine passes a number with a trailing zero as text
    const typed = draft === '' ? Number.NaN : Number(draft);
    if (!Number.isFinite(typed)) setDraft(shown);
    else if (typed !== shown) onSave(typed);
  };
  return (
    <NumberInput
      size="xs"
      label={label}
      hideControls
      decimalScale={decimals}
      min={limit && -limit}
      max={limit}
      clampBehavior="strict"
      value={draft}
      onChange={setDraft}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') save();
      }}
    />
  );
}

export function LocalIfcPlace({ open, placement }: { open: OpenIfcModel; placement: ModelPlacement }) {
  const [editing, setEditing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { longitude, latitude, height } = placement;

  return (
    <Stack gap={4} data-testid="local-ifc-place">
      <Text size="xs">
        At {longitude.toFixed(6)}, {latitude.toFixed(6)}, height {height.toFixed(1)} m
      </Text>
      <Text size="xs" c="dimmed">
        Heights in an IFC are usually above sea level. Heights on the globe are above the ellipsoid, so the model can stand
        too low or too high.
      </Text>
      <Group gap="xs" grow>
        <Button
          size="compact-xs"
          variant="light"
          onClick={() => {
            setFailure(null);
            putOnGround(open, placement).catch((reason: unknown) => setFailure(failureText(reason)));
          }}
        >
          Put on the ground
        </Button>
        <Button size="compact-xs" variant={editing ? 'filled' : 'light'} onClick={() => setEditing(!editing)}>
          Change the place
        </Button>
      </Group>
      {editing && (
        <>
          <SimpleGrid cols={2} spacing="xs" verticalSpacing={4}>
            {PLACE_FIELDS.map(({ key, ...field }) => (
              <PlaceField
                key={`${key} ${placement[key]}`}
                {...field}
                value={placement[key]}
                onSave={(value) => moveLocalIfc(open.layerId, { ...placement, [key]: value })}
              />
            ))}
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            The middle of the model stands at the longitude and latitude. The rotation is counter-clockwise, at 0 the x
            axis of the model points east.
          </Text>
          <Button size="compact-xs" variant="light" onClick={() => pickPlaceAgain(open)}>
            Pick the place on the map
          </Button>
        </>
      )}
      {failure && (
        <Text size="xs" c="red">
          {failure}
        </Text>
      )}
    </Stack>
  );
}
