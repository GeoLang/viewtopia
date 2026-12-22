import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function georgiaCounties() {
  const [header, ...lines] = readFileSync(join(process.cwd(), 'tests/fixtures/georgia.csv'), 'utf8')
    .trim()
    .split('\n');
  const names = header.trim().split(',');
  return lines.map((line) => {
    const values = line.split(',').map(Number);
    const properties = Object.fromEntries(names.map((name, index) => [name, values[index]]));
    return {
      type: 'Feature',
      properties,
      geometry: { type: 'Point', coordinates: [properties.Longitud, properties.Latitude] },
    };
  });
}
