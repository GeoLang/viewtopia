import { useState, type ReactNode } from 'react';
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
import { IconChevronRight, IconDownload } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { LayerLoadError } from './LayerLoadError';
import { OrderedRows } from './OrderedRows';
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
import { useAppStore, type LayerItem } from '../../store/app';
import { ogcLayerOpacity, ogcLayerVisible, useOgcLayerStore, type OGCLayer, type OGCType } from '../../store/ogcLayers';
import { changeLayers } from '../../store/layerHistory';
import { useLayerOrder } from '../../store/layerOrder';
import { setLayerOpacity, setLayerVisible } from '../../store/layerControls';
import { NO_DATASET_ACCESS, useUnreadableLayerIds } from '../../features/datasetAccess/unreadableLayers';
import { useViewOnlyLive } from '../../live/liveStore';
import { twinPageAddress } from '../../lib/twinPageAddress';
import { HAS_SERVER, takesUploads } from '../../lib/deployment';
import { FeatureDisplayEditor } from '../../features/featureDisplay/FeatureDisplayEditor';
import { shownFeatures } from '../../features/featureDisplay/featureFilter';
import { LiveFeedStatus } from '../../features/liveFeeds/LiveFeedStatus';
import { SymbologyEditor } from '../../features/symbology/SymbologyEditor';
import { LineHeightsEditor } from '../../features/lineHeights/LineHeightsEditor';
import { offerIfcUpload } from '../../features/localIfc/uploadLocalIfc';
import { selectLocalScan } from '../../features/localScans/localScans';
import { offerScanUpload } from '../../features/localScans/uploadLocalScan';
import { localRasterIn } from '../../features/localRasters/drawLocalRaster';
import { localRaster } from '../../features/localRasters/localRasters';
import { offerUpload } from '../../features/localRasters/uploadOffer';
import { geojsonToPmtiles } from '../../features/pmtiles/writer';
import { TilesetsSection } from '../../features/tilesets/TilesetsSection';
import { isLocalIfcLayer, useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { flyToModel } from '../../viewer/addModelToGlobe';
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

const SERVICE_BADGES: Record<OGCType, string> = {
  wms: 'WMS',
  wmts: 'WMTS',
  wfs: 'WFS',
  xyz: 'XYZ',
  pmtiles: 'PMTiles',
  tileset: 'Tileset',
  branch: 'Branch',
  'local-raster': 'Local file',
};

const LISTED_BADGES: Record<LayerItem['type'], string> = {
  raster: 'Image',
  vector: 'Features',
  geojson: 'Features',
  tiles3d: '3D tiles',
  terrain: 'Terrain',
};

interface ListedLayer {
  id: string;
  name: string;
  badge: string;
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

function zoomToService({ url, bounds }: OGCLayer): (() => void) | undefined {
  if (isAssetImagery(url)) return () => zoomToAssetImagery(url);
  return bounds && (() => flyToBounds(bounds));
}

function rasterUploadOf(layer: OGCLayer): (() => void) | undefined {
  const rasterId = localRasterIn(layer);
  return HAS_SERVER && rasterId ? () => offerUpload(localRaster(rasterId), layer.id) : undefined;
}

function ListedLayerRow({
  layer,
  hasNoAccess,
  expanded,
  onExpand,
  onZoom,
  onUpload,
  onRemove,
}: {
  layer: ListedLayer;
  hasNoAccess: boolean;
  expanded: boolean;
  onExpand: () => void;
  onZoom?: () => void;
  onUpload?: () => void;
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
          <Badge size="xs" variant="light" color="gray" tt="none">
            {layer.badge}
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
              onChange={(v) => changeLayers(() => setLayerOpacity(layer.id, v))}
            />
            <Text size="xs" c="dimmed" w={30}>
              {Math.round(layer.opacity * 100)}%
            </Text>
          </Group>
          <Group gap="xs">
            {onZoom && <ZoomButton onZoom={onZoom} />}
            {onUpload && (
              <Button
                size="xs"
                variant="subtle"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpload();
                }}
              >
                Upload
              </Button>
            )}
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
          <Badge size="xs" variant="light" color="gray" tt="none">
            Features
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

      <LiveFeedStatus layer={layer} />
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
              onChange={(v) => changeLayers(() => setOpacity(layer.id, v))}
            />
            <Text size="xs" c="dimmed" w={30}>
              {Math.round(opacity * 100)}%
            </Text>
          </Group>
          {/* a click in here would collapse the row, and the selects need their own */}
          <Box onClick={(e) => e.stopPropagation()}>
            <SymbologyEditor layer={layer} />
            <LineHeightsEditor layer={layer} />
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
  expanded,
  onExpand,
  onRemove,
}: {
  layer: AgentRasterLayer;
  expanded: boolean;
  onExpand: () => void;
  onRemove: () => void;
}) {
  const setOpacity = useAgentLayerStore((s) => s.setRasterOpacity);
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
          <Badge size="xs" variant="light" color="gray" tt="none">
            Image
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
              onChange={(v) => changeLayers(() => setOpacity(layer.id, v))}
            />
            <Text size="xs" c="dimmed" w={30}>
              {Math.round(layer.opacity * 100)}%
            </Text>
          </Group>
          <Group gap="xs">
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

function badgeOfModel(layer: Tiles3dLayer): string {
  if (layer.isLocalScan) return 'Local scan';
  return isLocalIfcLayer(layer) ? 'Local IFC' : '3D tiles';
}

function zoomToModel(layerId: string): void {
  flyToModel(layerId).catch((failure: Error) =>
    notifications.show({ title: 'Zoom failed', message: failure.message, color: 'red' }),
  );
}

function modelUploadOf(layer: Tiles3dLayer): (() => void) | undefined {
  if (!takesUploads()) return undefined;
  if (layer.isLocalScan) return () => offerScanUpload(layer.id);
  return isLocalIfcLayer(layer) ? () => void offerIfcUpload(layer) : undefined;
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
  onUpload,
  onRemove,
}: {
  layer: Tiles3dLayer;
  expanded: boolean;
  onExpand: () => void;
  onUpload?: () => void;
  onRemove: () => void;
}) {
  const voxels = useTiles3dLayerStore((s) => s.loadedVoxels[layer.id]);
  const drawnFrom = badgeOfModel(layer);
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
          <Badge size="xs" variant="light" color="gray" tt="none">
            {voxels ? 'Voxels' : drawnFrom}
          </Badge>
        </Group>
      </Group>

      {expanded && voxels && (
        <Box onClick={(e) => e.stopPropagation()}>
          <VoxelStyleEditor layer={layer} primitive={voxels} />
        </Box>
      )}
      {expanded && (
        <Group gap="xs" mt="xs">
          <ZoomButton onZoom={() => zoomToModel(layer.id)} />
          {layer.isLocalScan && (
            <Button
              size="xs"
              variant="subtle"
              onClick={(e) => {
                e.stopPropagation();
                selectLocalScan(layer.id);
              }}
            >
              Colours and points
            </Button>
          )}
          {onUpload && (
            <Button
              size="xs"
              variant="subtle"
              onClick={(e) => {
                e.stopPropagation();
                onUpload();
              }}
            >
              Upload
            </Button>
          )}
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
      )}
    </Paper>
  );
}

export function useLayerRows() {
  const layers = useAppStore((s) => s.layers);
  const agentLayers = useAgentLayerStore((s) => s.layers);
  const rasterLayers = useAgentLayerStore((s) => s.rasterLayers);
  const models = useTiles3dLayerStore((s) => s.layers);
  const tiles3dLayers = models.filter(({ olderVersionOf }) => !olderVersionOf);
  const services = useOgcLayerStore((s) => s.layers);
  // the features of a wfs layer have a row as an agent layer
  const serviceLayers = services.filter(({ type }) => type !== 'wfs');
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

  const order = useLayerOrder();
  const onGlobe = useAppStore((s) => s.activeTab === 'globe' && s.renderer === 'cesium');
  const expansion = (id: string) => ({
    expanded: expandedId === id,
    onExpand: () => setExpandedId(expandedId === id ? null : id),
  });

  const rows = new Map<string, { name: string; row: ReactNode }>();
  for (const layer of listedLayers) {
    rows.set(layer.id, {
      name: layer.name,
      row: (
        <ListedLayerRow
          layer={{ ...layer, badge: LISTED_BADGES[layer.type] }}
          hasNoAccess={unreadableLayerIds.includes(layer.id)}
          {...expansion(layer.id)}
          onRemove={() => changeLayers(() => removeLayer(layer.id))}
        />
      ),
    });
  }
  for (const layer of serviceLayers) {
    rows.set(layer.id, {
      name: layer.name,
      row: (
        <ListedLayerRow
          layer={{
            id: layer.id,
            name: layer.name,
            badge: isAssetImagery(layer.url) ? 'Image' : SERVICE_BADGES[layer.type],
            visible: ogcLayerVisible(layer),
            opacity: ogcLayerOpacity(layer),
          }}
          hasNoAccess={unreadableLayerIds.includes(layer.id)}
          {...expansion(layer.id)}
          onZoom={zoomToService(layer)}
          onUpload={rasterUploadOf(layer)}
          onRemove={() =>
            changeLayers(() => {
              removeServiceLayer(layer.id);
              removeLayer(layer.id);
            })
          }
        />
      ),
    });
  }
  for (const layer of agentLayers) {
    rows.set(layer.id, {
      name: layer.name,
      row: (
        <AgentLayerRow
          layer={layer}
          {...expansion(layer.id)}
          onRemove={() =>
            changeLayers(() => {
              removeAgentLayer(layer.id);
              removeLayer(layer.id);
            })
          }
        />
      ),
    });
  }
  for (const layer of rasterLayers) {
    rows.set(layer.id, {
      name: layer.name,
      row: (
        <RasterLayerRow
          layer={layer}
          {...expansion(layer.id)}
          onRemove={() =>
            changeLayers(() => {
              removeRasterLayer(layer.id);
              removeLayer(layer.id);
            })
          }
        />
      ),
    });
  }
  const orderedRows = [...order].reverse().flatMap((id) => {
    const listed = rows.get(id);
    return listed ? [{ id, ...listed }] : [];
  });

  return (
    <>
      {count === 0 && (
        <Text c="dimmed" size="xs" ta="center" py="xs">
          No layers loaded
        </Text>
      )}
      <ScrollArea flex={1}>
        <Stack gap={4}>
          {tiles3dLayers.map((layer) => (
            <Tiles3dLayerRow
              key={layer.id}
              layer={layer}
              {...expansion(layer.id)}
              onUpload={modelUploadOf(layer)}
              onRemove={() =>
                changeLayers(() => {
                  removeTiles3dLayer(layer.id);
                  removeLayer(layer.id);
                })
              }
            />
          ))}
          {tiles3dLayers.length > 0 && orderedRows.length > 0 && (
            <Text size="xs" c="dimmed">
              3D layers are drawn by their height. The layers below are in drawing order.
            </Text>
          )}
          {onGlobe && orderedRows.length > 1 && (
            <Text size="xs" c="dimmed" data-testid="globe-order-note">
              The globe draws services and images beneath features. Features that overlap have no order there.
            </Text>
          )}
          {orderedRows.length > 0 && <OrderedRows rows={orderedRows} canMove={!viewOnly && orderedRows.length > 1} />}
          {!viewOnly && twinPageAddress() === null && <TilesetsSection />}
        </Stack>
      </ScrollArea>
    </>
  );
}
