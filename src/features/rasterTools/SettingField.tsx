import { ActionIcon, Button, Group, Input, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconMapPin, IconPlus, IconTrash } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { ReadyAsset } from '../../lib/tiletopiaAssets';
import { LayerClassField } from './LayerClassField';
import { LayerColumnField, OutlineField, RasterField, RastersField } from './InputFields';
import type { LayerColumn } from './layerShapes';
import { stopMapPointPick, useMapPointPick } from './mapPointPick';
import type { LonLat, NumberSetting, RasterOpSetting } from './rasterOps';
import {
  emptyRow,
  limitsText,
  rowColumns,
  settingShape,
  type NumberText,
  type SettingRow,
  type SettingValue,
} from './settings';

interface FieldProps<Value> {
  setting: RasterOpSetting;
  isRequired: boolean;
  value: Value;
  onChange: (value: Value) => void;
}

const COORDINATE_DECIMALS = 5;

function titleWithUnit(setting: RasterOpSetting | NumberSetting): string {
  return setting['x-unit'] ? `${setting.title}, ${setting['x-unit']}` : setting.title;
}

function pointText([longitude, latitude]: LonLat): string {
  return `${latitude.toFixed(COORDINATE_DECIMALS)}, ${longitude.toFixed(COORDINATE_DECIMALS)}`;
}

function NumberField({ setting, isRequired, value, onChange }: FieldProps<NumberText>) {
  return (
    <NumberInput
      size="xs"
      label={titleWithUnit(setting)}
      description={limitsText(setting)}
      withAsterisk={isRequired}
      allowDecimal={setting.type === 'number'}
      clampBehavior="none"
      min={setting.minimum}
      max={setting.maximum}
      value={value}
      onChange={onChange}
    />
  );
}

function ChoiceField({ setting, isRequired, value, onChange }: FieldProps<string>) {
  return (
    <Select
      size="xs"
      label={setting.title}
      withAsterisk={isRequired}
      placeholder={isRequired ? 'Pick one' : 'Optional'}
      allowDeselect={false}
      data={(setting.enum ?? []).map((option) => ({ value: option, label: option.replaceAll('_', ' ') }))}
      value={value || null}
      onChange={(option) => onChange(option ?? '')}
    />
  );
}

function TextField({ setting, isRequired, value, onChange }: FieldProps<string>) {
  return (
    <TextInput
      size="xs"
      label={setting.title}
      withAsterisk={isRequired}
      maxLength={setting.maxLength}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <ActionIcon size="sm" variant="subtle" color="gray" title={label} aria-label={label} onClick={onClick}>
      <IconTrash size={13} />
    </ActionIcon>
  );
}

function PickButton({
  setting,
  onPick,
  isDisabled = false,
  children,
}: {
  setting: RasterOpSetting;
  onPick: (point: LonLat) => void;
  isDisabled?: boolean;
  children: ReactNode;
}) {
  const { isPicking, startPicking } = useMapPointPick(onPick);
  return (
    <Button
      size="xs"
      fullWidth
      variant={isPicking ? 'light' : 'default'}
      color="violet"
      leftSection={<IconMapPin size={14} />}
      disabled={isDisabled}
      aria-label={`${setting.title}: pick on the map`}
      onClick={isPicking ? stopMapPointPick : startPicking}
    >
      {isPicking ? 'Click the map, Esc to stop' : children}
    </Button>
  );
}

function PointField({ setting, isRequired, value, onChange }: FieldProps<LonLat | null>) {
  const pick = (point: LonLat) => {
    onChange(point);
    stopMapPointPick();
  };
  return (
    <Input.Wrapper size="xs" label={setting.title} withAsterisk={isRequired}>
      {value && <Text size="xs">{pointText(value)}</Text>}
      <PickButton setting={setting} onPick={pick}>
        {value ? 'Pick another place' : 'Pick on the map'}
      </PickButton>
    </Input.Wrapper>
  );
}

function PointsField({ setting, isRequired, value, onChange }: FieldProps<LonLat[]>) {
  const isFull = value.length === setting.maxItems;
  const pick = (point: LonLat) => {
    onChange([...value, point]);
    if (value.length + 1 === setting.maxItems) stopMapPointPick();
  };
  return (
    <Input.Wrapper size="xs" label={setting.title} withAsterisk={isRequired}>
      {value.map((point, index) => (
        <Group key={index} gap={4} justify="space-between" wrap="nowrap">
          <Text size="xs">
            {index + 1}. {pointText(point)}
          </Text>
          <RemoveButton
            label={`Remove point ${index + 1} of ${setting.title}`}
            onClick={() => onChange(value.filter((_, other) => other !== index))}
          />
        </Group>
      ))}
      <PickButton setting={setting} onPick={pick} isDisabled={isFull}>
        {value.length > 0 ? 'Add places on the map' : 'Pick places on the map'}
      </PickButton>
    </Input.Wrapper>
  );
}

function RowsField({ setting, isRequired, value, onChange }: FieldProps<SettingRow[]>) {
  const columns = rowColumns(setting);
  const change = (index: number, cells: SettingRow) =>
    onChange(value.map((row, other) => (other === index ? { ...row, ...cells } : row)));
  return (
    <Input.Wrapper size="xs" label={setting.title} withAsterisk={isRequired}>
      <Stack gap={4}>
        {value.map((row, index) => (
          <Group key={index} gap={4} wrap="nowrap" align="flex-end">
            {columns.map(([name, column]) => (
              <NumberInput
                key={name}
                size="xs"
                flex={1}
                label={index === 0 ? titleWithUnit(column) : undefined}
                aria-label={`${column.title}, row ${index + 1}`}
                clampBehavior="none"
                hideControls
                value={row[name]}
                onChange={(text) => change(index, { [name]: text })}
              />
            ))}
            <RemoveButton
              label={`Remove row ${index + 1} of ${setting.title}`}
              onClick={() => onChange(value.filter((_, other) => other !== index))}
            />
          </Group>
        ))}
        <Button
          size="compact-xs"
          variant="subtle"
          color="violet"
          leftSection={<IconPlus size={13} />}
          disabled={value.length === setting.maxItems}
          onClick={() => onChange([...value, emptyRow(setting)])}
        >
          Add row
        </Button>
      </Stack>
    </Input.Wrapper>
  );
}

export function SettingField({
  setting,
  isRequired,
  value,
  onChange,
  rasters,
}: FieldProps<SettingValue> & { rasters: ReadyAsset[] }) {
  const shared = { setting, isRequired, onChange };
  switch (settingShape(setting)) {
    case 'number':
      return <NumberField {...shared} value={value as NumberText} />;
    case 'choice':
      return <ChoiceField {...shared} value={value as string} />;
    case 'text':
      return <TextField {...shared} value={value as string} />;
    case 'point':
      return <PointField {...shared} value={value as LonLat | null} />;
    case 'points':
      return <PointsField {...shared} value={value as LonLat[]} />;
    case 'rows':
      return <RowsField {...shared} value={value as SettingRow[]} />;
    case 'raster':
      return <RasterField {...shared} value={value as string} rasters={rasters} />;
    case 'rasters':
      return <RastersField {...shared} value={value as string[]} rasters={rasters} />;
    case 'layer-column':
      return <LayerColumnField {...shared} value={value as LayerColumn | null} />;
    case 'layer-class':
      return <LayerClassField {...shared} value={value as LayerColumn | null} />;
    case 'outline':
      return <OutlineField {...shared} value={value as string} />;
  }
}
