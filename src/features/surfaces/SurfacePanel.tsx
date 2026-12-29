import { Box, Button, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconGrain, IconPlayerPlay } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { PanelEmptyState } from '../../components/PanelStates';
import { useGeoJsonSources } from '../../lib/geojsonSources';
import { useColumnLabels } from '../../store/datasetSchemas';
import { readAccount } from '../auth/accountApi';
import { useAccountDialogStore } from '../auth/accountDialog';
import { useAuthStore } from '../auth/store';
import { startSurface, type SurfaceMethod } from '../rasterTools/rasterOps';
import { RunStatus } from '../rasterTools/RunStatus';
import { followRun, useRasterOpRunStore } from '../rasterTools/runStore';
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
  const [isViewer, setIsViewer] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [column, setColumn] = useState<string | null>(null);
  const [method, setMethod] = useState<SurfaceMethod>('kriging');
  const [cellSize, setCellSize] = useState<number | string>('');
  const [name, setName] = useState('');
  const run = useRasterOpRunStore((state) => state.run);
  const isRunning = run?.phase === 'starting' || run?.phase === 'running';

  useEffect(() => {
    readAccount()
      .then(({ role }) => setIsViewer(role === 'viewer'))
      .catch((failure: Error) => setProblem(failure.message));
  }, []);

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
  const missingText = isViewer ? 'Your account can only view. To make surfaces it needs the editor role.' : missing();

  const start = () => {
    if (!values) return;
    void followRun(() =>
      startSurface({
        points: values.points,
        method,
        ...(cellSize === '' ? {} : { cell_size: Number(cellSize) }),
        name: name.trim() || placeholder,
      }),
    );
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
        {SURFACE_METHODS[method].description}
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
      {problem && (
        <Text size="xs" c="red" role="alert">
          {problem}
        </Text>
      )}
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
  const isSignedIn = useAuthStore((state) => state.token !== null);
  return (
    <PanelCard width={340} maxHeight="calc(100vh - 120px)" testId="surface-panel">
      <PanelHeader icon={<IconGrain size={16} />} title="Surface from points" onClose={onClose} />
      {isSignedIn ? (
        <Box flex={1} style={{ overflowY: 'auto' }}>
          <SurfaceForm />
        </Box>
      ) : (
        <PanelEmptyState
          message="Surfaces need an account. The results are stored in it."
          actionLabel="Sign in"
          onAction={() => useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login' })}
        />
      )}
    </PanelCard>
  );
}
