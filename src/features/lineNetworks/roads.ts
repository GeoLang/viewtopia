import { groundLength } from './groundLength';
import { joinLines, linesOf } from './joinLines';
import { shortestPath } from './lineNetwork';

export interface Road {
  name: string;
  coordinates: GeoJSON.Position[];
  lengthMeters: number;
}

export interface LayerRoads {
  roads: Road[];
  /** names of the roads whose lines do not make one line without branches or gaps */
  notOneLine: string[];
}

export interface RoadOptions {
  /** the column with the road's name, null when the whole layer is one road */
  nameColumn: string | null;
  layerName: string;
  joinMeters: number;
  startsAtOtherEnd: boolean;
}

/** null when the lines branch, have a gap or make a loop. */
function oneLine(lines: GeoJSON.Feature[], joinMeters: number): GeoJSON.Position[] | null {
  const network = joinLines({ type: 'FeatureCollection', features: lines }, joinMeters);
  const edgeCounts = network.junctions.map(() => 0);
  for (const { from, to } of network.edges) {
    edgeCounts[from]++;
    edgeCounts[to]++;
  }
  const ends = edgeCounts.flatMap((count, junction) => (count === 1 ? [junction] : []));
  if (ends.length !== 2) return null;
  const path = shortestPath(network, ends[0], ends[1]);
  if (path?.steps.length !== network.edges.length) return null;
  const forwardCount = path.steps.filter(({ isForward }) => isForward).length;
  const isForward = forwardCount * 2 >= path.steps.length;
  return isForward ? path.coordinates : [...path.coordinates].reverse();
}

export function roadsOfLayer(
  layer: GeoJSON.FeatureCollection,
  { nameColumn, layerName, joinMeters, startsAtOtherEnd }: RoadOptions,
): LayerRoads {
  const linesByName = new Map<string, GeoJSON.Feature[]>();
  for (const feature of layer.features) {
    if (linesOf(feature.geometry).length === 0) continue;
    const value = nameColumn === null ? layerName : feature.properties?.[nameColumn];
    if (value === undefined || value === null || value === '') continue;
    const name = String(value);
    linesByName.set(name, [...(linesByName.get(name) ?? []), feature]);
  }
  const roads: Road[] = [];
  const notOneLine: string[] = [];
  for (const [name, lines] of linesByName) {
    const line = oneLine(lines, joinMeters);
    if (!line) {
      notOneLine.push(name);
      continue;
    }
    const coordinates = startsAtOtherEnd ? [...line].reverse() : line;
    roads.push({ name, coordinates, lengthMeters: groundLength(coordinates) });
  }
  return { roads, notOneLine };
}

export interface RoadRange {
  fromKm: number;
  /** null for one position */
  toKm: number | null;
  label: string;
}

// "2,5" is refused, since a decimal comma reads like the comma before a label
const KM = String.raw`(\d+(?:\.\d+)?)(?![.,]?\d)`;
const RANGE_LINE = new RegExp(String.raw`^${KM}(?:\s*(?:-|to)\s*${KM})?(?:\s*[,;\s]\s*(.*))?$`);

/** One position or range per line, as in "2.4" or "2.4-3.1, cracks". */
export function parseRanges(text: string): RoadRange[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => {
      const [, from, to, label] = RANGE_LINE.exec(line) ?? [];
      if (from === undefined) throw new Error(`"${line}" is not a km or a range of km, such as 2.4-3.1`);
      const range = { fromKm: Number(from), toKm: to === undefined ? null : Number(to), label: label ?? '' };
      if (range.toKm !== null && range.toKm <= range.fromKm) {
        throw new Error(`"${line}" has to end after it starts`);
      }
      return range;
    });
}
