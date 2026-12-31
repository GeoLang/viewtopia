import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button, Divider, Group, SegmentedControl, Select, Slider, Stack, Switch, Text } from '@mantine/core';
import { IconSlice } from '@tabler/icons-react';
import type { Cesium3DTileset } from 'cesium';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { useAuthStore } from '../auth/store';
import { useAppStore } from '../../store/app';
import { useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { VECTOR_EXTENSION } from '../../hooks/useTilesets3dCesium';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { DEFAULT_CLIP_AXIS, type ClipAxis } from './clipping';
import { isIfcFileName, isLandXmlFileName, tiletopiaAssetId, useElementStore } from '../elements/store';
import { AlignmentScrub } from './AlignmentScrub';
import { ClippingBoxControls } from './ClippingBoxControls';
import { DrawingView } from './DrawingView';
import { EarthworksControls } from './EarthworksControls';
import { SectionCapNote } from './SectionCaps';
import {
  applyTilesetSection,
  armFaceClip,
  disableTilesetSection,
  faceClipArmed,
  readClippingBoxPlanes,
  readFacePlanes,
  readTilesetSection,
  removeFacePlane,
  setTilesetSectionOutline,
  subscribeTilesetSections,
  tilesetSectionChangeCount,
  tilesetSectionOutlined,
  tilesetSectionRange,
  type TilesetSection,
} from './tilesetSection';

const SLIDER_STEP_METRES = 0.1;

function requestRender(): void {
  getActiveCesiumViewer()?.scene.requestRender();
}

function middleOf(tileset: Cesium3DTileset, axis: ClipAxis): number {
  const { min, max } = tilesetSectionRange(tileset, axis);
  return (min + max) / 2;
}

function ModelSectionControls({ layer, tileset }: { layer: Tiles3dLayer; tileset: Cesium3DTileset }) {
  const signedIn = useAuthStore((state) => state.loggedIn);
  const section = readTilesetSection(tileset);
  const shown: TilesetSection = section ?? {
    axis: DEFAULT_CLIP_AXIS,
    position: middleOf(tileset, DEFAULT_CLIP_AXIS),
    flip: false,
    enabled: false,
  };
  const assetId = tiletopiaAssetId(layer.url);
  const range = tilesetSectionRange(tileset, shown.axis);
  const cut = (changes: Partial<TilesetSection>): void => {
    applyTilesetSection(tileset, { ...shown, ...changes }, requestRender);
  };

  useEffect(
    () => () => {
      if (faceClipArmed(tileset)) armFaceClip(null, requestRender);
    },
    [tileset],
  );

  return (
    <>
      <ClippingBoxControls layerName={layer.name} tileset={tileset} />
      <Divider />
      <Text size="xs" c="dimmed">
        Axis in the model's own frame
      </Text>
      <SegmentedControl
        size="xs"
        fullWidth
        value={shown.axis}
        onChange={(value) => {
          const axis = value as ClipAxis;
          cut({ axis, position: middleOf(tileset, axis) });
        }}
        data={[
          { value: 'x', label: 'X' },
          { value: 'y', label: 'Y' },
          { value: 'z', label: 'Z' },
        ]}
      />
      <Text size="xs" c="dimmed">
        Position: {shown.position.toFixed(1)} m
      </Text>
      <Slider
        size="xs"
        color="violet"
        min={range.min}
        max={range.max}
        step={SLIDER_STEP_METRES}
        value={shown.position}
        onChange={(position) => cut({ position })}
        label={null}
      />
      <Switch
        size="xs"
        color="violet"
        checked={shown.flip}
        onChange={(event) => cut({ flip: event.currentTarget.checked })}
        label="Flip the side that stays"
      />
      <Switch
        size="xs"
        color="violet"
        checked={tilesetSectionOutlined(tileset)}
        onChange={(event) => {
          const visible = event.currentTarget.checked;
          // setTilesetSectionOutline sets edgeWidth on the plane collection, which a whole model lacks
          if (!section) cut({});
          setTilesetSectionOutline(tileset, { visible }, requestRender);
        }}
        label="Red outline along the cut"
      />
      <SectionCapNote
        layer={layer}
        tileset={tileset}
        enabled={shown.enabled || readFacePlanes(tileset).length > 0 || readClippingBoxPlanes(tileset).length > 0}
      />
      {readFacePlanes(tileset).map((plane, index) => (
        <Group key={plane.id} justify="space-between" gap="xs" wrap="nowrap">
          <Text size="xs">
            Plane {index + 1} at {plane.offset.toFixed(1)} m
          </Text>
          <Button
            size="compact-xs"
            variant="subtle"
            color="gray"
            onClick={() => removeFacePlane(tileset, plane.id, requestRender)}
          >
            Delete
          </Button>
        </Group>
      ))}
      <Button
        size="xs"
        variant={faceClipArmed(tileset) ? 'filled' : 'light'}
        color="violet"
        onClick={() => armFaceClip(faceClipArmed(tileset) ? null : tileset, requestRender)}
        fullWidth
      >
        {faceClipArmed(tileset) ? 'Click a face to add a plane' : 'Add a plane from a face'}
      </Button>
      <Button
        size="xs"
        color="violet"
        variant={shown.enabled ? 'light' : 'filled'}
        onClick={() => {
          if (shown.enabled) disableTilesetSection(tileset, requestRender);
          else cut({ enabled: true });
        }}
        fullWidth
      >
        {shown.enabled ? 'Remove Section' : 'Apply Section'}
      </Button>
      {assetId && isIfcFileName(layer.name) && (
        <DrawingView
          assetId={assetId}
          axis={shown.axis}
          position={shown.enabled ? shown.position : null}
          flip={shown.flip}
        />
      )}
      {assetId && isIfcFileName(layer.name) && <AlignmentScrub assetId={assetId} tileset={tileset} />}
      {assetId && signedIn && isLandXmlFileName(layer.name) && <EarthworksControls alignedModel={null} />}
    </>
  );
}

export function TilesetSectionPanel({ onClose }: { onClose: () => void }) {
  useSyncExternalStore(subscribeTilesetSections, tilesetSectionChangeCount);
  const renderer = useAppStore((s) => s.renderer);
  const activeTab = useAppStore((s) => s.activeTab);
  const layers = useTiles3dLayerStore((s) => s.layers);
  const loaded = useTiles3dLayerStore((s) => s.loaded);
  const browserLayerId = useElementStore(({ model }) => (model?.browserModel ? model.layerId : null));
  const models = layers.filter(
    (layer) => loaded[layer.id] && (browserLayerId === null || layer.id === browserLayerId),
  );
  const [layerId, setLayerId] = useState<string | null>(null);
  const chosenId = layerId ?? models[0]?.id ?? null;
  const chosenLayer = models.find((layer) => layer.id === chosenId);
  const tileset = chosenId === null ? undefined : loaded[chosenId];

  const onCesium = activeTab === 'globe' && renderer === 'cesium';

  return (
    <PanelCard width={280}>
      <PanelHeader icon={<IconSlice size={16} />} title="Model Section" onClose={onClose} />

      {!onCesium && (
        <Text size="xs" c="dimmed" data-testid="model-section-note">
          Cesium only: switch renderer to CesiumJS to section a model.
        </Text>
      )}
      {onCesium && !tileset && (
        <Text size="xs" c="dimmed" data-testid="model-section-empty">
          No 3D model is loaded on the globe.
        </Text>
      )}
      {onCesium && chosenLayer && tileset && (
        <Stack gap="xs">
          {browserLayerId === null && (
            <Select
              size="xs"
              label="Model"
              allowDeselect={false}
              data={models.map((layer) => ({ value: layer.id, label: layer.name }))}
              value={chosenId}
              onChange={setLayerId}
            />
          )}
          {tileset.hasExtension(VECTOR_EXTENSION) ? (
            <Text size="xs" c="dimmed" data-testid="model-section-vector-note">
              The lines and areas of this layer lie on the ground and cannot be cut.
            </Text>
          ) : (
            <ModelSectionControls layer={chosenLayer} tileset={tileset} />
          )}
        </Stack>
      )}
    </PanelCard>
  );
}
