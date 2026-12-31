import type { ImportStatus } from '../../lib/importFiles';
import { addAreaLayer } from './addAreaLayer';
import type { AreaLevel } from './areas';
import { joinBestEdition } from './joinByAreaCode';
import type { StatisticsValue } from './statistics';

const VALUE = 'value';

interface StatisticsLayer {
  name: string;
  credit: string;
  level: AreaLevel;
  period: string;
  values: StatisticsValue[];
}

export async function addStatistics({ name, credit, level, period, values }: StatisticsLayer): Promise<ImportStatus> {
  const rows = values.filter((entry) => entry.period === period);
  const { drawn, matchedCount, unmatched, credit: outlineCredit } = joinBestEdition(rows, await level.editions());
  if (matchedCount === 0) throw new Error('No area of the table has an outline.');

  const features = drawn.map(
    ({ row, outline }): GeoJSON.Feature => ({
      type: 'Feature',
      geometry: outline.geometry,
      properties: { code: row.areaCode, name: row.areaName, period, [VALUE]: row.value },
    }),
  );
  const layerName = `${period} ${name}`;
  addAreaLayer({ name: layerName, attribution: `${credit}, ${outlineCredit}`, features, valueField: VALUE, view: level.view });

  const report = `${matchedCount} of ${rows.length} areas matched: ${layerName}`;
  const missing = unmatched.map(({ areaName }) => areaName).join(', ');
  return { text: missing ? `${report}. No outline for ${missing}` : report, failed: false };
}
