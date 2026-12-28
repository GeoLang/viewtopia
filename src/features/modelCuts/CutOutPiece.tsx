import { useCallback, useEffect, useRef, useState } from 'react';
import { ActionIcon, Button, Group, ScrollArea, Select, Stack, Text } from '@mantine/core';
import { IconDownload, IconPolygon, IconTrash } from '@tabler/icons-react';
import { useGeoJsonSources } from '../../lib/geojsonSources';
import { listReadyAssets, type ReadyAsset } from '../../lib/tiletopiaAssets';
import { useDrawStore } from '../../store/draw';
import { formatBytes } from '../tilesets/api';
import { areaChoices } from './areaChoices';
import {
  deleteCut,
  downloadCut,
  isUnfinishedCut,
  listCuts,
  startCut,
  type Cut,
  type CutFormat,
} from './cuts';

const POLL_MS = 3000;
const CUT_TYPES = ['model', 'pointcloud', 'terrain'];
const FORMATS: { value: CutFormat; label: string }[] = [
  { value: 'GLTF', label: 'GLB, one file' },
  { value: 'TILESET', label: '3D Tiles, zipped' },
];

const PROGRESS: Record<Exclude<Cut['status'], 'ERROR' | 'COMPLETE'>, string> = {
  NOT_STARTED: 'waiting for its turn',
  IN_PROGRESS: 'being cut',
};

function cutState(cut: Cut): string {
  if (cut.status === 'ERROR') return cut.error ?? 'failed without a reason';
  return cut.status === 'COMPLETE' ? formatBytes(cut.bytesArchived) : PROGRESS[cut.status];
}

export function CutOutPiece() {
  const [assets, setAssets] = useState<ReadyAsset[]>([]);
  const [cuts, setCuts] = useState<Cut[]>([]);
  const [assetId, setAssetId] = useState<string | null>(null);
  const [imageId, setImageId] = useState<string | null>(null);
  const [areaValue, setAreaValue] = useState<string | null>(null);
  const [format, setFormat] = useState<CutFormat>('GLTF');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const drawMode = useDrawStore((state) => state.mode);
  const setDrawMode = useDrawStore((state) => state.setMode);
  const drawing = drawMode === 'polygon';
  const areas = areaChoices(useGeoJsonSources());
  const area = areas.find(({ value }) => value === areaValue) ?? areas.at(0);
  const asset = assets.find(({ id }) => id === assetId);
  const needsImage = asset?.assetType === 'terrain';

  const showFailure = useCallback(
    (failure: unknown) => setError(failure instanceof Error ? failure.message : String(failure)),
    [],
  );
  const attempt = useCallback(
    async (action: () => Promise<void>) => {
      setError(null);
      await action().catch(showFailure);
    },
    [showFailure],
  );
  const refreshCuts = useCallback(async () => setCuts(await listCuts()), []);

  useEffect(() => {
    void attempt(async () => {
      setAssets(await listReadyAssets());
      await refreshCuts();
    });
  }, [attempt, refreshCuts]);

  const isWaiting = cuts.some(isUnfinishedCut);
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(() => void refreshCuts().catch(showFailure), POLL_MS);
    return () => clearInterval(timer);
  }, [isWaiting, refreshCuts, showFailure]);

  const drawnAreas = areas.filter(({ value }) => value.startsWith('draw:features:'));
  const lastDrawnArea = drawnAreas.at(-1)?.value;
  const drawnBefore = useRef(drawnAreas.length);
  useEffect(() => {
    if (drawing && lastDrawnArea && drawnAreas.length > drawnBefore.current) {
      setAreaValue(lastDrawnArea);
      setDrawMode(null);
    }
    drawnBefore.current = drawnAreas.length;
  }, [drawing, drawnAreas.length, lastDrawnArea, setDrawMode]);

  const start = async () => {
    if (!asset || !area) return;
    setStarting(true);
    await attempt(async () => {
      await startCut({
        assetIds: [asset.id, ...(needsImage && imageId ? [imageId] : [])],
        name: `${asset.name}, ${area.label}`,
        area: area.area,
        format,
      });
      await refreshCuts();
    });
    setStarting(false);
  };

  const options = (types: string[]) =>
    assets
      .filter(({ assetType }) => types.includes(assetType))
      .map(({ id, name }) => ({ value: id, label: name }));

  return (
    <Stack gap="xs" style={{ minHeight: 0 }} data-testid="cut-out-piece">
      <Select
        size="xs"
        label="Model, scan or terrain"
        placeholder="Pick an asset"
        data={options(CUT_TYPES)}
        value={assetId}
        onChange={setAssetId}
      />
      {needsImage && (
        <Select
          size="xs"
          label="Image on the terrain"
          placeholder="Pick an image"
          data={options(['imagery'])}
          value={imageId}
          onChange={setImageId}
        />
      )}
      <Group gap="xs" align="flex-end" wrap="nowrap">
        <Select
          size="xs"
          flex={1}
          label="Area"
          placeholder="Draw one, or add a layer with one area"
          data={areas.map(({ value, label }) => ({ value, label }))}
          value={area?.value ?? null}
          onChange={setAreaValue}
        />
        <Button
          size="xs"
          variant={drawing ? 'light' : 'default'}
          color="violet"
          leftSection={<IconPolygon size={14} />}
          onClick={() => setDrawMode(drawing ? null : 'polygon')}
        >
          {drawing ? 'Stop' : 'Draw'}
        </Button>
      </Group>
      {drawing && (
        <Text size="xs" c="dimmed">
          Click the corners on the map. A double-click ends the area.
        </Text>
      )}
      <Select
        size="xs"
        label="File"
        data={FORMATS}
        value={format}
        onChange={(value) => setFormat(value as CutFormat)}
        allowDeselect={false}
      />
      <Button
        size="xs"
        color="violet"
        loading={starting}
        disabled={!asset || !area || (needsImage && !imageId)}
        onClick={() => void start()}
      >
        Cut out
      </Button>
      {error && (
        <Text size="xs" c="red" role="alert">
          {error}
        </Text>
      )}
      <ScrollArea style={{ minHeight: 0 }}>
        <Stack gap={4}>
          {cuts.map((cut) => (
            <Group
              key={cut.id}
              gap={4}
              p="xs"
              wrap="nowrap"
              data-testid={`cut-${cut.id}`}
              style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }}
            >
              <Stack gap={0} flex={1} style={{ minWidth: 0 }}>
                <Text size="xs" c="white" truncate title={cut.name}>
                  {cut.name}
                </Text>
                <Text size="xs" c={cut.status === 'ERROR' ? 'red' : 'dimmed'}>
                  {cutState(cut)}
                </Text>
              </Stack>
              {cut.status === 'COMPLETE' && (
                <ActionIcon
                  size="sm"
                  variant="subtle"
                  color="violet"
                  title={`Download ${cut.name}`}
                  aria-label={`Download ${cut.name}`}
                  onClick={() => void attempt(() => downloadCut(cut))}
                >
                  <IconDownload size={14} />
                </ActionIcon>
              )}
              <ActionIcon
                size="sm"
                variant="subtle"
                color="red"
                title={`Delete ${cut.name}`}
                aria-label={`Delete ${cut.name}`}
                onClick={() =>
                  void attempt(async () => {
                    await deleteCut(cut.id);
                    await refreshCuts();
                  })
                }
              >
                <IconTrash size={14} />
              </ActionIcon>
            </Group>
          ))}
        </Stack>
      </ScrollArea>
    </Stack>
  );
}
