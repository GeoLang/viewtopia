import { useState } from 'react';
import { Divider, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { Sparkline } from '../../components/Sparkline';
import type { FeatureProp } from '../../store/featurePicker';
import { useFeedStore } from './feedStore';
import { feedFailure, type SensorReading } from './liveFeed';
import { isOldReading, readHistory, SENSOR_ADDRESS_COLUMN, type PastValue } from './sensorThings';

const valueWithUnit = ({ unit }: SensorReading, value: string | number) => (unit ? `${value} ${unit}` : String(value));

function History({ reading, values }: { reading: SensorReading; values: PastValue[] }) {
  if (values.length < 2) {
    return (
      <Text size="xs" c="dimmed">
        No earlier numbers for {reading.datastream}
      </Text>
    );
  }
  const numbers = values.map(({ value }) => value);
  const [first, last] = [values[0], values[values.length - 1]].map(({ time }) => new Date(time).toLocaleString());
  return (
    <Stack gap={2}>
      <Text size="xs">{reading.datastream}</Text>
      <Sparkline values={numbers} color="#22c55e" label={`history of ${reading.datastream}`} testId="sensor-history" />
      <Text size="xs" c="dimmed">
        Last {values.length} readings, {first} to {last}, from {valueWithUnit(reading, Math.min(...numbers))} to{' '}
        {valueWithUnit(reading, Math.max(...numbers))}
      </Text>
    </Stack>
  );
}

interface OpenHistory {
  observationsUrl: string;
  values?: PastValue[];
  problem?: string;
}

export function useSensorReadings(selected: FeatureProp[] | null): SensorReading[] | undefined {
  const sensor = selected?.find((row) => row.id === SENSOR_ADDRESS_COLUMN)?.value;
  return useFeedStore((records) => {
    if (sensor === undefined) return undefined;
    const found = Object.values(records).find(({ reading }) => reading?.sensorReadings?.has(sensor));
    return found?.reading?.sensorReadings?.get(sensor);
  });
}

export function SensorReadings({ readings }: { readings: SensorReading[] }) {
  const [history, setHistory] = useState<OpenHistory | null>(null);

  const open = async (reading: SensorReading) => {
    const { observationsUrl } = reading;
    setHistory({ observationsUrl });
    const answer = await readHistory(reading).then(
      (values) => ({ values }),
      (failure: unknown) => ({ problem: feedFailure(failure) }),
    );
    setHistory((current) => (current?.observationsUrl === observationsUrl ? { observationsUrl, ...answer } : current));
  };
  const opened = readings.find(({ observationsUrl }) => observationsUrl === history?.observationsUrl);

  return (
    <Stack gap={4} data-testid="sensor-readings">
      <Divider label="Newest readings" labelPosition="left" />
      {readings.length === 0 && (
        <Text size="xs" c="dimmed">
          This sensor has no readings
        </Text>
      )}
      <Table withRowBorders={false} verticalSpacing={2} fz="xs">
        <Table.Tbody>
          {readings.map((reading) => (
            <Table.Tr key={reading.observationsUrl}>
              <Table.Td>
                <UnstyledButton
                  fz="xs"
                  c="violet.4"
                  title={reading.datastream}
                  aria-label={`History of ${reading.datastream}`}
                  onClick={() => void open(reading)}
                >
                  {reading.label}
                </UnstyledButton>
              </Table.Td>
              <Table.Td>
                {reading.value === null ? 'no reading' : valueWithUnit(reading, reading.value)}
                {reading.time !== null && (
                  <Text size="xs" c={isOldReading(reading, Date.now()) ? 'yellow' : 'dimmed'}>
                    {new Date(reading.time).toLocaleString()}
                  </Text>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {opened && history?.values && <History reading={opened} values={history.values} />}
      {opened && history?.problem && (
        <Text size="xs" c="red">
          {history.problem}
        </Text>
      )}
      {!opened && readings.length > 0 && (
        <Text size="xs" c="dimmed">
          Click a name for its earlier values
        </Text>
      )}
    </Stack>
  );
}
