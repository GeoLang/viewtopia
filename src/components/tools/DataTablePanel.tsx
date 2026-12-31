import { useEffect, useMemo, useState } from 'react';
import {
  Paper,
  Text,
  Group,
  ActionIcon,
  Button,
  Table,
  ScrollArea,
  TextInput,
  Badge,
  Select,
} from '@mantine/core';
import {
  IconTable,
  IconX,
  IconSearch,
  IconSortAscending,
  IconSortDescending,
} from '@tabler/icons-react';
import { BESIDE_MAP_CARD } from '../PanelCard';
import { useAttributeLayers, type AttributeRow } from '../../lib/attributeLayers';
import {
  attributeColumns,
  featuresWithField,
  nextSort,
  sortRows,
  type SortState,
} from '../../features/attributes/attributes';
import {
  evaluateFields,
  joinLayers,
  type VirtualField,
} from '../../features/attributes/expressions';
import { completeFeatures } from '../../features/featureDisplay/featureFilter';
import { useVirtualFieldStore } from '../../features/attributes/virtualFields';
import {
  FieldsSection,
  JoinSection,
  StatsSection,
} from '../../features/attributes/AttributeTools';
import { DownloadLayerMenu } from '../../features/attributes/DownloadLayerMenu';
import { RasterColumnsSection } from '../../features/rasterValues/RasterColumnsSection';
import { AGENT_LAYER_SOURCE_PREFIX, agentLayerId } from '../../store/agentLayerNames';
import { useAgentLayerStore } from '../../store/agentLayers';
import { useColumnLabels } from '../../store/datasetSchemas';
import { useGeoJsonSources } from '../../lib/geojsonSources';
import { HAS_SERVER } from '../../lib/deployment';
import { randomUuid } from '../../lib/randomUuid';

const MAX_ROWS = 500;
const NO_FIELDS: VirtualField[] = [];

type Tool = 'fields' | 'join' | 'stats' | 'rasters';

const TOOL_LABELS: Record<Tool, string> = {
  fields: 'Fields',
  join: 'Join',
  rasters: 'Rasters',
  stats: 'Stats',
};

const AVAILABLE_TABLE_TOOLS = (Object.keys(TOOL_LABELS) as Tool[]).filter((tool) => HAS_SERVER || tool !== 'rasters');

/** A right-hand column name that collides gets this in front of it. */
function joinPrefix(name: string): string {
  return `${name.replace(/\.[a-z0-9]+$/i, '').replace(/[^a-zA-Z0-9]+/g, '_')}_`;
}

export function DataTablePanel({ onClose }: { onClose: () => void }) {
  const layers = useAttributeLayers();
  const agentLayers = useAgentLayerStore((s) => s.layers);
  const sources = useGeoJsonSources();
  const allVirtualFields = useVirtualFieldStore((s) => s.fields);
  const addVirtualField = useVirtualFieldStore((s) => s.addField);
  const removeVirtualField = useVirtualFieldStore((s) => s.removeField);
  const { columnLabel } = useColumnLabels();

  const [filter, setFilter] = useState('');
  const [selectedLayer, setSelectedLayer] = useState<string | null>(null);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [sort, setSort] = useState<SortState | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const [virtualValues, setVirtualValues] = useState<Record<string, unknown[]>>({});
  const [evalError, setEvalError] = useState<string | null>(null);

  const storeLayerNames = new Map(agentLayers.map(({ id, name }) => [id, name]));
  const layerOptions = layers.map((l) => ({
    value: l.key,
    label: `${storeLayerNames.get(agentLayerId(l.name) ?? '') ?? l.name} (${l.count})`,
  }));

  const layer = layers.find((l) => l.key === selectedLayer);
  const layerKey = layer?.name ?? null;
  const layerId = layerKey ? agentLayerId(layerKey) : null;
  const storeLayer = layerId ? agentLayers.find((l) => l.id === layerId) : undefined;
  const virtualFields = (layerKey && allVirtualFields[layerKey]) || NO_FIELDS;
  const isVirtual = (column: string) => virtualFields.some((f) => f.name === column);

  const { columns, rows } = useMemo((): { columns: string[]; rows: AttributeRow[] } => {
    if (!layer) return { columns: [], rows: [] };
    const rows = layer.rows();
    const columns = attributeColumns(rows.map((r) => r.attributes));
    if (columns.length > 0 || rows.length === 0) return { columns, rows };
    return {
      columns: ['name'],
      rows: rows.map((row) => ({ ...row, attributes: { name: row.name } })),
    };
  }, [layer]);

  useEffect(() => {
    if (virtualFields.length === 0) {
      setVirtualValues((current) => (Object.keys(current).length === 0 ? current : {}));
      setEvalError(null);
      return;
    }
    let cancelled = false;
    evaluateFields(
      rows.map((r) => r.attributes),
      virtualFields,
    )
      .then((values) => {
        if (cancelled) return;
        setVirtualValues(values);
        setEvalError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setVirtualValues({});
        setEvalError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [rows, virtualFields]);

  const viewRows = useMemo(() => {
    if (virtualFields.length === 0) return rows;
    return rows.map((row, i) => ({
      ...row,
      attributes: {
        ...row.attributes,
        ...Object.fromEntries(virtualFields.map((f) => [f.name, virtualValues[f.name]?.[i]])),
      },
    }));
  }, [rows, virtualFields, virtualValues]);

  const allColumns = [...columns, ...virtualFields.map((f) => f.name)];

  const filteredRows = filter
    ? viewRows.filter((r) =>
        Object.values(r.attributes).some(
          (v) => v != null && String(v).toLowerCase().includes(filter.toLowerCase()),
        ),
      )
    : viewRows;

  // sorted before the cap, so the cap shows the true top rows
  const sortedRows = sortRows(filteredRows, (r) => r.attributes[sort?.column ?? ''], sort);
  const shownRows = sortedRows.slice(0, MAX_ROWS);

  const selectRow = (row: AttributeRow) => {
    setSelectedRowId(row.id);
    row.flyTo();
  };

  async function calculateField(field: VirtualField): Promise<string> {
    if (!storeLayer) throw new Error('this layer is not one the viewer owns');
    const complete = completeFeatures(storeLayer);
    const values = await evaluateFields(
      complete.features.map((f) => ({ ...f.properties })),
      [field],
    );
    useAgentLayerStore
      .getState()
      .setLayerFeatures(storeLayer.id, featuresWithField(complete, field.name, values[field.name]));
    return `${field.name} added to ${storeLayer.name} (${complete.features.length} features)`;
  }

  async function join(sourceId: string, leftKey: string, rightKey: string): Promise<string> {
    const right = sources.find((s) => s.id === sourceId);
    if (!storeLayer || !right) throw new Error('pick a layer to join');
    const geojson = await joinLayers({
      left: storeLayer.geojson,
      right: right.geojson,
      leftKey,
      rightKey,
      prefix: joinPrefix(right.name),
    });
    const name = `${storeLayer.name} + ${right.name}`;
    useAgentLayerStore.getState().addLayer(
      { id: `join-${randomUuid()}`, name, color: storeLayer.color, geojson },
      false,
    );
    return `${name}: ${geojson.features.length} features`;
  }

  return (
    <Paper
      shadow="xl"
      radius="md"
      p="sm"
      style={{
        position: 'absolute',
        bottom: 16,
        left: BESIDE_MAP_CARD,
        right: 16,
        maxHeight: tool ? '60vh' : '40vh',
        background: 'var(--mantine-color-dark-7)',
        border: '1px solid var(--mantine-color-dark-5)',
        zIndex: 300,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Group justify="space-between" mb="xs">
        <Group gap="xs">
          <IconTable size={16} style={{ color: 'var(--mantine-color-violet-4)' }} />
          <Text size="sm" fw={600} c="white">
            Attribute Table
          </Text>
          {rows.length > 0 && (
            <Badge size="xs" variant="light" color="violet">
              {filteredRows.length}/{rows.length}
            </Badge>
          )}
        </Group>
        <Group gap="xs">
          {AVAILABLE_TABLE_TOOLS.map((name) => (
            <Button
              key={name}
              size="xs"
              variant={tool === name ? 'filled' : 'light'}
              color="violet"
              disabled={selectedLayer == null}
              onClick={() => setTool(tool === name ? null : name)}
            >
              {TOOL_LABELS[name]}
            </Button>
          ))}
          {storeLayer && <DownloadLayerMenu layer={storeLayer} />}
          <Select
            size="xs"
            w={200}
            placeholder={layers.length ? 'Select layer…' : 'No layers loaded'}
            data={layerOptions}
            value={selectedLayer}
            onChange={(v) => {
              setSelectedLayer(v);
              setSort(null);
            }}
          />
          <TextInput
            size="xs"
            w={160}
            placeholder="Filter…"
            value={filter}
            onChange={(e) => setFilter(e.currentTarget.value)}
            leftSection={<IconSearch size={12} />}
          />
          <ActionIcon title="Close data table" aria-label="Close data table" size="sm" variant="subtle" color="gray" onClick={onClose}>
            <IconX size={14} />
          </ActionIcon>
        </Group>
      </Group>

      {tool === 'fields' && (
        <FieldsSection
          fields={virtualFields}
          onAddVirtual={(field) => layerKey && addVirtualField(layerKey, field)}
          onRemoveVirtual={(name) => layerKey && removeVirtualField(layerKey, name)}
          onCalculate={calculateField}
          calculable={!!storeLayer}
          evalError={evalError}
        />
      )}
      {tool === 'join' && (
        <JoinSection
          columns={columns}
          sources={sources.filter((s) => s.id !== storeLayer?.id)}
          onJoin={join}
          joinable={!!storeLayer}
        />
      )}
      {tool === 'rasters' && (
        <RasterColumnsSection
          layer={storeLayer}
          onResult={(id) => {
            setSelectedLayer(`${AGENT_LAYER_SOURCE_PREFIX}${id}`);
            setSort(null);
          }}
        />
      )}
      {tool === 'stats' && (
        <StatsSection columns={allColumns} rows={filteredRows.map((r) => r.attributes)} />
      )}

      <ScrollArea flex={1}>
        {allColumns.length > 0 ? (
          <Table striped highlightOnHover withTableBorder withColumnBorders>
            <Table.Thead>
              <Table.Tr>
                {allColumns.map((col) => (
                  <Table.Th
                    key={col}
                    onClick={() => setSort(nextSort(sort, col))}
                    style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    <Group gap={4} wrap="nowrap">
                      <Text size="xs" c={isVirtual(col) ? 'violet.3' : 'white'}>
                        {columnLabel(col)}
                      </Text>
                      {sort?.column === col &&
                        (sort.dir === 'asc' ? (
                          <IconSortAscending size={12} style={{ color: 'var(--mantine-color-violet-4)' }} />
                        ) : (
                          <IconSortDescending size={12} style={{ color: 'var(--mantine-color-violet-4)' }} />
                        ))}
                    </Group>
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shownRows.map((row) => (
                <Table.Tr
                  key={row.id}
                  onClick={() => selectRow(row)}
                  style={{
                    cursor: 'pointer',
                    background: row.id === selectedRowId ? 'rgba(167,139,250,0.2)' : undefined,
                  }}
                >
                  {allColumns.map((col) => (
                    <Table.Td key={col}>
                      <Text size="xs" c="gray.3">{String(row.attributes[col] ?? '')}</Text>
                    </Table.Td>
                  ))}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        ) : (
          <Text size="xs" c="dimmed" ta="center" py="xl">
            {layers.length === 0
              ? `No layers loaded on the map. Import data${HAS_SERVER ? ' or ask the agent to add a layer' : ''}.`
              : 'Select a layer to view its features. Click a row to fly to the feature.'}
          </Text>
        )}
      </ScrollArea>
    </Paper>
  );
}
