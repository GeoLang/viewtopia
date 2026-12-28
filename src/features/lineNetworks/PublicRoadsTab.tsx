import { useState } from 'react';
import { Button, ScrollArea, Select, Stack, Table, Text } from '@mantine/core';
import { featuresBounds } from '../../hooks/agentLayerBounds';
import { flyToBounds } from '../../lib/flyToBounds';
import type { TravelProfile } from '../../lib/travelTime';
import { useAction } from '../../plugins/survey/useAction';
import {
  type BusiestRoads,
  type CutOffRoads,
  fetchBusiestRoads,
  fetchCutOffRoads,
} from '../roads/publicRoads';
import { TravelProfileSelect } from '../roads/TravelProfileSelect';
import { NumberRows } from './NumberRows';
import { drawResult, lengthText } from './results';

const QUESTIONS = [
  { value: 'busiest', label: 'Busiest roads' },
  { value: 'cut-off', label: 'Roads cut off from the rest' },
] as const;
type Question = (typeof QUESTIONS)[number]['value'];

const EXPLANATIONS: Record<Question, string> = {
  busiest:
    'The share of fastest trips that use each road, with every junction as likely a start and end as any other. A closure of a road with a high share makes the most trips longer. It is not measured traffic. Turn bans are not used. The shares come from a sample of start junctions, so they can be a few points off.',
  'cut-off':
    'Groups of roads that no public road joins to the main network. Roads behind a private road, and roads cut by the edge of the map data, are in the list too. Groups of service roads only, such as car parks, are counted but not listed.',
};

const ROWS_LISTED = 100;

interface ResultRow {
  key: string;
  label: string;
  value: string;
  feature: GeoJSON.Feature;
}

interface PublicRoadsResult {
  summary: [string, string][];
  labelHeader: string;
  valueHeader: string;
  rows: ResultRow[];
}

const percentText = (share: number) => `${(share * 100).toFixed(1)} %`;

function busiestResult({ roads, junctions, sampledStarts }: BusiestRoads): PublicRoadsResult {
  const features = roads.map(
    ({ label, shareOfTrips, meters, line }): GeoJSON.Feature => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: line },
      properties: {
        road: label,
        percent_of_trips: Math.round(shareOfTrips * 10000) / 100,
        length_m: Math.round(meters),
      },
    }),
  );
  drawResult({
    kind: 'public-roads',
    name: 'Busiest roads',
    source: null,
    // later features are drawn on top
    features: [...features].reverse(),
    shadeColumn: 'percent_of_trips',
  });
  // the pieces come with the highest share first
  const busiestPieces = roads
    .map(({ label, shareOfTrips }, index) => ({ label, shareOfTrips, feature: features[index] }))
    .filter(({ label }, index) => roads.findIndex((road) => road.label === label) === index);
  return {
    summary: [
      ['Junctions', String(junctions)],
      ['Starts of trips used', String(sampledStarts)],
      ['Pieces of road drawn', String(roads.length)],
    ],
    labelHeader: 'Road',
    valueHeader: 'Trips at its busiest piece',
    rows: busiestPieces.map(({ label, shareOfTrips, feature }) => ({
      key: label,
      label,
      value: percentText(shareOfTrips),
      feature,
    })),
  };
}

function cutOffResult({
  parts,
  partCount,
  serviceOnlyPartCount,
  cutOffMeters,
  mainPartMeters,
}: CutOffRoads): PublicRoadsResult {
  const features = parts.map(
    ({ label, junctions, meters, lines }, index): GeoJSON.Feature => ({
      type: 'Feature',
      geometry: { type: 'MultiLineString', coordinates: lines },
      properties: { part: index + 1, road: label, junctions, length_m: Math.round(meters) },
    }),
  );
  drawResult({ kind: 'public-roads', name: 'Roads cut off from the rest', source: null, features });
  return {
    summary: [
      ['Main network', lengthText(mainPartMeters)],
      ['Cut off groups', String(partCount)],
      ['Length of these groups', lengthText(cutOffMeters)],
      ['Groups of service roads only', String(serviceOnlyPartCount)],
      ...(partCount > parts.length
        ? [['Groups drawn, longest first', String(parts.length)] as [string, string]]
        : []),
    ],
    labelHeader: 'A road of the group',
    valueHeader: 'Length',
    rows: parts.map(({ label, meters }, index) => ({
      key: String(index),
      label,
      value: lengthText(meters),
      feature: features[index],
    })),
  };
}

export function PublicRoadsTab() {
  const [question, setQuestion] = useState<Question>('busiest');
  const [profile, setProfile] = useState<TravelProfile>('car');
  const [result, setResult] = useState<PublicRoadsResult | null>(null);
  const { isBusy, failure, run } = useAction();

  const calculate = () =>
    run(async () => {
      setResult(null);
      setResult(
        question === 'busiest'
          ? busiestResult(await fetchBusiestRoads(profile))
          : cutOffResult(await fetchCutOffRoads(profile)),
      );
    });

  const flyTo = ({ feature }: ResultRow) => {
    const bounds = featuresBounds([feature]);
    if (bounds) flyToBounds(bounds);
  };

  return (
    <Stack gap="xs">
      <Select
        size="xs"
        label="Find"
        data={QUESTIONS}
        value={question}
        onChange={(value) => {
          setQuestion((value as Question | null) ?? 'busiest');
          setResult(null);
        }}
        allowDeselect={false}
      />
      <Text size="xs" c="dimmed">
        {EXPLANATIONS[question]}
      </Text>
      <TravelProfileSelect value={profile} onChange={setProfile} />
      <Button size="xs" loading={isBusy} onClick={() => void calculate()}>
        Calculate
      </Button>
      {failure}
      {result && (
        <Stack gap={4} data-testid="public-roads-result">
          <NumberRows rows={result.summary} />
          {result.rows.length > 0 && (
            <ScrollArea.Autosize mah={240}>
              <Table fz="xs" withTableBorder highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{result.labelHeader}</Table.Th>
                    <Table.Th>{result.valueHeader}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {result.rows.slice(0, ROWS_LISTED).map((row) => (
                    <Table.Tr key={row.key} style={{ cursor: 'pointer' }} onClick={() => flyTo(row)}>
                      <Table.Td>{row.label}</Table.Td>
                      <Table.Td>{row.value}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </ScrollArea.Autosize>
          )}
          <Text size="xs" c="dimmed">
            {result.rows.length > ROWS_LISTED
              ? `The first ${ROWS_LISTED} of ${result.rows.length} rows. The table of the layer has all of them. Click a row to see it on the map.`
              : 'Click a row to see it on the map.'}
          </Text>
        </Stack>
      )}
    </Stack>
  );
}
