import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Text,
  Stack,
  Group,
  Button,
  Select,
  ScrollArea,
  Badge,
  Tabs,
  TextInput,
} from '@mantine/core';
import {
  IconDatabaseEdit,
  IconMap,
  IconRefresh,
  IconCloudUpload,
  IconPencil,
  IconVectorTriangle,
} from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../PanelCard';
import { useDrawStore, drawnFeatureGeometry, type DrawMode } from '../../store/draw';
import {
  BRANCH_TRUNCATED_NOTE,
  branchFeatureCollection,
  branchLayerId,
  fetchBranches,
  fetchBranchDataset,
  fetchBranchFeature,
  fetchBranchFeatures,
  fetchDatasets,
  type BranchFeature,
  type NamedRecord,
} from '../../lib/branchFeatures';
import { addGeoJsonLayer } from '../../lib/mapLayers';
import { DatasetCheck } from '../../features/datasetCheck/DatasetCheck';
import { featureLabel } from '../../features/datasetCheck/places';
import {
  getSyncState,
  onFeatureCommitted,
  onSyncStateChange,
  queueFeatureUpdate,
  syncNow,
} from '../../offline/sync';
import type { FeatureVersion } from '../../offline/conflicts';
import { canonicalJson } from '../../projects/mergeProjectMaps';
import {
  PropertyRows,
  rowsFromProperties,
  rowsToTypedProperties,
  type PropertyRow,
} from './PropertyRows';

const PANEL_COLOR = 'teal';
const MAX_LISTED_FEATURES = 500;
const LAYER_STYLE = { color: '#20c997', opacity: 0.5, lineWidth: 2, filled: true, stroked: true };

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function asVersion(feature: BranchFeature): FeatureVersion {
  return {
    id: feature.id,
    properties: feature.properties,
    geometry: feature.geometry ?? undefined,
  };
}

function redrawModeFor(geometry: GeoJSON.Geometry): DrawMode {
  switch (geometry.type) {
    case 'Point':
    case 'MultiPoint':
      return 'point';
    case 'LineString':
    case 'MultiLineString':
      return 'line';
    case 'GeometryCollection': {
      const first = geometry.geometries[0];
      return first ? redrawModeFor(first) : 'polygon';
    }
    default:
      return 'polygon';
  }
}

/** A single shape replacing a multi geometry keeps the multi type. */
function matchGeometryFamily(
  drawn: GeoJSON.Geometry,
  previous: GeoJSON.Geometry,
): GeoJSON.Geometry {
  if (previous.type === 'GeometryCollection') {
    return { type: 'GeometryCollection', geometries: [drawn] };
  }
  if (previous.type === 'MultiPoint' && drawn.type === 'Point') {
    return { type: 'MultiPoint', coordinates: [drawn.coordinates] };
  }
  if (previous.type === 'MultiLineString' && drawn.type === 'LineString') {
    return { type: 'MultiLineString', coordinates: [drawn.coordinates] };
  }
  if (previous.type === 'MultiPolygon' && drawn.type === 'Polygon') {
    return { type: 'MultiPolygon', coordinates: [drawn.coordinates] };
  }
  return drawn;
}

export function DatasetEditorPanel({ onClose }: { onClose: () => void }) {
  const [datasets, setDatasets] = useState<NamedRecord[]>([]);
  const [datasetId, setDatasetId] = useState<string | null>(null);
  const [branches, setBranches] = useState<NamedRecord[]>([]);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [features, setFeatures] = useState<BranchFeature[]>([]);
  const [isTruncated, setIsTruncated] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const loadingBranch = useRef<string | null>(null);
  const [filter, setFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rows, setRows] = useState<PropertyRow[]>([]);
  /** the selected feature as the branch held it, the merge's ancestor */
  const mergeBase = useRef<FeatureVersion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [syncStatus, setSyncStatus] = useState('idle');
  /** true while the Draw machinery is capturing a replacement geometry */
  const [redrawing, setRedrawing] = useState(false);
  /** drawn-features count when the capture started */
  const redrawBaseline = useRef(0);
  /** unmount must clear the draw mode only when this panel set it */
  const redrawingRef = useRef(false);
  /** true while the map is showing this feature's vertices as drag handles */
  const [editingVertices, setEditingVertices] = useState(false);
  const editingVerticesRef = useRef(false);

  const dataset = datasets.find((d) => d.id === datasetId) ?? null;
  const selected = features.find((f) => f.id === selectedId) ?? null;
  const matchingFeatures = features.filter((f) =>
    featureLabel(f).toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const listedFeatures = matchingFeatures.slice(0, MAX_LISTED_FEATURES);

  const stopRedraw = useCallback(() => {
    if (!redrawingRef.current) return;
    redrawingRef.current = false;
    useDrawStore.getState().setMode(null);
    setRedrawing(false);
  }, []);

  const stopVertexEdit = useCallback(() => {
    if (!editingVerticesRef.current) return;
    editingVerticesRef.current = false;
    useDrawStore.getState().stopVertexEdit();
    setEditingVertices(false);
  }, []);

  const stopEditing = useCallback(() => {
    stopRedraw();
    stopVertexEdit();
  }, [stopRedraw, stopVertexEdit]);

  useEffect(() => stopEditing, [stopEditing]);

  useEffect(() => onSyncStateChange((state) => {
    setPending(state.pendingCount);
    setSyncStatus(state.status);
  }), []);

  useEffect(() => {
    fetchDatasets().then(setDatasets).catch((err) => setError(message(err)));
  }, []);

  useEffect(() => {
    if (!datasetId) return;
    setBranchId(null);
    fetchBranches(datasetId)
      .then((found) => {
        setBranches(found);
        setBranchId(found.find((b) => b.name === 'main')?.id ?? found[0]?.id ?? null);
      })
      .catch((err) => setError(message(err)));
  }, [datasetId]);

  const loadFeatures = useCallback(async (branch: string) => {
    stopEditing();
    setError(null);
    setSelectedId(null);
    setRows([]);
    mergeBase.current = null;
    setFeatures([]);
    setIsTruncated(false);
    setFilter('');
    setIsLoading(true);
    loadingBranch.current = branch;
    const isStillPicked = () => loadingBranch.current === branch;
    try {
      const loaded = await fetchBranchFeatures(branch);
      if (!isStillPicked()) return;
      setFeatures(loaded.features);
      setIsTruncated(loaded.isTruncated);
    } catch (err) {
      if (isStillPicked()) setError(message(err));
    } finally {
      if (isStillPicked()) setIsLoading(false);
    }
  }, [stopEditing]);

  useEffect(() => {
    if (branchId) void loadFeatures(branchId);
  }, [branchId, loadFeatures]);

  function select(feature: BranchFeature) {
    stopEditing();
    setSelectedId(feature.id);
    setRows(rowsFromProperties(feature.properties));
    mergeBase.current = asVersion(feature);
  }

  function edit(next: PropertyRow[]) {
    setRows(next);
    if (!branchId || !selected) return;
    const properties = rowsToTypedProperties(next);
    setFeatures(features.map((f) => (f.id === selected.id ? { ...f, properties } : f)));
    void queueFeatureUpdate(
      branchId,
      { ...asVersion(selected), properties },
      mergeBase.current,
    );
  }

  function startRedraw() {
    if (!selected?.geometry) return;
    stopVertexEdit();
    redrawBaseline.current = useDrawStore.getState().features.length;
    redrawingRef.current = true;
    useDrawStore.getState().setMode(redrawModeFor(selected.geometry));
    setRedrawing(true);
  }

  function startVertexEditing() {
    if (!selected?.geometry) return;
    stopRedraw();
    editingVerticesRef.current = true;
    useDrawStore.getState().startVertexEdit(selected.geometry);
    setEditingVertices(true);
  }

  const saveGeometry = useCallback(
    (geometry: GeoJSON.Geometry) => {
      if (!branchId || !selected) return;
      setFeatures((current) =>
        current.map((f) => (f.id === selected.id ? { ...f, geometry } : f)),
      );
      void queueFeatureUpdate(branchId, { ...asVersion(selected), geometry }, mergeBase.current);
    },
    [branchId, selected],
  );

  const applyRedraw = useCallback(
    (drawn: GeoJSON.Geometry) => {
      if (!selected?.geometry) return;
      saveGeometry(matchGeometryFamily(drawn, selected.geometry));
    },
    [selected, saveGeometry],
  );

  // take the shape the Draw machinery finishes as the replacement geometry
  useEffect(() => {
    if (!redrawing) return;
    const unsubscribe = useDrawStore.subscribe((state) => {
      if (state.features.length <= redrawBaseline.current) return;
      const drawn = state.features[state.features.length - 1];
      queueMicrotask(() => {
        useDrawStore.getState().removeFeature(drawn.id);
        stopRedraw();
        applyRedraw(drawnFeatureGeometry(drawn));
      });
    });
    return unsubscribe;
  }, [redrawing, applyRedraw, stopRedraw]);

  // every released drag is one saved geometry
  useEffect(() => {
    if (!editingVertices) return;
    return useDrawStore.subscribe((state, previous) => {
      const geometry = state.vertexEdit?.geometry;
      if (!geometry || geometry === previous.vertexEdit?.geometry) return;
      saveGeometry(geometry);
    });
  }, [editingVertices, saveGeometry]);

  useEffect(
    () =>
      onFeatureCommitted((committedBranchId, committed) => {
        if (committedBranchId !== branchId) return;
        if (committed.id === selectedId) mergeBase.current = committed;

        const shown = features.find((f) => f.id === committed.id);
        if (!shown || canonicalJson(asVersion(shown)) === canonicalJson(committed)) return;
        const { id, properties, geometry = null } = committed;
        setFeatures((current) => current.map((f) => (f.id === id ? { id, properties, geometry } : f)));
        if (id !== selectedId) return;
        stopEditing();
        setRows(rowsFromProperties(properties));
      }),
    [branchId, features, selectedId, stopEditing],
  );

  /**
   * Commit the queue, then take the branch's answer as the new ancestor, or the
   * next edit would conflict with the value this browser just wrote.
   */
  async function commit() {
    await syncNow();
    if (!branchId || !selected || getSyncState().conflicts.length > 0) return;
    const fresh = await fetchBranchFeature(branchId, selected.id);
    if (!fresh) return;
    setFeatures((current) => current.map((f) => (f.id === fresh.id ? fresh : f)));
    setRows(rowsFromProperties(fresh.properties));
    mergeBase.current = asVersion(fresh);
  }

  async function showOnMap() {
    if (!branchId) return;
    const collection = branchFeatureCollection(features);
    if (collection.features.length === 0) {
      setError('no feature on this branch has a geometry ViewTopia can draw');
      return;
    }
    try {
      const source = await fetchBranchDataset(branchId);
      addGeoJsonLayer(branchLayerId(branchId), collection, { ...LAYER_STYLE, ...source });
    } catch (err) {
      setError(message(err));
    }
  }

  return (
    <PanelCard width={340}>
      <PanelHeader
        icon={<IconDatabaseEdit size={16} />}
        title="Dataset Editor"
        onClose={onClose}
        badge={
          <Badge size="xs" variant="light" color={PANEL_COLOR}>
            {features.length}
          </Badge>
        }
      />

      <Stack gap="xs">
        <Select
          size="xs"
          label="Dataset"
          placeholder={datasets.length ? 'Pick a dataset' : 'No datasets available'}
          data={datasets.map((d) => ({ value: d.id, label: d.name }))}
          value={datasetId}
          onChange={setDatasetId}
        />
        <Select
          size="xs"
          label="Branch"
          placeholder="Pick a branch"
          data={branches.map((b) => ({ value: b.id, label: b.name }))}
          value={branchId}
          onChange={setBranchId}
          disabled={branches.length === 0}
        />

        {error && (
          <Text size="xs" c="red">
            {error}
          </Text>
        )}

        {branchId && features.length === 0 && !error && (
          <Text size="xs" c="dimmed">
            {isLoading ? 'Loading features.' : 'This branch has no features.'}
          </Text>
        )}

        {isTruncated && (
          <Text size="xs" c="yellow">
            {BRANCH_TRUNCATED_NOTE}
          </Text>
        )}

        <Tabs defaultValue="edit">
          <Tabs.List grow mb="xs">
            <Tabs.Tab value="edit">Edit</Tabs.Tab>
            <Tabs.Tab value="check">Check</Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="edit">
            <Stack gap="xs">
              {features.length > MAX_LISTED_FEATURES && (
                <TextInput
                  size="xs"
                  placeholder="Filter by name"
                  data-testid="dataset-editor-filter"
                  value={filter}
                  onChange={(event) => setFilter(event.currentTarget.value)}
                />
              )}

              {matchingFeatures.length > MAX_LISTED_FEATURES && (
                <Text size="xs" c="dimmed">
                  Showing {MAX_LISTED_FEATURES} of {matchingFeatures.length}. Filter to reach the rest.
                </Text>
              )}

              {features.length > 0 && (
                <ScrollArea.Autosize mah={140}>
                  <Stack gap={2}>
                    {listedFeatures.map((f) => (
                      <Group
                        key={f.id}
                        data-testid="dataset-editor-feature"
                        px={6}
                        py={2}
                        style={{
                          borderRadius: 4,
                          cursor: 'pointer',
                          background: f.id === selectedId ? 'var(--mantine-color-dark-6)' : 'transparent',
                        }}
                        onClick={() => select(f)}
                      >
                        <Text size="xs" c={f.id === selectedId ? PANEL_COLOR : 'gray.4'}>
                          {featureLabel(f)}
                        </Text>
                      </Group>
                    ))}
                  </Stack>
                </ScrollArea.Autosize>
              )}

              {selected && (
                <>
                  <Text size="xs" c="dimmed">
                    Properties
                  </Text>
                  <ScrollArea.Autosize mah={200}>
                    <PropertyRows rows={rows} onChange={edit} color={PANEL_COLOR} />
                  </ScrollArea.Autosize>
                  {redrawing && (
                    <>
                      <Text size="xs" c="green">
                        Draw the replacement on the map. A line or polygon finishes on
                        double-click.
                      </Text>
                      <Button size="xs" variant="subtle" color="gray" onClick={stopRedraw}>
                        Cancel redraw
                      </Button>
                    </>
                  )}
                  {editingVertices && (
                    <>
                      <Text size="xs" c="green">
                        Drag a handle on the map. Each vertex is saved when you let go.
                      </Text>
                      <Button
                        size="xs"
                        variant="subtle"
                        color="gray"
                        data-testid="dataset-editor-vertices-done"
                        onClick={stopVertexEdit}
                      >
                        Done
                      </Button>
                    </>
                  )}
                  {!redrawing && !editingVertices && (
                    <Group gap={4} grow>
                      <Button
                        size="xs"
                        variant="light"
                        color={PANEL_COLOR}
                        data-testid="dataset-editor-redraw"
                        leftSection={<IconPencil size={12} />}
                        disabled={!selected.geometry}
                        onClick={startRedraw}
                      >
                        Redraw geometry
                      </Button>
                      <Button
                        size="xs"
                        variant="light"
                        color={PANEL_COLOR}
                        data-testid="dataset-editor-edit-vertices"
                        leftSection={<IconVectorTriangle size={12} />}
                        disabled={!selected.geometry}
                        onClick={startVertexEditing}
                      >
                        Edit vertices
                      </Button>
                    </Group>
                  )}
                </>
              )}

              <Group gap={4} grow>
                <Button
                  size="xs"
                  variant="light"
                  color={PANEL_COLOR}
                  leftSection={<IconMap size={12} />}
                  disabled={features.length === 0}
                  onClick={showOnMap}
                >
                  Show on map
                </Button>
                <Button
                  size="xs"
                  variant="subtle"
                  color="gray"
                  leftSection={<IconRefresh size={12} />}
                  disabled={!branchId}
                  onClick={() => branchId && void loadFeatures(branchId)}
                >
                  Reload
                </Button>
              </Group>

              <Button
                size="xs"
                variant="light"
                color={PANEL_COLOR}
                data-testid="dataset-editor-commit"
                leftSection={<IconCloudUpload size={12} />}
                disabled={pending === 0}
                onClick={() => void commit()}
              >
                {pending === 0 ? `Nothing to commit (${syncStatus})` : `Commit ${pending} edit(s)`}
              </Button>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="check">
            {dataset && branchId ? (
              <DatasetCheck
                dataset={dataset}
                datasets={datasets}
                branchId={branchId}
                features={features}
                isTruncated={isTruncated}
                hasUncommittedEdits={pending > 0}
                onBranchWritten={() => void loadFeatures(branchId)}
              />
            ) : (
              <Text size="xs" c="dimmed">
                Pick a dataset to check.
              </Text>
            )}
          </Tabs.Panel>
        </Tabs>
      </Stack>
    </PanelCard>
  );
}
