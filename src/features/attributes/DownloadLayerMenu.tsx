import { Button, Menu } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { csvOf } from '../../lib/csv';
import { downloadBytes } from '../../lib/downloadBytes';
import type { AgentLayer } from '../../store/agentLayers';
import { completeFeatures } from '../featureDisplay/featureFilter';
import { attributeColumns } from './attributes';

function csvCell(value: unknown): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'string') return value;
  return JSON.stringify(value);
}

export function layerCsv({ features }: GeoJSON.FeatureCollection): string {
  const columns = attributeColumns(features.map(({ properties }) => properties ?? {}));
  const hasPoints = features.some(({ geometry }) => geometry?.type === 'Point');
  const position = ({ geometry }: GeoJSON.Feature) =>
    geometry?.type === 'Point' ? geometry.coordinates.slice(0, 2) : ['', ''];
  return csvOf([
    [...(hasPoints ? ['longitude', 'latitude'] : []), ...columns],
    ...features.map((feature) => [
      ...(hasPoints ? position(feature) : []),
      ...columns.map((column) => csvCell(feature.properties?.[column])),
    ]),
  ]);
}

export function DownloadLayerMenu({ layer }: { layer: AgentLayer }) {
  const save = (text: string, extension: string, type: string) =>
    downloadBytes(new TextEncoder().encode(text), `${layer.name.replace(/[/\\]/g, '_')}.${extension}`, type);
  const geojson = completeFeatures(layer);
  return (
    <Menu shadow="md" withinPortal>
      <Menu.Target>
        <Button size="xs" variant="light" color="violet" leftSection={<IconDownload size={14} />}>
          Download
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item onClick={() => save(JSON.stringify(geojson), 'geojson', 'application/geo+json')}>GeoJSON</Menu.Item>
        <Menu.Item onClick={() => save(layerCsv(geojson), 'csv', 'text/csv')}>CSV</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
