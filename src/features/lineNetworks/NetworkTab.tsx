import { useState } from 'react';
import { Button, NumberInput, Select, Stack, Text } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import type { DatasetRecord } from '../../lib/branchFeatures';
import { useAction } from '../../plugins/survey/useAction';
import { downloadFile } from '../spacetime/analysis/export';
import { joinLines } from './joinLines';
import {
  FLOW_DIRECTIONS,
  type FlowDirection,
  type LineNetwork,
  nearestJunction,
  separateParts,
  shortestPath,
  traceNetwork,
  withinDistance,
} from './lineNetwork';
import { NumberRows } from './NumberRows';
import { type PickedPoint, PointPicker } from './PointPicker';
import { countText, drawResult, drawSavedLines, lengthText, pointFeature } from './results';
import { fetchNetwork, type SavedNetwork, saveNetwork } from './savedLines';
import { type NewLines, SavedLinesSelect } from './SavedLinesSelect';

const QUESTIONS = [
  { value: 'trace', label: 'Trace from a point' },
  { value: 'path', label: 'Shortest path' },
  { value: 'reach', label: 'Reach within a distance' },
  { value: 'parts', label: 'Separate parts' },
] as const;
type Question = (typeof QUESTIONS)[number]['value'];

const DIRECTION_LABELS: Record<FlowDirection, string> = {
  downstream: 'Downstream',
  upstream: 'Upstream',
  both: 'Both ways',
};

const PARTS_LISTED = 8;

interface Answer {
  name: string;
  rows: [string, string][];
  features: GeoJSON.Feature[];
  shadeColumn?: string;
}

interface Places {
  junctions: number[];
  features: GeoJSON.Feature[];
  farthestSnapMeters: number;
}

function placesOn(network: LineNetwork, points: PickedPoint[]): Places {
  const nearest = points.map((point) => nearestJunction(network, [point.lon, point.lat]));
  return {
    junctions: nearest.map(({ junction }) => junction),
    features: nearest.map(({ junction, meters }, index) =>
      pointFeature(network.junctions[junction], {
        name: points[index].label,
        distance_from_point_m: Math.round(meters * 10) / 10,
      }),
    ),
    farthestSnapMeters: Math.max(...nearest.map(({ meters }) => meters)),
  };
}

interface Choices {
  question: Question;
  direction: FlowDirection;
  starts: PickedPoint[];
  ends: PickedPoint[];
  limitMeters: number;
}

function answer(network: LineNetwork, choices: Choices): Answer {
  const { question, direction, starts, ends, limitMeters } = choices;
  if (question === 'parts') {
    const { parts, lines } = separateParts(network);
    const listed = parts.slice(0, PARTS_LISTED).map(({ lineCount, lengthMeters }, index): [string, string] => [
      `Part ${index + 1}`,
      `${countText(lineCount, 'line')}, ${lengthText(lengthMeters)}`,
    ]);
    return {
      name: 'Separate parts',
      rows: [['Parts not joined to each other', String(parts.length)], ...listed],
      features: lines,
      shadeColumn: 'part',
    };
  }
  const start = placesOn(network, starts);
  const snapRow: [string, string] = [
    'From the point to the nearest junction',
    lengthText(start.farthestSnapMeters),
  ];
  if (question === 'path') {
    const end = placesOn(network, ends);
    const path = shortestPath(network, start.junctions[0], end.junctions[0]);
    if (!path) throw new Error('The two points are on parts of the network that are not joined.');
    return {
      name: 'Shortest path',
      rows: [
        ['Length', lengthText(path.lengthMeters)],
        ['Lines', String(path.lines.length)],
        snapRow,
        ['From the end to the nearest junction', lengthText(end.farthestSnapMeters)],
      ],
      features: [...path.lines, ...start.features, ...end.features],
    };
  }
  if (question === 'reach') {
    const { lines, lengthMeters } = withinDistance(network, start.junctions, limitMeters);
    return {
      name: `Within ${lengthText(limitMeters)}`,
      rows: [['Length reached', lengthText(lengthMeters)], ['Lines', String(lines.length)], snapRow],
      features: [...lines, ...start.features],
    };
  }
  const trace = traceNetwork(network, start.junctions, direction);
  return {
    name: direction === 'both' ? 'Trace both ways' : `Trace ${direction}`,
    rows: [
      ['Length', lengthText(trace.lengthMeters)],
      ['Lines', String(trace.lines.length)],
      ['Farthest junction', lengthText(trace.farthestMeters)],
      snapRow,
    ],
    features: [...trace.lines, ...start.features],
  };
}

export function NetworkTab() {
  const [saved, setSaved] = useState<SavedNetwork | null>(null);
  const [question, setQuestion] = useState<Question>('trace');
  const [direction, setDirection] = useState<FlowDirection>('downstream');
  const [starts, setStarts] = useState<PickedPoint[]>([]);
  const [ends, setEnds] = useState<PickedPoint[]>([]);
  const [limitMeters, setLimitMeters] = useState<number | string>(1000);
  const [result, setResult] = useState<Answer | null>(null);
  const { failure, run } = useAction();

  const open = async (dataset: DatasetRecord) => {
    setSaved(null);
    setResult(null);
    const network = await fetchNetwork(dataset);
    if (!network) throw new Error(`${dataset.name} has no network. Make one from a layer.`);
    setSaved(network);
    drawSavedLines(
      'network',
      network,
      network.network.edges.map(({ coordinates, properties }) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates },
        properties,
      })),
    );
  };

  const save = async ({ layer, joinMeters, options }: NewLines) =>
    saveNetwork(joinLines(layer.geojson, joinMeters), options);

  const calculate = ({ network, dataset, attribution }: SavedNetwork) =>
    run(async () => {
      setResult(null);
      const next = answer(network, {
        question,
        direction,
        starts,
        ends,
        limitMeters: Number(limitMeters),
      });
      drawResult({ kind: 'network', source: { dataset, attribution }, ...next });
      setResult(next);
    });

  const isReady =
    question === 'parts' ||
    (starts.length > 0 &&
      (question !== 'path' || ends.length > 0) &&
      (question !== 'reach' || Number(limitMeters) > 0));

  return (
    <Stack gap="xs">
      <SavedLinesSelect
        noun="network"
        selectLabel="Network"
        opened={
          saved && {
            dataset: saved.dataset,
            contents: `${countText(saved.network.edges.length + saved.linesOutside, 'line')} and ${countText(saved.network.junctions.length, 'junction')}`,
          }
        }
        onOpen={open}
        onSave={save}
        onDeleted={() => {
          setSaved(null);
          setResult(null);
        }}
      />
      {saved && (
        <>
          <Text size="xs" c="dimmed" data-testid="network-size">
            {`${saved.network.edges.length} lines, ${saved.network.junctions.length} junctions`}
          </Text>
          {saved.linesOutside > 0 && (
            <Text size="xs" c="yellow">
              {`${saved.linesOutside} lines of the dataset were added after the network was made. Results leave them out.`}
            </Text>
          )}
          <Select
            size="xs"
            label="Question"
            data={[...QUESTIONS]}
            value={question}
            onChange={(value) => setQuestion((value as Question | null) ?? 'trace')}
            allowDeselect={false}
          />
          {question === 'trace' && (
            <Select
              size="xs"
              label="Direction"
              description="Downstream is the direction the lines are drawn in."
              data={FLOW_DIRECTIONS.map((value) => ({ value, label: DIRECTION_LABELS[value] }))}
              value={direction}
              onChange={(value) => setDirection((value as FlowDirection | null) ?? 'downstream')}
              allowDeselect={false}
            />
          )}
          {question !== 'parts' && (
            <PointPicker
              key={question === 'path' ? 'one' : 'several'}
              label="Start"
              points={question === 'path' ? starts.slice(0, 1) : starts}
              onChange={setStarts}
              layerLabel={question === 'path' ? null : 'Or start from the points of'}
            />
          )}
          {question === 'path' && (
            <PointPicker label="End" points={ends} onChange={setEnds} layerLabel={null} />
          )}
          {question === 'reach' && (
            <NumberInput
              size="xs"
              label="Distance along the lines (m)"
              min={1}
              value={limitMeters}
              onChange={setLimitMeters}
            />
          )}
          <Button size="xs" disabled={!isReady} onClick={() => void calculate(saved)}>
            Calculate
          </Button>
          {failure}
          {result && (
            <Stack gap={4} data-testid="network-result">
              <Text size="xs" fw={600}>
                {result.name}
              </Text>
              <NumberRows rows={result.rows} />
              <Button
                size="xs"
                variant="subtle"
                leftSection={<IconDownload size={14} />}
                onClick={() =>
                  downloadFile(
                    JSON.stringify({ type: 'FeatureCollection', features: result.features }),
                    `${result.name.toLowerCase().replaceAll(' ', '-')}.geojson`,
                    'application/geo+json',
                  )
                }
              >
                Download GeoJSON
              </Button>
            </Stack>
          )}
        </>
      )}
    </Stack>
  );
}
