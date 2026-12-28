import { useState } from 'react';
import { Button, ScrollArea, Select, Stack, Table, Text } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { csvOf } from '../../lib/csv';
import { minutes, nearestFacilities, TRAVEL_PROFILES, type TravelProfile } from '../../lib/travelTime';
import { useAction } from '../../plugins/survey/useAction';
import { downloadFile } from '../spacetime/analysis/export';
import { type PickedPoint, PointLayerSelect, PointPicker } from './PointPicker';
import { drawResult } from './results';

const PROFILE_LABELS: Record<TravelProfile, string> = {
  car: 'Car',
  bicycle: 'Bicycle',
  pedestrian: 'On foot',
  truck: 'Truck',
};

interface NearestRow {
  pointIndex: number;
  point: PickedPoint;
  facility: PickedPoint;
  minutes: number;
}

function rowFeature({ point, facility, minutes }: NearestRow): GeoJSON.Feature {
  return {
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: [
        [point.lon, point.lat],
        [facility.lon, facility.lat],
      ],
    },
    properties: { from: point.label, facility: facility.label, minutes },
  };
}

function rowsCsv(rows: NearestRow[]): string {
  return csvOf([
    ['from', 'from_lat', 'from_lon', 'facility', 'facility_lat', 'facility_lon', 'minutes'],
    ...rows.map(({ point, facility, minutes }) => [
      point.label,
      point.lat,
      point.lon,
      facility.label,
      facility.lat,
      facility.lon,
      minutes,
    ]),
  ]);
}

export function FacilityTab() {
  const [points, setPoints] = useState<PickedPoint[]>([]);
  const [facilityLayerId, setFacilityLayerId] = useState<string | null>(null);
  const [facilities, setFacilities] = useState<PickedPoint[]>([]);
  const [profile, setProfile] = useState<TravelProfile>('car');
  const [rows, setRows] = useState<NearestRow[] | null>(null);
  const [unreachedCount, setUnreachedCount] = useState(0);
  const { isBusy, failure, run } = useAction();

  const calculate = () =>
    run(async () => {
      setRows(null);
      const nearest = await nearestFacilities(points, facilities, profile);
      const found = nearest.map(
        ({ pointIndex, facilityIndex, durationS }): NearestRow => ({
          pointIndex,
          point: points[pointIndex],
          facility: facilities[facilityIndex],
          minutes: minutes(durationS),
        }),
      );
      if (found.length === 0) throw new Error('No facility can be reached by road.');
      drawResult({
        kind: 'facility',
        name: 'Nearest facility',
        source: null,
        features: found.map(rowFeature),
      });
      setRows(found);
      setUnreachedCount(points.length - found.length);
    });

  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        Travel time on public roads, not on a saved network.
      </Text>
      <PointPicker label="From" points={points} onChange={setPoints} layerLabel="Or from the points of" />
      <PointLayerSelect
        label="Facilities"
        value={facilityLayerId}
        onChange={(id, layerPoints) => {
          setFacilityLayerId(id);
          setFacilities(layerPoints);
        }}
      />
      <Select
        size="xs"
        label="Travel by"
        data={TRAVEL_PROFILES.map((value) => ({ value, label: PROFILE_LABELS[value] }))}
        value={profile}
        onChange={(value) => setProfile((value as TravelProfile | null) ?? 'car')}
        allowDeselect={false}
      />
      <Button
        size="xs"
        loading={isBusy}
        disabled={points.length === 0 || facilities.length === 0}
        onClick={() => void calculate()}
      >
        Find nearest
      </Button>
      {failure}
      {rows && (
        <Stack gap={4} data-testid="facility-result">
          <Text size="xs" c="dimmed">
            The map joins each pair with a straight line. The minutes are by road.
          </Text>
          <ScrollArea.Autosize mah={220}>
            <Table fz="xs" withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>From</Table.Th>
                  <Table.Th>Nearest</Table.Th>
                  <Table.Th>Minutes</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((row) => (
                  <Table.Tr key={row.pointIndex}>
                    <Table.Td>{row.point.label}</Table.Td>
                    <Table.Td>{row.facility.label}</Table.Td>
                    <Table.Td>{row.minutes.toFixed(1)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea.Autosize>
          {unreachedCount > 0 && (
            <Text size="xs" c="yellow">
              {`${unreachedCount} points reach no facility by road.`}
            </Text>
          )}
          <Button
            size="xs"
            variant="subtle"
            leftSection={<IconDownload size={14} />}
            onClick={() => downloadFile(rowsCsv(rows), 'nearest-facility.csv', 'text/csv')}
          >
            Download CSV
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
