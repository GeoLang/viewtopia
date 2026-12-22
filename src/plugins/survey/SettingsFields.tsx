import { Group, Select, SimpleGrid, Switch, Text, TextInput } from '@mantine/core';
import type { Deed, GroundSettings } from './deed';

const HEIGHT_UNITS = [
  { value: 'metre', label: 'Metre' },
  { value: 'us-survey-foot', label: 'US survey foot' },
  { value: 'foot', label: 'International foot' },
];

interface SettingsFieldsProps {
  deed: Deed;
  onChange: (changes: Partial<Deed>) => void;
}

export function SettingsFields({ deed, onChange }: SettingsFieldsProps) {
  const { ground } = deed;
  const changeGround = (changes: Partial<GroundSettings>) =>
    onChange({ ground: { ...ground, ...changes } });
  return (
    <>
      <Group grow align="flex-end">
        <Select
          size="xs"
          label="Azimuths from"
          data={[
            { value: 'north', label: 'North' },
            { value: 'south', label: 'South' },
          ]}
          value={deed.azimuthsFrom}
          allowDeselect={false}
          onChange={(value) => onChange({ azimuthsFrom: value as Deed['azimuthsFrom'] })}
        />
        <TextInput
          size="xs"
          label="Rotate bearings right"
          placeholder={'0°30\'16"'}
          value={deed.rotation}
          onChange={(event) => onChange({ rotation: event.currentTarget.value })}
        />
        <Select
          size="xs"
          label="Adjust"
          data={[
            { value: 'none', label: 'Not adjusted' },
            { value: 'compass', label: 'Compass rule' },
            { value: 'transit', label: 'Transit rule' },
          ]}
          value={deed.adjustment}
          allowDeselect={false}
          onChange={(value) => onChange({ adjustment: value as Deed['adjustment'] })}
        />
      </Group>
      <Switch
        size="xs"
        label="45.3040 is 45°30'40&quot;"
        checked={deed.packedAngles}
        onChange={(event) => onChange({ packedAngles: event.currentTarget.checked })}
      />
      <Switch
        size="xs"
        label="Ground distances"
        checked={ground.distances !== 'grid'}
        onChange={(event) =>
          changeGround({ distances: event.currentTarget.checked ? 'groundByHeights' : 'grid' })
        }
      />
      {ground.distances === 'grid' ? (
        <Text size="xs" c="dimmed">
          Distances are taken as grid distances.
        </Text>
      ) : (
        <SimpleGrid cols={ground.distances === 'groundByHeights' ? 4 : 2} spacing="xs">
          <Select
            size="xs"
            label="Factor from"
            data={[
              { value: 'groundByHeights', label: 'Heights' },
              { value: 'groundByFactor', label: 'Project factor' },
            ]}
            value={ground.distances}
            allowDeselect={false}
            onChange={(value) =>
              changeGround({ distances: value as GroundSettings['distances'] })
            }
          />
          {ground.distances === 'groundByHeights' ? (
            <>
              <TextInput
                size="xs"
                label="Above sea level"
                value={ground.heightAboveGeoid}
                onChange={(event) => changeGround({ heightAboveGeoid: event.currentTarget.value })}
              />
              <TextInput
                size="xs"
                label="Geoid height"
                value={ground.geoidHeight}
                onChange={(event) => changeGround({ geoidHeight: event.currentTarget.value })}
              />
              <Select
                size="xs"
                label="Height unit"
                placeholder="Pick a unit"
                data={HEIGHT_UNITS}
                value={ground.heightUnit}
                onChange={(value) => changeGround({ heightUnit: value })}
              />
            </>
          ) : (
            <TextInput
              size="xs"
              label="Project factor"
              placeholder="0.99995"
              value={ground.projectFactor}
              onChange={(event) => changeGround({ projectFactor: event.currentTarget.value })}
            />
          )}
        </SimpleGrid>
      )}
    </>
  );
}
