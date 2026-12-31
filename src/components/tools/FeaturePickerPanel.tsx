import {
  Button,
  Text,
  Stack,
  Switch,
  Badge,
  Divider,
  Table,
  ScrollArea,
} from '@mantine/core';
import { IconClick, IconHierarchy2 } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../PanelCard';
import { useElementStore } from '../../features/elements/store';
import { SensorReadings, useSensorReadings } from '../../features/liveFeeds/SensorReadings';
import { SENSOR_NAME_COLUMNS } from '../../features/liveFeeds/sensorThings';
import { ValuesUnderClick } from '../../features/rasterValues/ValuesUnderClick';
import { useAppStore } from '../../store/app';
import { useFeaturePickerStore, type FeatureProp } from '../../store/featurePicker';
import { useColumnLabels } from '../../store/datasetSchemas';
import { useAssetStateStore, visibleAssets } from '../../live/assetState';
import { ASSET_ID_PROPERTY } from '../../live/types';

function pickedAssetId(selected: FeatureProp[] | null): string | null {
  return selected?.find((row) => row.id === ASSET_ID_PROPERTY)?.value ?? null;
}

/** Readings the feed keeps sending, so the section follows them without a second click. */
function AssetReadings({ assetId }: { assetId: string }) {
  const asset = useAssetStateStore((s) => visibleAssets(s)[assetId]);
  const historyAt = useAssetStateStore((s) => s.historyAt);
  if (!asset) return null;
  const shownAt = historyAt === null ? '' : ` at ${new Date(historyAt).toLocaleTimeString()}`;
  return (
    <Stack gap={4} data-testid="asset-live">
      <Divider label={historyAt === null ? 'Live' : 'History'} labelPosition="left" />
      <Table withRowBorders={false} verticalSpacing={2} fz="xs">
        <Table.Tbody>
          {Object.entries(asset.values).map(([kind, reading]) => (
            <Table.Tr key={kind}>
              <Table.Td style={{ color: 'var(--mantine-color-violet-4)' }}>{kind}</Table.Td>
              <Table.Td
                style={{ color: 'var(--mantine-color-dark-0)' }}
                data-testid={`asset-reading-${kind}`}
              >
                {reading.value} at {new Date(reading.at).toLocaleTimeString()}
              </Table.Td>
            </Table.Tr>
          ))}
          <Table.Tr>
            <Table.Td style={{ color: 'var(--mantine-color-violet-4)' }}>state</Table.Td>
            <Table.Td
              style={{ color: asset.online ? 'var(--mantine-color-green-4)' : 'var(--mantine-color-dark-2)' }}
              data-testid="asset-online"
            >
              {asset.online ? 'online' : 'offline'}
              {shownAt}
            </Table.Td>
          </Table.Tr>
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

export function FeaturePickerPanel({ onClose }: { onClose: () => void }) {
  const enabled = useFeaturePickerStore((s) => s.enabled);
  const toggle = useFeaturePickerStore((s) => s.toggle);
  const selected = useFeaturePickerStore((s) => s.selected);
  const place = useFeaturePickerStore((s) => s.place);
  const { columnLabel } = useColumnLabels();
  const assetId = pickedAssetId(selected);
  const sensorReadings = useSensorReadings(selected);
  // the values in the rows are those at the time of the click
  const rows = sensorReadings ? selected?.filter(({ id }) => SENSOR_NAME_COLUMNS.includes(id)) : selected;
  const isModelElement = useElementStore(
    ({ model, focused }) => !!(model?.assetId || model?.browserModel) && assetId !== null && focused?.id === assetId,
  );

  return (
    <PanelCard width={320}>
      <PanelHeader
        icon={<IconClick size={16} />}
        title="Feature Info"
        onClose={onClose}
        closeLabel="Close feature info"
        badge={
          selected &&
          selected.length > 0 && (
            <Badge size="xs" variant="light" color="violet">
              {selected.length}
            </Badge>
          )
        }
      />

      <Stack gap="xs">
        <Switch
          size="sm"
          color="violet"
          checked={enabled}
          onChange={toggle}
          label="Click the map to inspect"
        />

        {selected === null ? (
          <Text size="xs" c="dimmed">
            {enabled
              ? 'No feature selected. Click a feature, or a place on a raster.'
              : 'Enable picking, then click the map.'}
          </Text>
        ) : selected.length === 0 ? (
          <Text size="xs" c="dimmed">
            No properties on this feature.
          </Text>
        ) : (
          <ScrollArea.Autosize mah={320}>
            <dl style={{ margin: 0, fontSize: 'var(--mantine-font-size-xs)' }}>
              {rows?.map((row) => (
                <div key={row.id} style={{ marginBottom: 6 }}>
                  <dt style={{ color: 'var(--mantine-color-violet-4)' }}>{columnLabel(row.id)}</dt>
                  <dd style={{ margin: 0, color: 'var(--mantine-color-dark-0)', overflowWrap: 'anywhere' }}>
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </ScrollArea.Autosize>
        )}

        {isModelElement && (
          <Button
            size="xs"
            variant="light"
            color="violet"
            leftSection={<IconHierarchy2 size={14} />}
            onClick={() => useAppStore.getState().setActivePanel('modelElements')}
          >
            Model tree and properties
          </Button>
        )}

        {assetId && <AssetReadings assetId={assetId} />}

        {sensorReadings && <SensorReadings readings={sensorReadings} />}

        {enabled && place && <ValuesUnderClick place={place} />}
      </Stack>
    </PanelCard>
  );
}
