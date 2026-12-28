import { useState } from 'react';
import { Divider, Group, NumberInput, Stack, Text } from '@mantine/core';
import { isWithin, pathLossDb, SIGNAL_LIMITS, signalDbm } from './signal';

interface SignalFields {
  frequencyMhz: number | string;
  radiatedPowerDbm: number | string;
  antennaHeightM: number | string;
  distanceKm: number | string;
}

const LIMIT_TEXTS = {
  frequencyMhz: `The formula holds for ${SIGNAL_LIMITS.frequencyMhz.min} to ${SIGNAL_LIMITS.frequencyMhz.max} MHz.`,
  antennaHeightM: `The formula holds for antennas ${SIGNAL_LIMITS.antennaHeightM.min} to ${SIGNAL_LIMITS.antennaHeightM.max} m high.`,
  distanceKm: `The formula holds from ${SIGNAL_LIMITS.distanceKm.min} to ${SIGNAL_LIMITS.distanceKm.max} km.`,
};

function limitText(field: keyof typeof SIGNAL_LIMITS, value: number | string): string | null {
  if (value === '' || isWithin(SIGNAL_LIMITS[field], Number(value))) return null;
  return LIMIT_TEXTS[field];
}

interface SignalAtDistanceProps {
  tower: { frequency: number; power: number; height: number } | null;
}

export function SignalAtDistance({ tower }: SignalAtDistanceProps) {
  const [fields, setFields] = useState<SignalFields>({
    // a value missing in the dataset is 0 in the tower
    frequencyMhz: tower?.frequency || 900,
    radiatedPowerDbm: tower?.power || '',
    antennaHeightM: tower?.height || 30,
    distanceKm: 1,
  });
  const set = (field: keyof SignalFields) => (value: number | string) =>
    setFields((current) => ({ ...current, [field]: value }));

  const [frequencyMhz, radiatedPowerDbm, antennaHeightM, distanceKm] = [
    fields.frequencyMhz,
    fields.radiatedPowerDbm,
    fields.antennaHeightM,
    fields.distanceKm,
  ].map(Number);
  const isComplete = Object.values(fields).every((value) => value !== '');
  const isInLimits =
    isWithin(SIGNAL_LIMITS.frequencyMhz, frequencyMhz) &&
    isWithin(SIGNAL_LIMITS.antennaHeightM, antennaHeightM) &&
    isWithin(SIGNAL_LIMITS.distanceKm, distanceKm);

  return (
    <Stack gap="xs">
      <Divider label="Signal at a distance" labelPosition="left" />
      <Group gap="xs" grow align="flex-start">
        <NumberInput
          size="xs"
          label="Frequency (MHz)"
          value={fields.frequencyMhz}
          onChange={set('frequencyMhz')}
          error={limitText('frequencyMhz', fields.frequencyMhz)}
        />
        <NumberInput
          size="xs"
          label="Radiated power (dBm)"
          value={fields.radiatedPowerDbm}
          onChange={set('radiatedPowerDbm')}
        />
      </Group>
      <Group gap="xs" grow align="flex-start">
        <NumberInput
          size="xs"
          label="Mast antenna height (m)"
          value={fields.antennaHeightM}
          onChange={set('antennaHeightM')}
          error={limitText('antennaHeightM', fields.antennaHeightM)}
        />
        <NumberInput
          size="xs"
          label="Distance (km)"
          value={fields.distanceKm}
          onChange={set('distanceKm')}
          error={limitText('distanceKm', fields.distanceKm)}
        />
      </Group>
      {isComplete && isInLimits && (
        <Text size="sm" data-testid="signal-result">
          {`${signalDbm({ frequencyMhz, radiatedPowerDbm, antennaHeightM }, distanceKm).toFixed(1)} dBm, after a loss of ${pathLossDb(frequencyMhz, antennaHeightM, distanceKm).toFixed(1)} dB`}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        The middle value outdoors at 1.5 m height in a small or medium city, by the Hata formula, and
        from 1500 MHz by COST 231. Half of the places at that distance get less. Terrain, single
        buildings, walls, the direction of the antenna and other masts are left out. Open country gets
        a stronger signal. Radiated power is the transmitter power plus the antenna gain.
      </Text>
    </Stack>
  );
}
