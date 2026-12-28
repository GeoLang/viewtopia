import { useEffect, useState } from 'react';
import { Button, Group, Select, Text } from '@mantine/core';
import { IconTarget } from '@tabler/icons-react';
import { useGeoJsonSources } from '../../lib/geojsonSources';
import { collectPoints } from '../../lib/pointData';

export interface PickedPoint {
  lon: number;
  lat: number;
  label: string;
}

function pointsOf(geojson: GeoJSON.FeatureCollection): PickedPoint[] {
  return collectPoints(geojson).map(({ position: [lon, lat], properties }, index) => ({
    lon,
    lat,
    label: String(properties.name ?? `Point ${index + 1}`),
  }));
}

interface PointLayerSelectProps {
  label: string;
  value: string | null;
  onChange: (layerId: string | null, points: PickedPoint[]) => void;
}

export function PointLayerSelect({ label, value, onChange }: PointLayerSelectProps) {
  const layers = useGeoJsonSources()
    .map(({ id, name, geojson }) => ({ id, name, points: pointsOf(geojson) }))
    .filter(({ points }) => points.length > 0);
  return (
    <Select
      size="xs"
      label={label}
      placeholder={layers.length > 0 ? 'Pick a point layer' : 'No point layers'}
      data={layers.map(({ id, name, points }) => ({ value: id, label: `${name} (${points.length})` }))}
      value={value}
      onChange={(id) => onChange(id, layers.find((layer) => layer.id === id)?.points ?? [])}
      clearable
    />
  );
}

interface PointPickerProps {
  label: string;
  points: PickedPoint[];
  onChange: (points: PickedPoint[]) => void;
  /** null when only a click sets the point */
  layerLabel: string | null;
}

export function PointPicker({ label, points, onChange, layerLabel }: PointPickerProps) {
  const [isPicking, setIsPicking] = useState(false);
  const [layerId, setLayerId] = useState<string | null>(null);

  useEffect(() => {
    if (!isPicking) return;
    const handler = (event: Event) => {
      const { lat, lng } = (event as CustomEvent<{ lat: number; lng: number }>).detail;
      setLayerId(null);
      setIsPicking(false);
      onChange([{ lat, lon: lng, label }]);
    };
    window.addEventListener('viewtopia:map:click', handler);
    return () => window.removeEventListener('viewtopia:map:click', handler);
  }, [isPicking, label, onChange]);

  const [first] = points;
  const picked =
    points.length > 1 ? `${points.length} points` : first && `${first.lat.toFixed(5)}, ${first.lon.toFixed(5)}`;
  return (
    <>
      <Group gap="xs">
        <Button
          size="xs"
          variant={isPicking ? 'filled' : 'light'}
          leftSection={<IconTarget size={14} />}
          onClick={() => setIsPicking(!isPicking)}
        >
          {label}
        </Button>
        <Text size="xs" c="dimmed">
          {isPicking ? 'Click the map.' : (picked ?? 'Not set')}
        </Text>
      </Group>
      {layerLabel && (
        <PointLayerSelect
          label={layerLabel}
          value={layerId}
          onChange={(id, layerPoints) => {
            setLayerId(id);
            setIsPicking(false);
            onChange(layerPoints);
          }}
        />
      )}
    </>
  );
}
