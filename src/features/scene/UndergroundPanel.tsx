import { NumberInput, SegmentedControl, Slider, Stack, Switch, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconStackBack } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { showCesiumGlobe } from '../../viewer/showCesiumGlobe';
import { useUndergroundStore, type SeeThroughArea } from './underground';

function setOn(on: boolean): void {
  useUndergroundStore.setState({ on });
  if (!on) return;
  showCesiumGlobe().catch((failure: Error) =>
    notifications.show({ title: 'Underground view is unavailable', message: failure.message, color: 'red' }),
  );
}

export function UndergroundPanel({ onClose }: { onClose: () => void }) {
  const { on, transparency, area, nearMetres } = useUndergroundStore();
  const { setState } = useUndergroundStore;
  return (
    <PanelCard width={260}>
      <PanelHeader icon={<IconStackBack size={16} />} title="Underground" onClose={onClose} />
      <Stack gap="xs">
        <Switch
          size="xs"
          label="See-through ground"
          checked={on}
          onChange={(event) => setOn(event.currentTarget.checked)}
          color="violet"
        />
        <Text size="xs" c="dimmed">
          Transparency: {Math.round(transparency * 100)}%
        </Text>
        <Slider
          size="xs"
          min={0}
          max={1}
          step={0.05}
          value={transparency}
          onChange={(value) => setState({ transparency: value })}
          thumbLabel="Transparency"
          color="violet"
          label={null}
        />
        <SegmentedControl
          size="xs"
          aria-label="See-through area"
          data={[
            { value: 'everywhere', label: 'Everywhere' },
            { value: 'near', label: 'Near the camera' },
          ]}
          value={area}
          onChange={(value) => setState({ area: value as SeeThroughArea })}
        />
        {area === 'near' && (
          <NumberInput
            size="xs"
            label="Metres from the camera"
            min={10}
            max={100_000}
            step={50}
            value={nearMetres}
            onChange={(value) => {
              if (Number(value) >= 10) setState({ nearMetres: Number(value) });
            }}
          />
        )}
        <Text size="xs" c="dimmed">
          The camera can go below the ground while this is on. The basemap, images and services on the ground turn
          see-through with it. An expanded layer in the Layers list sets the depth of its lines.
        </Text>
      </Stack>
    </PanelCard>
  );
}
