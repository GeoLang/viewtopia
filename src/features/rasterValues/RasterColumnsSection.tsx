import { Button, Group, MultiSelect, Paper, Progress, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { completeFeatures } from '../featureDisplay/featureFilter';
import { listReadyAssets, type ReadyAsset } from '../../lib/tiletopiaAssets';
import { useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import { useAccountDialogStore } from '../auth/accountDialog';
import { useAuthStore } from '../auth/store';
import { placeCounts, withRasterColumns, type NamedRaster } from './rasterColumns';
import { STATISTIC_LABELS, type Statistic } from './rasterValues';

const TERRAIN = 'terrain';
const RASTER_ASSET_TYPES = ['imagery', 'terrain'];
const FIRST_STATISTICS: Statistic[] = ['mean', 'minimum', 'maximum'];

function unusedLayerId(wanted: string): string {
  const taken = new Set(useAgentLayerStore.getState().layers.map(({ id }) => id));
  let unused = wanted;
  for (let copy = 2; taken.has(unused); copy += 1) unused = `${wanted} ${copy}`;
  return unused;
}

function countText(count: number, one: string, several: string): string {
  return `${count} ${count === 1 ? one : several}`;
}

export function RasterColumnsSection({
  layer,
  onResult,
}: {
  layer: AgentLayer | undefined;
  onResult: (layerId: string) => void;
}) {
  const isSignedIn = useAuthStore((state) => state.token !== null);
  const [assets, setAssets] = useState<ReadyAsset[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [statistics, setStatistics] = useState<Statistic[]>(FIRST_STATISTICS);
  const [fraction, setFraction] = useState<number | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const isRunning = fraction !== null;

  useEffect(() => {
    if (!isSignedIn) return;
    listReadyAssets()
      .then((ready) => setAssets(ready.filter(({ assetType }) => RASTER_ASSET_TYPES.includes(assetType))))
      .catch((failure: Error) => setProblem(failure.message));
  }, [isSignedIn]);
  useEffect(() => () => request.current?.abort(), []);

  if (!isSignedIn) {
    return (
      <Group gap="xs" mb="xs">
        <Text size="xs" c="dimmed">
          Raster values come from the rasters in your account.
        </Text>
        <Button
          size="compact-xs"
          variant="light"
          color="violet"
          onClick={() => useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login' })}
        >
          Sign in
        </Button>
      </Group>
    );
  }

  const counts = layer ? placeCounts(completeFeatures(layer)) : { points: 0, polygons: 0 };
  const hasPlaces = counts.points + counts.polygons > 0;
  const isReady =
    hasPlaces && chosen.length > 0 && (counts.polygons === 0 || statistics.length > 0) && !isRunning;

  const run = async () => {
    if (!layer) return;
    const rasters: NamedRaster[] = chosen.map((value) =>
      value === TERRAIN
        ? { name: TERRAIN, input: TERRAIN }
        : { name: assets.find(({ id }) => id === value)?.name ?? value, input: { asset: value } },
    );
    request.current = new AbortController();
    const { signal } = request.current;
    setFraction(0);
    setStatus(null);
    setProblem(null);
    try {
      const { geojson, columns, featuresWithoutValue } = await withRasterColumns({
        geojson: completeFeatures(layer),
        rasters,
        statistics,
        signal,
        onProgress: setFraction,
      });
      const id = unusedLayerId(`${layer.name} with raster values`);
      useAgentLayerStore.getState().addLayer({ id, name: id, color: layer.color, geojson }, false);
      onResult(id);
      const without =
        featuresWithoutValue === 0
          ? ''
          : ` ${countText(featuresWithoutValue, 'feature has', 'features have')} no value: outside the raster, on cells without data, or too small to contain the centre of a cell.`;
      setStatus(`${countText(columns.length, 'column', 'columns')} added in the new layer ${id}.${without}`);
    } catch (failure) {
      if (!signal.aborted) setProblem((failure as Error).message);
    } finally {
      setFraction(null);
    }
  };

  return (
    <Paper
      p="xs"
      mb="xs"
      data-testid="raster-columns"
      style={{
        background: 'var(--mantine-color-dark-8)',
        border: '1px solid var(--mantine-color-dark-5)',
        borderRadius: 4,
      }}
    >
      <Group gap="xs" align="flex-end">
        <MultiSelect
          size="xs"
          flex={1}
          miw={220}
          label="Rasters"
          placeholder={chosen.length === 0 ? 'Pick one or more' : undefined}
          searchable
          data={[
            { value: TERRAIN, label: 'Terrain of this server' },
            { group: 'My rasters', items: assets.map(({ id, name }) => ({ value: id, label: name })) },
          ]}
          value={chosen}
          onChange={setChosen}
        />
        {counts.polygons > 0 && (
          <MultiSelect
            size="xs"
            flex={1}
            miw={220}
            label="Statistics for each polygon"
            data={Object.entries(STATISTIC_LABELS).map(([value, label]) => ({ value, label }))}
            value={statistics}
            onChange={(names) => setStatistics(names as Statistic[])}
          />
        )}
        {isRunning ? (
          <Button size="xs" variant="light" color="red" onClick={() => request.current?.abort()}>
            Stop
          </Button>
        ) : (
          <Button size="xs" color="violet" disabled={!isReady} onClick={() => void run()}>
            Add columns
          </Button>
        )}
      </Group>
      {isRunning && (
        <Progress mt="xs" size="sm" color="violet" value={fraction * 100} aria-label="Raster values" />
      )}
      {!hasPlaces && (
        <Text size="xs" c="dimmed" mt={4}>
          {layer
            ? 'This layer has no points and no polygons.'
            : 'This layer is drawn by the globe only. Import its file to read raster values for it.'}
        </Text>
      )}
      {status && (
        <Text size="xs" c="teal" mt={4} data-testid="raster-columns-status">
          {status}
        </Text>
      )}
      {problem && (
        <Text size="xs" c="red" mt={4} role="alert" style={{ overflowWrap: 'anywhere' }}>
          {problem}
        </Text>
      )}
    </Paper>
  );
}
