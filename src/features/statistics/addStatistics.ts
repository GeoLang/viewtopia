import { flyToBounds } from '../../lib/flyToBounds';
import type { ImportStatus } from '../../lib/importFiles';
import { randomUuid } from '../../lib/randomUuid';
import { useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import { applySymbology, buildGraduated, defaultGraduated, type GraduatedSymbology } from '../symbology/symbology';
import type { AreaLevel } from './areas';
import { joinByAreaCode } from './joinByAreaCode';
import type { StatisticsValue } from './statistics';

const VALUE = 'value';
const OUTLINE_COLOR = '#1e293b';

function areaColors(layer: AgentLayer): GraduatedSymbology | null {
  const symbology = defaultGraduated(layer, VALUE);
  // a few large countries leave equal classes almost empty
  return symbology?.method === 'equal' ? buildGraduated(layer, VALUE, 'quantile') : symbology;
}

interface StatisticsLayer {
  name: string;
  credit: string;
  level: AreaLevel;
  period: string;
  values: StatisticsValue[];
}

export async function addStatistics({ name, credit, level, period, values }: StatisticsLayer): Promise<ImportStatus> {
  const rows = values.filter((entry) => entry.period === period);
  const joins = (await level.editions()).map(({ outlines, credit: outlineCredit }) => ({ ...joinByAreaCode(rows, outlines), outlineCredit }));
  const { drawn, matchedCount, unmatched, outlineCredit } = joins.reduce((best, other) => (other.matchedCount > best.matchedCount ? other : best));
  if (matchedCount === 0) throw new Error('No area of the table has an outline.');

  const features = drawn.map(
    ({ row, geometry }): GeoJSON.Feature => ({
      type: 'Feature',
      geometry,
      properties: { code: row.areaCode, name: row.areaName, period, [VALUE]: row.value },
    }),
  );
  const layer: AgentLayer = {
    id: randomUuid(),
    name: `${period} ${name}`,
    color: OUTLINE_COLOR,
    style: { opacity: 0.8, lineWidth: 0.5 },
    geojson: { type: 'FeatureCollection', features },
    attribution: `${credit}, ${outlineCredit}`,
  };
  const symbology = areaColors(layer);
  useAgentLayerStore.getState().addLayer(symbology ? applySymbology(layer, symbology) : layer, false);
  flyToBounds(level.view);

  const report = `${matchedCount} of ${rows.length} areas matched: ${layer.name}`;
  const missing = unmatched.map(({ areaName }) => areaName).join(', ');
  return { text: missing ? `${report}. No outline for ${missing}` : report, failed: false };
}
