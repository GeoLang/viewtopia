import { useState } from 'react';
import { Button, ScrollArea, Stack, Table, Text } from '@mantine/core';
import { IconRoute } from '@tabler/icons-react';
import { csvOf } from '../../lib/csv';
import type { ParsedTrack } from '../../lib/trackParsers';
import type { TravelProfile } from '../../lib/travelTime';
import { useAction } from '../../plugins/survey/useAction';
import { useAgentLayerStore } from '../../store/agentLayers';
import { NumberRows } from '../lineNetworks/NumberRows';
import { kmText } from '../lineNetworks/results';
import { downloadFile } from '../spacetime/analysis/export';
import { type MatchedTrack, putTrackOnRoads } from './publicRoads';
import { TravelProfileSelect } from './TravelProfileSelect';

const ROADS_COLOR = '#f03e3e';
const TRACK_COLOR = '#fbbf24';

interface Track extends ParsedTrack {
  id: string;
}

const roadsLayerId = (trackId: string) => `track-roads-${trackId}`;
const trackLayerId = (trackId: string) => `track-on-roads-${trackId}`;

export function removeTrackLayers(trackId: string): void {
  const { removeLayer } = useAgentLayerStore.getState();
  removeLayer(roadsLayerId(trackId));
  removeLayer(trackLayerId(trackId));
}

function drawTrackAndRoads({ id, name, points }: Track, { roads }: MatchedTrack): void {
  const { addLayer } = useAgentLayerStore.getState();
  addLayer({
    id: roadsLayerId(id),
    name: `Roads of ${name}`,
    color: ROADS_COLOR,
    style: { filled: false, stroked: true, lineWidth: 4 },
    staysInBrowser: true,
    geojson: {
      type: 'FeatureCollection',
      features: roads.map(({ label, meters, lines }) => ({
        type: 'Feature',
        geometry: { type: 'MultiLineString', coordinates: lines },
        properties: { road: label, km: Number(kmText(meters)) },
      })),
    },
  });
  addLayer({
    id: trackLayerId(id),
    name: `Track ${name}`,
    color: TRACK_COLOR,
    style: { filled: false, stroked: true, lineWidth: 1.5 },
    staysInBrowser: true,
    geojson: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: points.map(([lon, lat]) => [lon, lat]) },
          properties: {},
        },
      ],
    },
  });
}

function summaryRows(matched: MatchedTrack): [string, string][] {
  return [
    ['Driven on roads', `${kmText(matched.meters)} km`],
    ['Points from the road, on average', `${matched.meanMetersFromRoad.toFixed(1)} m`],
    ...(matched.pointsWithoutRoad > 0
      ? [['Points without a road within 50 m', String(matched.pointsWithoutRoad)] as [string, string]]
      : []),
    ...(matched.gapCount > 0
      ? [['Gaps, not in the kilometres', String(matched.gapCount)] as [string, string]]
      : []),
  ];
}

export function TrackOnRoads({ track }: { track: Track }) {
  const [profile, setProfile] = useState<TravelProfile>('car');
  const [matched, setMatched] = useState<MatchedTrack | null>(null);
  const { isBusy, failure, run } = useAction();

  const calculate = () =>
    run(async () => {
      setMatched(null);
      const next = await putTrackOnRoads(track.points, profile);
      drawTrackAndRoads(track, next);
      setMatched(next);
    });

  return (
    <Stack gap={4}>
      <TravelProfileSelect value={profile} onChange={setProfile} />
      <Button
        size="xs"
        variant="light"
        leftSection={<IconRoute size={14} />}
        loading={isBusy}
        onClick={() => void calculate()}
      >
        Put on roads
      </Button>
      <Text size="xs" c="dimmed">
        The points go to the routing service of this server, which does not store them. The result
        stays in this browser: saved projects, live maps and the chat leave it out.
      </Text>
      {failure}
      {matched && (
        <Stack gap={4} data-testid="track-roads">
          <NumberRows rows={summaryRows(matched)} />
          <ScrollArea.Autosize mah={220}>
            <Table fz="xs" withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Road</Table.Th>
                  <Table.Th>km</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {matched.roads.map(({ label, meters }) => (
                  <Table.Tr key={label}>
                    <Table.Td>{label}</Table.Td>
                    <Table.Td>{kmText(meters)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea.Autosize>
          <Button
            size="xs"
            variant="subtle"
            onClick={() =>
              downloadFile(
                csvOf([
                  ['road', 'km'],
                  ...matched.roads.map(({ label, meters }) => [label, kmText(meters)]),
                ]),
                'track-roads.csv',
                'text/csv',
              )
            }
          >
            Download CSV
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
