import { useState } from 'react';
import {
  Paper,
  Text,
  Stack,
  Group,
  ActionIcon,
  Badge,
  ScrollArea,
  Switch,
  Slider,
  Button,
  Box,
} from '@mantine/core';
import {
  IconArrowDown,
  IconArrowUp,
  IconChevronRight,
  IconDownload,
} from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { LayerLoadError } from './LayerLoadError';
import { ShareLayerButton } from './ShareLayerButton';
import { LayerReportButton } from '../../features/rasterTools/LayerReportPanel';
import { downloadOutput } from '../../features/workflow/plan';
import {
  layerStyle,
  useAgentLayerStore,
  type AgentLayer,
  type AgentRasterLayer,
} from '../../store/agentLayers';
import { agentLayersBounds } from '../../hooks/agentLayerBounds';
import { flyToBounds } from '../../lib/flyToBounds';
import { isAssetImagery, readAssetImageryBounds } from '../../lib/tiletopiaAssets';
import { useAppStore } from '../../store/app';
import { ogcLayerOpacity, ogcLayerVisible, useOgcLayerStore } from '../../store/ogcLayers';
import { setLayerOpacity, setLayerVisible } from '../../store/layerControls';
import { NO_DATASET_ACCESS, useUnreadableLayerIds } from '../../features/datasetAccess/unreadableLayers';
import { useViewOnlyLive } from '../../live/liveStore';
import { FeatureDisplayEditor } from '../../features/featureDisplay/FeatureDisplayEditor';
import { shownFeatures } from '../../features/featureDisplay/featureFilter';
import { SymbologyEditor } from '../../features/symbology/SymbologyEditor';
import { geojsonToPmtiles } from '../../features/pmtiles/writer';
import { TilesetsSection } from '../../features/tilesets/TilesetsSection';
import { useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { VoxelStyleEditor } from '../../features/voxels/VoxelStyleEditor';

/** Tile and download the layer's features as a .pmtiles archive. */
function exportPmtiles(layer: AgentLayer): void {
  try {
    const bytes = geojsonToPmtiles(shownFeatures(layer), layer.name);
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = `${layer.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pmtiles`;
    anchor.click();
    URL.revokeObjectURL(href);
  } catch (err) {
    notifications.show({
      title: 'Export failed',
      message: err instanceof Error ? err.message : 'could not write archive',
      color: 'red',
    });
  }
}

interface ListedLayer {
  id: string;
  name: string;
  type: string;
  visible: boolean;
  opacity: number;
}

function ZoomButton({ onZoom }: { onZoom: () => void }) {
  return (
    <Button
      size="xs"
      variant="subtle"
      onClick={(e) => {
        e.stopPropagation();
        onZoom();
      }}
    >
      Zoom to
    </Button>
  );
}

function zoomToAssetImagery(tilesUrl: string): void {
  readAssetImageryBounds(tilesUrl).then(flyToBounds, (failure: Error) =>
    notifications.show({ title: 'Zoom failed', message: failure.message, color: 'red' }),
  );
}

function ListedLayerRow({
  layer,
  hasNoAccess,
  expanded,
  onExpand,
  onZoom,
  onRemove,
}: {
  layer: ListedLayer;
  hasNoAccess: boolean;
  expanded: boolean;
  onExpand: () => void;
  onZoom?: () => void;
  onRemove: () => void;
}) {
  return (
    <Paper
      p="xs"
      radius="sm"
      style={{
        background: 'var(--mantine-color-dark-6)',
        border: '1px solid var(--mantine-color-dark-5)',
        cursor: 'pointer',
      }}
      onClick={onExpand}
      data-testid="listed-layer-row"
    >
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
          <Switch
            size="xs"
            checked={layer.visible}
            aria-label={`Show ${layer.name}`}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setLayerVisible(layer.id, e.currentTarget.checked)}
          />
          <Text size="xs" c="white" lineClamp={1}>
            {layer.name}
          </Text>
        </Group>
        <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
          <LayerLoadError layerId={layer.id} layerName={layer.name} />
          <LayerReportButton layerId={layer.id} layerName={layer.name} />
          <ShareLayerButton layerId={layer.id} layerName={layer.name} />
          <Badge size="xs" variant="light" color="gray">
            {layer.type}
          </Badge>
        </Group>
      </Group>
      {hasNoAccess && (
        <Text size="xs" c="red" data-testid="layer-no-access">
          {NO_DATASET_ACCESS}
        </Text>
      )}

      {expanded && (
        <Stack gap="xs" mt="xs">
          <Group gap="xs" onClick={(e) => e.stopPropagation()}>
            <Text size="xs" c="dimmed" w={50}>
              Opacity
            </Text>
            <Slider
              size="xs"
              flex={1}
              min={0}
              max={1}
              step={0.05}
              value={layer.opacity}
              onChange={(v) => setLayerOpacity(layer.id, v)}
            />
            <Text size="xs" c="dimmed" w={30}>
              {Math.round(layer.opacity * 100)}%
            </Text>
          </Group>
          <Group gap="xs">
            {onZoom && <ZoomButton onZoom={onZoom} />}
            <Button
              size="xs"
              variant="subtle"
              color="red"
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
            >
              Remove
            </Button>
          </Group>
        </Stack>
      )}
    </Paper>
  );
}

/**
 * A layer the agent drew, from the store the renderers read. Its controls act on
 * that store, so they reach the drawn layer. The download sits on the header,
 * for a layer that came from a file; opacity, shading and remove are secondary
 * and stay behind the expand.
 */
function AgentLayerRow({
  layer,
  expanded,
  onExpand,
  onRemove,
}: {
  layer: AgentLayer;
  expanded: boolean;
  onExpand: () => void;
  onRemove: () => void;
}) {
  const setOpacity = useAgentLayerStore((s) => s.setLayerOpacity);
  const opacity = layerStyle(layer).opacity;
  const bounds = expanded ? agentLayersBounds([layer]) : null;

  return (
    <Paper
      p="xs"
      radius="sm"
      style={{
        background: 'var(--mantine-color-dark-6)',
        border: '1px solid var(--mantine-color-dark-5)',
        cursor: 'pointer',
      }}
      onClick={onExpand}
      data-testid="agent-layer-row"
    >
      <Group justify="space-between" wrap="nowrap">
        <Group gap={4} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconChevronRight
            size={12}
            data-testid="agent-layer-chevron"
            data-expanded={expanded}
            style={{
              color: 'var(--mantine-color-dark-2)',
              flexShrink: 0,
              transform: expanded ? 'rotate(90deg)' : undefined,
            }}
          />
          <Switch
            size="xs"
            checked={layer.visible !== false}
            aria-label={`Show ${layer.name}`}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setLayerVisible(layer.id, e.currentTarget.checked)}
          />
          <Text size="xs" c="white" lineClamp={1}>
            {layer.name}
          </Text>
        </Group>
        <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
          <LayerLoadError layerId={layer.id} layerName={layer.name} />
          <LayerReportButton layerId={layer.id} layerName={layer.name} />
          <ShareLayerButton layerId={layer.id} layerName={layer.name} />
          <Badge size="xs" variant="light" color="gray">
            agent
          </Badge>
          {/* on the header, not in the expanded block: a download nobody can see
              is a download nobody uses */}
          {layer.path && (
            <ActionIcon aria-label="Download layer output"
              size="sm"
              variant="subtle"
              color="gray"
              title={`Download ${layer.path.split('/').pop()}`}
              onClick={(e) => {
                e.stopPropagation();
                const path = layer.path;
                if (path) void downloadOutput(path);
              }}
              data-testid="agent-layer-download"
            >
              <IconDownload size={14} />
            </ActionIcon>
          )}
        </Group>
      </Group>

      {expanded && (
        <Stack gap="xs" mt="xs">
          <Group gap="xs">
            <Text size="xs" c="dimmed" w={50}>
              Opacity
            </Text>
            <Slider
              size="xs"
              flex={1}
              min={0}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(v) => setOpacity(layer.id, v)}
            />
            <Text size="xs" c="dimmed" w={30}>
              {Math.round(opacity * 100)}%
            </Text>
          </Group>
          {/* a click in here would collapse the row, and the selects need their own */}
          <Box onClick={(e) => e.stopPropagation()}>
            <SymbologyEditor layer={layer} />
            <FeatureDisplayEditor layer={layer} />
          </Box>
          <Group gap="xs">
            {bounds && <ZoomButton onZoom={() => flyToBounds(bounds)} />}
            <Button
              size="xs"
              variant="subtle"
              onClick={(e) => {
                e.stopPropagation();
                exportPmtiles(layer);
              }}
              data-testid="agent-layer-export-pmtiles"
            >
              Export PMTiles
            </Button>
            <Button
              size="xs"
              variant="subtle"
              color="red"
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
            >
              Remove
            </Button>
          </Group>
        </Stack>
      )}
    </Paper>
  );
}

/**
 * An image draped over the map: an uploaded plan, a PDF page or an analysis
 * result. No symbology or export, but it can be moved by its corner handles.
 */
function RasterLayerRow({
  layer,
  index,
  count,
  expanded,
  onExpand,
  onRemove,
}: {
  layer: AgentRasterLayer;
  index: number;
  count: number;
  expanded: boolean;
  onExpand: () => void;
  onRemove: () => void;
}) {
  const setOpacity = useAgentLayerStore((s) => s.setRasterOpacity);
  const reorder = useAgentLayerStore((s) => s.reorderRasterLayers);
  const editingRasterId = useAgentLayerStore((s) => s.editingRasterId);
  const setEditingRaster = useAgentLayerStore((s) => s.setEditingRaster);
  const editing = editingRasterId === layer.id;

  return (
    <Paper
      p="xs"
      radius="sm"
      style={{
        background: 'var(--mantine-color-dark-6)',
        border: '1px solid var(--mantine-color-dark-5)',
        cursor: 'pointer',
      }}
      onClick={onExpand}
      data-testid="raster-layer-row"
    >
      <Group justify="space-between" wrap="nowrap">
        <Group gap={4} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconChevronRight
            size={12}
            style={{
              color: 'var(--mantine-color-dark-2)',
              flexShrink: 0,
              transform: expanded ? 'rotate(90deg)' : undefined,
            }}
          />
          <Switch
            size="xs"
            checked={layer.visible}
            aria-label={`Show ${layer.name}`}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setLayerVisible(layer.id, e.currentTarget.checked)}
          />
          <Text size="xs" c="white" lineClamp={1}>
            {layer.name}
          </Text>
        </Group>
        <Group gap={4} wrap="nowrap">
          <LayerLoadError layerId={layer.id} layerName={layer.name} />
          <ShareLayerButton layerId={layer.id} layerName={layer.name} />
          <Badge size="xs" variant="light" color="gray">
            raster
          </Badge>
        </Group>
      </Group>

      {expanded && (
        <Stack gap="xs" mt="xs">
          <Group gap="xs">
            <Text size="xs" c="dimmed" w={50}>
              Opacity
            </Text>
            <Slider
              size="xs"
              flex={1}
              min={0}
              max={1}
              step={0.05}
              value={layer.opacity}
              onChange={(v) => setOpacity(layer.id, v)}
            />
            <Text size="xs" c="dimmed" w={30}>
              {Math.round(layer.opacity * 100)}%
            </Text>
          </Group>
          <Group gap="xs">
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              title={`Move ${layer.name} down`} aria-label={`Move ${layer.name} down`}
              disabled={index === 0}
              onClick={(e) => {
                e.stopPropagation();
                reorder(index, index - 1);
              }}
            >
              <IconArrowDown size={14} />
            </ActionIcon>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              title={`Move ${layer.name} up`} aria-label={`Move ${layer.name} up`}
              disabled={index === count - 1}
              onClick={(e) => {
                e.stopPropagation();
                reorder(index, index + 1);
              }}
            >
              <IconArrowUp size={14} />
            </ActionIcon>
            <Button
              size="xs"
              variant={editing ? 'filled' : 'subtle'}
              color="violet"
              data-testid="raster-edit-corners"
              onClick={(e) => {
                e.stopPropagation();
                setEditingRaster(editing ? null : layer.id);
              }}
            >
              {editing ? 'Done' : 'Move corners'}
            </Button>
          </Group>
          <Button
            size="xs"
            variant="subtle"
            color="red"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          >
            Remove
          </Button>
        </Stack>
      )}
    </Paper>
  );
}

/**
 * A 3D tileset on the globe, drawn by the Cesium hook from the layer store. It
 * has no opacity of its own: what a tile feature is painted comes from the
 * tileset's style.
 */
function Tiles3dLayerRow({
  layer,
  expanded,
  onExpand,
  onRemove,
}: {
  layer: Tiles3dLayer;
  expanded: boolean;
  onExpand: () => void;
  onRemove: () => void;
}) {
  const voxels = useTiles3dLayerStore((s) => s.loadedVoxels[layer.id]);
  return (
    <Paper
      p="xs"
      radius="sm"
      style={{
        background: 'var(--mantine-color-dark-6)',
        border: '1px solid var(--mantine-color-dark-5)',
        cursor: 'pointer',
      }}
      onClick={onExpand}
      data-testid="tiles3d-layer-row"
    >
      <Group justify="space-between" wrap="nowrap">
        <Group gap={4} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconChevronRight
            size={12}
            style={{
              color: 'var(--mantine-color-dark-2)',
              flexShrink: 0,
              transform: expanded ? 'rotate(90deg)' : undefined,
            }}
          />
          <Switch
            size="xs"
            checked={layer.visible}
            aria-label={`Show ${layer.name}`}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setLayerVisible(layer.id, e.currentTarget.checked)}
          />
          <Text size="xs" c="white" lineClamp={1}>
            {layer.name}
          </Text>
        </Group>
        <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
          <LayerLoadError layerId={layer.id} layerName={layer.name} />
          <ShareLayerButton layerId={layer.id} layerName={layer.name} />
          <Badge size="xs" variant="light" color="gray">
            {voxels ? 'voxels' : '3D tiles'}
          </Badge>
        </Group>
      </Group>

      {expanded && voxels && (
        <Box onClick={(e) => e.stopPropagation()}>
          <VoxelStyleEditor layer={layer} primitive={voxels} />
        </Box>
      )}
      {expanded && (
        <Button
          size="xs"
          mt="xs"
          variant="subtle"
          color="red"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          Remove
        </Button>
      )}
    </Paper>
  );
}

export function useLayerRows() {
  const layers = useAppStore((s) => s.layers);
  const agentLayers = useAgentLayerStore((s) => s.layers);
  const rasterLayers = useAgentLayerStore((s) => s.rasterLayers);
  const tiles3dLayers = useTiles3dLayerStore((s) => s.layers);
  const services = useOgcLayerStore((s) => s.layers);
  // the features of a wfs layer have a row as an agent layer, and a tileset has one under Server tilesets
  const serviceLayers = services.filter(({ type }) => type !== 'wfs' && type !== 'tileset');
  // one row per layer: a plugin or live-document layer sits in both this list
  // and the store the renderers draw from, and only that store's row reaches
  // the map
  const drawn = new Set([...agentLayers, ...rasterLayers, ...tiles3dLayers, ...serviceLayers].map((l) => l.id));
  const listedLayers = layers.filter((l) => !drawn.has(l.id));
  const count =
    listedLayers.length +
    serviceLayers.length +
    agentLayers.length +
    rasterLayers.length +
    tiles3dLayers.length;
  return { listedLayers, serviceLayers, agentLayers, rasterLayers, tiles3dLayers, count };
}

export function LayerManager() {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { listedLayers, serviceLayers, agentLayers, rasterLayers, tiles3dLayers, count } = useLayerRows();
  const removeLayer = useAppStore((s) => s.removeLayer);
  const removeServiceLayer = useOgcLayerStore((s) => s.removeLayer);
  const removeAgentLayer = useAgentLayerStore((s) => s.removeLayer);
  const removeRasterLayer = useAgentLayerStore((s) => s.removeRasterLayer);
  const removeTiles3dLayer = useTiles3dLayerStore((s) => s.removeLayer);
  const unreadableLayerIds = useUnreadableLayerIds();
  const viewOnly = useViewOnlyLive();

  return (
    <>
      {count === 0 && (
        <Text c="dimmed" size="xs" ta="center" py="xs">
          No layers loaded
        </Text>
      )}
      <ScrollArea flex={1}>
        <Stack gap={4}>
          {listedLayers.map((layer) => (
            <ListedLayerRow
              key={layer.id}
              layer={layer}
              hasNoAccess={unreadableLayerIds.includes(layer.id)}
              expanded={expandedId === layer.id}
              onExpand={() => setExpandedId(expandedId === layer.id ? null : layer.id)}
              onRemove={() => removeLayer(layer.id)}
            />
          ))}
          {serviceLayers.map((layer) => (
            <ListedLayerRow
              key={layer.id}
              layer={{
                ...layer,
                type: isAssetImagery(layer.url) ? 'raster' : layer.type,
                visible: ogcLayerVisible(layer),
                opacity: ogcLayerOpacity(layer),
              }}
              hasNoAccess={unreadableLayerIds.includes(layer.id)}
              expanded={expandedId === layer.id}
              onExpand={() => setExpandedId(expandedId === layer.id ? null : layer.id)}
              onZoom={isAssetImagery(layer.url) ? () => zoomToAssetImagery(layer.url) : undefined}
              onRemove={() => {
                removeServiceLayer(layer.id);
                removeLayer(layer.id);
              }}
            />
          ))}
          {agentLayers.map((layer) => (
            <AgentLayerRow
              key={layer.id}
              layer={layer}
              expanded={expandedId === layer.id}
              onExpand={() => setExpandedId(expandedId === layer.id ? null : layer.id)}
              onRemove={() => {
                removeAgentLayer(layer.id);
                removeLayer(layer.id);
              }}
            />
          ))}
          {rasterLayers.map((layer, index) => (
            <RasterLayerRow
              key={layer.id}
              layer={layer}
              index={index}
              count={rasterLayers.length}
              expanded={expandedId === layer.id}
              onExpand={() => setExpandedId(expandedId === layer.id ? null : layer.id)}
              onRemove={() => {
                removeRasterLayer(layer.id);
                removeLayer(layer.id);
              }}
            />
          ))}
          {tiles3dLayers.map((layer) => (
            <Tiles3dLayerRow
              key={layer.id}
              layer={layer}
              expanded={expandedId === layer.id}
              onExpand={() => setExpandedId(expandedId === layer.id ? null : layer.id)}
              onRemove={() => {
                removeTiles3dLayer(layer.id);
                removeLayer(layer.id);
              }}
            />
          ))}
          {!viewOnly && <TilesetsSection />}
        </Stack>
      </ScrollArea>
    </>
  );
}
