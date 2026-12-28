import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Button, Group, NumberInput, Paper, Select, Stack, Text, TextInput } from '@mantine/core';
import type { DatasetRecord } from '../../lib/branchFeatures';
import { type GeoJsonSource, useGeoJsonSources } from '../../lib/geojsonSources';
import { useAction } from '../../plugins/survey/useAction';
import { useProjectsStore } from '../../projects/projectsStore';
import { canEdit } from '../../projects/types';
import { useAgentLayerStore } from '../../store/agentLayers';
import { useAuthStore } from '../auth/store';
import { DEFAULT_JOIN_METERS, linesOf } from './joinLines';
import { fetchLineDatasets, type SavedLinesOptions, type SaveProgress } from './savedLines';

export interface NewLines {
  layer: GeoJsonSource;
  joinMeters: number;
  options: SavedLinesOptions;
}

interface SavedLinesSelectProps {
  /** "network" or "roads" */
  noun: string;
  selectLabel: string;
  datasetId: string | null;
  onOpen: (dataset: DatasetRecord) => Promise<void>;
  onSave: (lines: NewLines) => Promise<DatasetRecord>;
  onLayerChange?: (layer: GeoJsonSource | null) => void;
  /** fields of the form that only this kind of line has */
  children?: ReactNode;
}

const hasLines = ({ geojson }: GeoJsonSource) =>
  geojson.features.some(({ geometry }) => linesOf(geometry).length > 0);

export function SavedLinesSelect({
  noun,
  selectLabel,
  datasetId,
  onOpen,
  onSave,
  onLayerChange,
  children,
}: SavedLinesSelectProps) {
  const isLoggedIn = useAuthStore(({ loggedIn }) => loggedIn);
  const project = useProjectsStore(
    ({ items, activeProjectId }) => items.find(({ id }) => id === activeProjectId) ?? null,
  );
  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const { failure: listFailure, run: runList } = useAction();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [layerId, setLayerId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [joinMeters, setJoinMeters] = useState<number | string>(DEFAULT_JOIN_METERS);
  const [progress, setProgress] = useState<SaveProgress | null>(null);
  const { isBusy, failure, run } = useAction();
  const lineLayers = useGeoJsonSources().filter(hasLines);
  const layer = lineLayers.find(({ id }) => id === layerId) ?? null;

  const listDatasets = useCallback(
    () => runList(async () => setDatasets(await fetchLineDatasets())),
    [runList],
  );
  useEffect(() => void listDatasets(), [listDatasets]);

  const chooseLayer = (id: string | null) => {
    const chosen = lineLayers.find((candidate) => candidate.id === id) ?? null;
    setLayerId(id);
    setName(chosen ? `${chosen.name} ${noun}` : '');
    onLayerChange?.(chosen);
  };

  const save = (from: GeoJsonSource) =>
    run(async () => {
      try {
        const dataset = await onSave({
          layer: from,
          joinMeters: Number(joinMeters),
          options: {
            name: name.trim(),
            projectId: project && canEdit(project.role) ? project.id : null,
            attribution: useAgentLayerStore.getState().layers.find(({ id }) => id === from.id)?.attribution,
            onProgress: setProgress,
          },
        });
        setIsFormOpen(false);
        await listDatasets();
        await onOpen(dataset);
      } finally {
        setProgress(null);
      }
    });

  return (
    <>
      <Select
        size="xs"
        label={selectLabel}
        placeholder={datasets.length > 0 ? 'Pick a dataset' : `No saved lines, make ${noun} from a layer`}
        data={datasets.map((dataset) => ({ value: dataset.id, label: dataset.name }))}
        value={datasetId}
        onDropdownOpen={() => void listDatasets()}
        onChange={(id) => {
          const dataset = datasets.find((candidate) => candidate.id === id);
          if (dataset) void run(() => onOpen(dataset));
        }}
        searchable
        disabled={isBusy}
      />
      {listFailure}
      <Button size="xs" variant="subtle" onClick={() => setIsFormOpen(!isFormOpen)}>
        {`New ${noun} from a layer`}
      </Button>
      {isFormOpen && !isLoggedIn && (
        <Text size="xs" c="dimmed">
          Sign in to save lines.
        </Text>
      )}
      {isFormOpen && isLoggedIn && (
        <Paper withBorder p="xs">
          <Stack gap="xs">
            <Select
              size="xs"
              label="Line layer"
              placeholder={lineLayers.length > 0 ? 'Pick a line layer' : 'Import or draw lines first'}
              data={lineLayers.map((source) => ({ value: source.id, label: source.name }))}
              value={layerId}
              onChange={chooseLayer}
            />
            <TextInput
              size="xs"
              label="Name"
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
            <NumberInput
              size="xs"
              label="Join line ends closer than (m)"
              description="A line end on another line is joined to it. Lines that only cross are not joined."
              min={0.01}
              value={joinMeters}
              onChange={setJoinMeters}
            />
            {children}
            <Text size="xs" c="dimmed">
              {project && canEdit(project.role)
                ? `Everyone in ${project.name} can read it.`
                : 'Only you can read it.'}
            </Text>
            <Group gap="xs">
              <Button
                size="xs"
                loading={isBusy}
                disabled={!layer || name.trim() === '' || !(Number(joinMeters) > 0)}
                onClick={() => layer && void save(layer)}
              >
                {`Save ${noun}`}
              </Button>
              {progress && (
                <Text size="xs" c="dimmed">
                  {`${progress.saved} of ${progress.total}`}
                </Text>
              )}
            </Group>
          </Stack>
        </Paper>
      )}
      {failure}
    </>
  );
}
