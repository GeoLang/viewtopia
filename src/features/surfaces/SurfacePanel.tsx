import { Box, Button, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconGrain, IconPlayerPlay } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { useGeoJsonSources } from '../../lib/geojsonSources';
import { useColumnLabels } from '../../store/datasetSchemas';
import type { SurfaceMethod } from '../rasterTools/rasterOps';
import { RunStatus } from '../rasterTools/RunStatus';
import { useRasterOpRunStore } from '../rasterTools/runStore';
import { limitsText } from './browser/browserLimits';
import { followSurface } from './browser/surfaceRun';
import {
  LONGEST_NAME,
  SURFACE_METHODS,
  columnPoints,
  numberColumns,
  suggestedName,
  withoutNumberText,
} from './surface';

const METHOD_OPTIONS = Object.entries(SURFACE_METHODS).map(([value, { title }]) => ({ value, label: title }));

function SurfaceForm() {
  const sources = useGeoJsonSources();
  const { columnLabel, columnOptions } = useColumnLabels();
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [column, setColumn] = useState<string | null>(null);
  const [method, setMethod] = useState<SurfaceMethod>('kriging');
  const [cellSize, setCellSize] = useState<number | string>('');
  const [name, setName] = useState('');
  const run = useRasterOpRunStore((state) => state.run);
  const isRunning = run !== null && ['starting', 'running', 'computing'].includes(run.phase);

  const source = sources.find(({ id }) => id === sourceId);
  const geojson = source?.geojson;
  const columns = useMemo(() => (geojson ? numberColumns(geojson) : []), [geojson]);
  const values = useMemo(() => (geojson && column ? columnPoints(geojson, column) : null), [geojson, column]);
  const leftOutText = values && withoutNumberText(values);
  const placeholder = source && column ? suggestedName(method, columnLabel(column), source.name) : '';

  const missing = () => {
    if (sources.length === 0) return 'Add a layer of points to the map first.';
    if (!source) return 'Pick a layer.';
    if (columns.length === 0) return 'This layer has no points with a number.';
    if (!column) return 'Pick a column.';
    if (cellSize !== '' && !(Number(cellSize) > 0)) return 'The cell size has to be above 0.';
    return null;
  };
  const missingText = missing();

  const start = () => {
    if (!values) return;
    void followSurface({
      points: values.points,
      method,
      ...(cellSize === '' ? {} : { cell_size: Number(cellSize) }),
      name: name.trim() || placeholder,
    });
  };

  return (
    <Stack gap="xs">
      <Select
        size="xs"
        label="Layer with points"
        placeholder="Pick a layer"
        allowDeselect={false}
        data={sources.map(({ id, name: label }) => ({ value: id, label }))}
        value={sourceId}
        onChange={(chosen) => {
          setSourceId(chosen);
          setColumn(null);
        }}
      />
      <Select
        size="xs"
        label="Column with the values"
        placeholder="Pick a column"
        searchable
        allowDeselect={false}
        disabled={columns.length === 0}
        data={columnOptions(columns)}
        value={column}
        onChange={setColumn}
      />
      {leftOutText && (
        <Text size="xs" c="yellow" data-testid="surface-left-out">
          {leftOutText}
        </Text>
      )}
      <Select
        size="xs"
        label="Method"
        allowDeselect={false}
        data={METHOD_OPTIONS}
        value={method}
        onChange={(chosen) => setMethod(chosen as SurfaceMethod)}
      />
      <Text size="xs" c="dimmed">
        {SURFACE_METHODS[method].description} {limitsText(method)}
      </Text>
      <NumberInput
        size="xs"
        label="Cell size, m"
        placeholder="About 500 cells across"
        clampBehavior="none"
        min={0}
        value={cellSize}
        onChange={setCellSize}
      />
      <TextInput
        size="xs"
        label="Name of the result"
        placeholder={placeholder}
        maxLength={LONGEST_NAME}
        value={name}
        onChange={(event) => setName(event.currentTarget.value)}
      />
      {missingText && (
        <Text size="xs" c="dimmed" data-testid="surface-missing">
          {missingText}
        </Text>
      )}
      <Button
        size="xs"
        color="violet"
        leftSection={<IconPlayerPlay size={14} />}
        disabled={missingText !== null || isRunning}
        onClick={start}
      >
        Make the surface
      </Button>
      <RunStatus onCellSize={setCellSize} />
    </Stack>
  );
}

export function SurfacePanel({ onClose }: { onClose: () => void }) {
  return (
    <PanelCard width={340} maxHeight="calc(100vh - 120px)" testId="surface-panel">
      <PanelHeader icon={<IconGrain size={16} />} title="Surface from points" onClose={onClose} />
      <Box flex={1} style={{ overflowY: 'auto' }}>
        <SurfaceForm />
      </Box>
    </PanelCard>
  );
}
