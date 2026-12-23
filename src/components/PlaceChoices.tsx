import { Stack, Text, UnstyledButton } from '@mantine/core';
import type { GeoHit } from '../services/geocode';

export const MAXIMUM_PLACE_CHOICES = 5;

export function PlaceChoices({
  places,
  onChoose,
}: {
  places: GeoHit[];
  onChoose: (place: GeoHit) => void;
}) {
  return (
    <Stack gap={2}>
      <Text size="xs" c="dimmed">
        No exact match. Did you mean:
      </Text>
      {places.map((place, index) => (
        <UnstyledButton key={index} p={4} onClick={() => onChoose(place)}>
          <Text size="xs">{place.label}</Text>
          <Text size="xs" c="dimmed">
            {place.type}
          </Text>
        </UnstyledButton>
      ))}
    </Stack>
  );
}
