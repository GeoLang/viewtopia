import { Autocomplete, ScrollArea, Select, Stack, Text } from '@mantine/core';
import { useGeoJsonSources, type GeoJsonSource } from '../../lib/geojsonSources';
import { useColumnLabels } from '../../store/datasetSchemas';
import { useDrawStore } from '../../store/draw';
import { CLASS_COLUMN, classColumnsOf, classedShapes, DRAWN_LAYER_ID, isPlace } from './classShapes';
import type { LayerColumn } from './layerShapes';
import type { RasterOpSetting } from './rasterOps';

const LONGEST_CLASS = 100;
const DRAWN_LIST_HEIGHT = 180;

function DrawnClasses() {
  const drawn = useDrawStore((state) => state.features).filter(({ type }) => type !== 'LineString');
  const setProperties = useDrawStore((state) => state.setFeatureProperties);
  const classes = [...new Set(drawn.map(({ properties }) => properties?.[CLASS_COLUMN]?.trim()))].filter(
    (name): name is string => Boolean(name),
  );
  return (
    <ScrollArea.Autosize mah={DRAWN_LIST_HEIGHT}>
      <Stack gap={4}>
        {drawn.map(({ id, type, properties }, index) => (
          <Autocomplete
            key={id}
            size="xs"
            aria-label={`Class of place ${index + 1}`}
            leftSection={<Text size="xs">{index + 1}</Text>}
            placeholder={type === 'Point' ? 'Class of this point' : 'Class of this area'}
            maxLength={LONGEST_CLASS}
            data={classes}
            value={properties?.[CLASS_COLUMN] ?? ''}
            onChange={(name) => setProperties(id, { ...properties, [CLASS_COLUMN]: name })}
          />
        ))}
      </Stack>
    </ScrollArea.Autosize>
  );
}

function countsOfClasses(layer: GeoJsonSource, column: string): string {
  const counts = new Map<string, number>();
  for (const { class: name } of classedShapes(layer, column)) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => `${name} ${count}`).join(', ');
}

function LeftOut({ layer, column }: { layer: GeoJsonSource; column: string }) {
  const { features } = layer.geojson;
  const others = features.filter((feature) => !isPlace(feature)).length;
  const withoutClass = features.length - others - classedShapes(layer, column).length;
  const parts = [
    withoutClass > 0 && `${withoutClass} without a class`,
    others > 0 && `${others} that are neither points nor areas`,
  ].filter((part) => part !== false);
  if (parts.length === 0) return null;
  return (
    <Text size="xs" c="yellow">
      Left out of {features.length} shapes: {parts.join(', ')}.
    </Text>
  );
}

interface LayerClassFieldProps {
  setting: RasterOpSetting;
  isRequired: boolean;
  value: LayerColumn | null;
  onChange: (value: LayerColumn | null) => void;
}

export function LayerClassField({ setting, isRequired, value, onChange }: LayerClassFieldProps) {
  const layers = useGeoJsonSources().filter(({ geojson }) => geojson.features.some(isPlace));
  const { columnOptions } = useColumnLabels();
  const layer = layers.find(({ id }) => id === value?.layerId);
  const isDrawn = layer?.id === DRAWN_LAYER_ID;
  const column = value?.column ?? null;

  const pickLayer = (layerId: string | null) => {
    const picked = layers.find(({ id }) => id === layerId);
    if (!picked) return onChange(null);
    const hasClassColumn = picked.id === DRAWN_LAYER_ID || classColumnsOf(picked).includes(CLASS_COLUMN);
    onChange({ layerId: picked.id, column: hasClassColumn ? CLASS_COLUMN : null });
  };

  return (
    <>
      <Select
        size="xs"
        label={setting.title}
        placeholder={layers.length > 0 ? 'Pick a layer' : 'Draw points or areas, or add a layer'}
        disabled={layers.length === 0}
        withAsterisk={isRequired}
        allowDeselect={false}
        clearable={!isRequired}
        data={layers.map(({ id, name }) => ({ value: id, label: name }))}
        value={layer?.id ?? null}
        onChange={pickLayer}
      />
      {layer && !isDrawn && (
        <Select
          size="xs"
          aria-label="Column with the class"
          placeholder="Pick the column with the class"
          allowDeselect={false}
          data={columnOptions(classColumnsOf(layer))}
          value={column}
          onChange={(picked) => onChange({ layerId: layer.id, column: picked })}
        />
      )}
      {isDrawn && <DrawnClasses />}
      {layer && column && (
        <>
          <Text size="xs" c="dimmed" lineClamp={3}>
            {countsOfClasses(layer, column)}
          </Text>
          <LeftOut layer={layer} column={column} />
        </>
      )}
    </>
  );
}
