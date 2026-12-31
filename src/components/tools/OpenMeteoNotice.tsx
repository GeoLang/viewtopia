import { Anchor, Text } from '@mantine/core';

export function OpenMeteoNotice() {
  return (
    <Text size="xs" c="yellow" data-testid="open-meteo-notice">
      Weather data by{' '}
      <Anchor size="xs" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
        Open-Meteo.com
      </Anchor>
      , which allows the free use of its service for non-commercial purposes only.
    </Text>
  );
}
