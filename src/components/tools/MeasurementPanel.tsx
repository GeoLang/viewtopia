import { useEffect } from 'react';
import {
  Text,
  Stack,
  Group,
  ActionIcon,
  Badge,
  Button,
  SegmentedControl,
  Select,
  Tooltip,
} from '@mantine/core';
import { IconRuler, IconTrash } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../PanelCard';
import { tiletopiaAssetId } from '../../features/elements/store';
import { useMeasureStore, type MeasureMode, type SnapTarget } from '../../store/measure';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { MEASURE_TOOL_KEYS } from '../../hooks/toolShortcuts';

const modeLabel = (mode: NonNullable<MeasureMode>, label: string) => ({
  value: mode,
  label: MEASURE_TOOL_KEYS[mode] ? (
    <Tooltip label={`Shortcut: ${MEASURE_TOOL_KEYS[mode].toUpperCase()}`} openDelay={300}>
      <span>{label}</span>
    </Tooltip>
  ) : (
    label
  ),
});

const SNAP_TARGETS: { value: SnapTarget; label: string }[] = [
  { value: 'drawn', label: 'Edge drawn on the screen' },
  { value: 'edge', label: 'Exact edge' },
  { value: 'corner', label: 'Exact corner or middle of an edge' },
  { value: 'centre', label: 'Exact centre of a circle or face' },
];

const SNAP_HINTS: Record<SnapTarget, string> = {
  drawn: 'On a model, the point snaps to an edge.',
  edge: 'Click near an edge of a building model.',
  corner: 'Click near a corner or the middle of an edge.',
  centre: 'Click a face, or near an edge that is an arc.',
};

export function MeasurementPanel({
  onClose,
}: {
  onClose: () => void;
}) {
  const mode = useMeasureStore((s) => s.mode);
  const pending = useMeasureStore((s) => s.pending);
  const liveDistance = useMeasureStore((s) => s.liveDistance);
  const results = useMeasureStore((s) => s.results);
  const setMode = useMeasureStore((s) => s.setMode);
  const finishMeasure = useMeasureStore((s) => s.finishMeasure);
  const cancelPending = useMeasureStore((s) => s.cancelPending);
  const clearAll = useMeasureStore((s) => s.clearAll);
  const removeResult = useMeasureStore((s) => s.removeResult);
  const snapTarget = useMeasureStore((s) => s.snapTarget);
  const setSnapTarget = useMeasureStore((s) => s.setSnapTarget);
  const snapRefusal = useMeasureStore((s) => s.snapRefusal);
  const hasServerModel = useTiles3dLayerStore((s) =>
    s.layers.some((layer) => tiletopiaAssetId(layer.url) !== null),
  );

  // the map keeps measuring after the panel is gone, with nothing left to say so
  useEffect(() => () => setMode(null), [setMode]);

  const activateMode = (m: MeasureMode) => {
    if (mode === m) {
      setMode(null);
    } else {
      setMode(m);
    }
  };

  const liveFmt =
    liveDistance >= 1000
      ? `${(liveDistance / 1000).toFixed(2)} km`
      : `${liveDistance.toFixed(1)} m`;

  return (
    <PanelCard width={280}>
      <PanelHeader
        icon={<IconRuler size={16} />}
        title="Measurement"
        onClose={onClose}
        badge={
          results.length > 0 && (
            <Badge size="xs" variant="light" color="violet">
              {results.length}
            </Badge>
          )
        }
      />

      <SegmentedControl
        size="xs"
        fullWidth
        value={mode ?? ''}
        onChange={(v) => v && activateMode(v as MeasureMode)}
        data={[
          modeLabel('distance', 'Distance'),
          modeLabel('area', 'Area'),
        ]}
        mb="xs"
      />

      {hasServerModel && (
        <Select
          size="xs"
          mb="xs"
          label="Snap to"
          data={SNAP_TARGETS}
          value={snapTarget}
          onChange={(target) => setSnapTarget(target as SnapTarget)}
          allowDeselect={false}
        />
      )}

      {snapRefusal && (
        <Text size="xs" c="red" ta="center" mb="xs" role="alert">
          {snapRefusal}
        </Text>
      )}

      {mode && (
        <Text size="xs" c="green" ta="center" mb="xs">
          {mode === 'distance' && `Click points (${pending.length}). ${SNAP_HINTS[snapTarget]} Double-click to finish.`}
          {mode === 'area' && `Click polygon vertices (${pending.length}). ${SNAP_HINTS[snapTarget]} Double-click to finish.`}
        </Text>
      )}

      {pending.length >= 2 && (
        <Text size="xs" c="yellow" fw={600} ta="center" mb="xs">
          Running total: {liveFmt}
        </Text>
      )}

      {!mode && (
        <Text size="xs" c="dimmed" ta="center" mb="xs">
          Select Distance or Area, then click on the map.
        </Text>
      )}

      <Stack gap={4}>
        {results.map((r) => (
          <Group key={r.id} justify="space-between" p="xs"
            style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }}
          >
            <Group gap="xs">
              <Badge size="xs" variant="light" color="yellow">
                {r.mode}
              </Badge>
              <Text size="xs" c="white" fw={600}>
                {r.value.toFixed(2)} {r.unit}
              </Text>
            </Group>
            <ActionIcon title="Delete measurement" aria-label="Delete measurement" size="xs" variant="subtle" color="red" onClick={() => removeResult(r.id)}>
              <IconTrash size={10} />
            </ActionIcon>
          </Group>
        ))}
      </Stack>

      <Group mt="sm" gap="xs">
        {pending.length > 0 && (
          <Button size="xs" variant="subtle" color="gray" onClick={cancelPending} flex={1}>
            Cancel
          </Button>
        )}
        {pending.length >= 2 && (
          <Button size="xs" variant="filled" color="violet" onClick={finishMeasure} flex={1}>
            Finish
          </Button>
        )}
        <Button size="xs" variant="subtle" color="red" onClick={clearAll} disabled={results.length === 0}>
          Clear All
        </Button>
      </Group>
    </PanelCard>
  );
}
