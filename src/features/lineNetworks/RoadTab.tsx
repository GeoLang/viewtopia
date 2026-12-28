import { useState } from 'react';
import { Button, ScrollArea, Select, Stack, Switch, Table, Text, Textarea } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import type { DatasetRecord } from '../../lib/branchFeatures';
import { csvOf } from '../../lib/csv';
import { type GeoJsonSource, propertyKeys } from '../../lib/geojsonSources';
import { useAction } from '../../plugins/survey/useAction';
import { downloadFile } from '../spacetime/analysis/export';
import { groundDistance, linePart } from './groundLength';
import { type PickedPoint, PointPicker } from './PointPicker';
import { countText, drawResult, drawSavedLines, kmText, lengthText } from './results';
import { parseRanges, type RoadRange, roadsOfLayer } from './roads';
import {
  fetchRoads,
  locateOnRoad,
  type MeterRange,
  type SavedRoad,
  type SavedRoads,
  saveRoads,
  sectionsOfRoad,
} from './savedLines';
import { type NewLines, SavedLinesSelect } from './SavedLinesSelect';

const MAX_POSITIONS = 500;
const ROWS_SHOWN = 100;

interface PositionRow {
  rowNumber: number;
  label: string;
  fromMeters: number;
  toMeters: number | null;
  offRoadMeters: number | null;
  geometry: GeoJSON.Point | GeoJSON.LineString;
}

const pointOnRoad = (road: SavedRoad, meters: number): GeoJSON.Point => ({
  type: 'Point',
  coordinates: linePart(road.coordinates, meters, meters)[0],
});

function checkCount(count: number): void {
  if (count > MAX_POSITIONS) {
    throw new Error(`${MAX_POSITIONS} positions is the most at once, and there are ${count}.`);
  }
}

async function rowsOfPoints(road: SavedRoad, points: PickedPoint[]): Promise<PositionRow[]> {
  checkCount(points.length);
  const measures = await locateOnRoad(road, points.map(({ lon, lat }) => [lon, lat]));
  return points.map(({ lon, lat, label }, index) => {
    const geometry = pointOnRoad(road, measures[index]);
    return {
      rowNumber: index + 1,
      label,
      fromMeters: measures[index],
      toMeters: null,
      offRoadMeters: groundDistance([lon, lat], geometry.coordinates),
      geometry,
    };
  });
}

async function rowsOfRanges(road: SavedRoad, ranges: RoadRange[]): Promise<PositionRow[]> {
  checkCount(ranges.length);
  const past = ranges.find(({ fromKm, toKm }) => (toKm ?? fromKm) * 1000 > road.lengthMeters);
  if (past) {
    throw new Error(`${road.name} ends at km ${kmText(road.lengthMeters)}, before km ${past.toKm ?? past.fromKm}.`);
  }
  const sections = ranges.flatMap(({ fromKm, toKm }): MeterRange[] =>
    toKm === null ? [] : [{ fromMeters: fromKm * 1000, toMeters: toKm * 1000 }],
  );
  const drawn = (await sectionsOfRoad(road, sections)).values();
  return ranges.map(({ fromKm, toKm, label }, index) => ({
    rowNumber: index + 1,
    label,
    fromMeters: fromKm * 1000,
    toMeters: toKm === null ? null : toKm * 1000,
    offRoadMeters: null,
    geometry: toKm === null ? pointOnRoad(road, fromKm * 1000) : drawn.next().value!,
  }));
}

function rowProperties(road: SavedRoad, { label, fromMeters, toMeters, offRoadMeters }: PositionRow) {
  return {
    road: road.name,
    name: label,
    from_km: kmText(fromMeters),
    to_km: toMeters === null ? '' : kmText(toMeters),
    off_road_m: offRoadMeters === null ? '' : offRoadMeters.toFixed(1),
  };
}

function rowsCsv(road: SavedRoad, rows: PositionRow[]): string {
  const records = rows.map((row) => rowProperties(road, row));
  return csvOf([Object.keys(records[0]), ...records.map((record) => Object.values(record))]);
}

export function RoadTab() {
  const [saved, setSaved] = useState<SavedRoads | null>(null);
  const [roadId, setRoadId] = useState<string | null>(null);
  const [newLayer, setNewLayer] = useState<GeoJsonSource | null>(null);
  const [nameColumn, setNameColumn] = useState<string | null>(null);
  const [startsAtOtherEnd, setStartsAtOtherEnd] = useState(false);
  const [notOneLine, setNotOneLine] = useState<string[]>([]);
  const [points, setPoints] = useState<PickedPoint[]>([]);
  const [rangeText, setRangeText] = useState('');
  const [result, setResult] = useState<{ road: SavedRoad; rows: PositionRow[] } | null>(null);
  const { isBusy, failure, run } = useAction();
  const road = saved?.roads.find(({ id }) => id === roadId) ?? null;

  const open = async (dataset: DatasetRecord) => {
    setSaved(null);
    setResult(null);
    const roads = await fetchRoads(dataset);
    if (!roads) throw new Error(`${dataset.name} has no roads with km. Make them from a layer.`);
    setSaved(roads);
    setRoadId(roads.roads.length === 1 ? roads.roads[0].id : null);
    drawSavedLines(
      'road',
      roads,
      roads.roads.map(({ name, lengthMeters, coordinates }) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates },
        properties: { name, length_km: kmText(lengthMeters) },
      })),
    );
  };

  const save = async ({ layer, joinMeters, options }: NewLines) => {
    const { roads, notOneLine: leftOut } = roadsOfLayer(layer.geojson, {
      nameColumn,
      layerName: layer.name,
      joinMeters,
      startsAtOtherEnd,
    });
    setNotOneLine(leftOut);
    if (roads.length === 0) {
      throw new Error('No road could be made: its lines have a gap or a branch, or make a loop.');
    }
    return saveRoads(roads, options);
  };

  const show = (on: SavedRoad, name: string, positions: () => Promise<PositionRow[]>) =>
    run(async () => {
      setResult(null);
      const rows = await positions();
      drawResult({
        kind: 'road',
        name: `${name} on ${on.name}`,
        source: saved,
        features: rows.map((row) => ({
          type: 'Feature',
          geometry: row.geometry,
          properties: rowProperties(on, row),
        })),
      });
      setResult({ road: on, rows });
    });

  return (
    <Stack gap="xs">
      <SavedLinesSelect
        noun="roads"
        selectLabel="Roads"
        opened={saved && { dataset: saved.dataset, contents: countText(saved.roads.length, 'road') }}
        onOpen={open}
        onSave={save}
        onDeleted={() => {
          setSaved(null);
          setRoadId(null);
          setResult(null);
        }}
        onLayerChange={(layer) => {
          setNewLayer(layer);
          setNameColumn(null);
        }}
      >
        <Select
          size="xs"
          label="Column with the road's name"
          placeholder="The layer is one road"
          data={propertyKeys(newLayer ?? undefined)}
          value={nameColumn}
          onChange={setNameColumn}
          clearable
        />
        <Switch
          size="xs"
          label="Km 0 at the other end"
          description="Km 0 is where the lines start as drawn."
          checked={startsAtOtherEnd}
          onChange={(event) => setStartsAtOtherEnd(event.currentTarget.checked)}
        />
      </SavedLinesSelect>
      {notOneLine.length > 0 && (
        <Text size="xs" c="yellow">
          {`Left out, because the lines have a gap or a branch, or make a loop: ${notOneLine.join(', ')}`}
        </Text>
      )}
      {saved && (
        <Select
          size="xs"
          label="Road"
          placeholder="Pick a road"
          data={saved.roads.map(({ id, name, lengthMeters }) => ({
            value: id,
            label: `${name} (${lengthText(lengthMeters)})`,
          }))}
          value={roadId}
          onChange={setRoadId}
          searchable
        />
      )}
      {road && (
        <>
          <PointPicker label="Point" points={points} onChange={setPoints} layerLabel="Or the points of" />
          <Button
            size="xs"
            loading={isBusy}
            disabled={points.length === 0}
            onClick={() => void show(road, 'Points', () => rowsOfPoints(road, points))}
          >
            Find km of points
          </Button>
          <Textarea
            size="xs"
            label="Km or km ranges, one per line"
            placeholder={'2.4\n2.4-3.1, cracks'}
            autosize
            minRows={2}
            maxRows={8}
            value={rangeText}
            onChange={(event) => setRangeText(event.currentTarget.value)}
          />
          <Button
            size="xs"
            loading={isBusy}
            disabled={rangeText.trim() === ''}
            onClick={() => void show(road, 'Km', async () => rowsOfRanges(road, parseRanges(rangeText)))}
          >
            Show km on the map
          </Button>
          {failure}
        </>
      )}
      {result && (
        <Stack gap={4} data-testid="road-result">
          <ScrollArea.Autosize mah={220}>
            <Table fz="xs" withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Name</Table.Th>
                  <Table.Th>Km</Table.Th>
                  <Table.Th>Off road</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {result.rows.slice(0, ROWS_SHOWN).map((row) => (
                  <Table.Tr key={row.rowNumber}>
                    <Table.Td>{row.label}</Table.Td>
                    <Table.Td>
                      {row.toMeters === null
                        ? kmText(row.fromMeters)
                        : `${kmText(row.fromMeters)} to ${kmText(row.toMeters)}`}
                    </Table.Td>
                    <Table.Td>{row.offRoadMeters === null ? '' : lengthText(row.offRoadMeters)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea.Autosize>
          {result.rows.length > ROWS_SHOWN && (
            <Text size="xs" c="dimmed">
              {`${ROWS_SHOWN} of ${result.rows.length} rows. The CSV has all of them.`}
            </Text>
          )}
          <Button
            size="xs"
            variant="subtle"
            leftSection={<IconDownload size={14} />}
            onClick={() => downloadFile(rowsCsv(result.road, result.rows), 'road-positions.csv', 'text/csv')}
          >
            Download CSV
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
