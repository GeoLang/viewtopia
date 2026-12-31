import { firstKnownCrs } from '../../overlay/projicio';
import { baseName, type DataFile } from '../gisProject/filePaths';

export interface Geodatabase {
  name: string;
  files: Map<string, File>;
}

export interface GeodatabaseRequest {
  files: Map<string, File>;
  // null lists the layers
  layer: string | null;
}

interface ListedLayer {
  name: string;
  tableFile: string;
  isTableWithoutGeometry: boolean;
}

export interface StoredLayer {
  name: string;
  byteSize: number;
  isTableWithoutGeometry: boolean;
}

export type GeodatabaseReply =
  | { listed: ListedLayer[] }
  | { layer: { hasGeometry: boolean; crsCandidates: string[] } }
  | { featuresText: string }
  | { isComplete: true }
  | { problem: string };

const CATALOG_FILE = /(^|[\\/])a00000001\.gdbtable$/i;

export const isGeodatabaseCatalog = (path: string) => CATALOG_FILE.test(path);

const folderOf = (path: string) => path.slice(0, path.length - baseName(path).length).replace(/[\\/]$/, '');

export function geodatabasesIn(files: DataFile[], nameWithoutFolder = ''): Geodatabase[] {
  const folders = files.filter(({ path }) => isGeodatabaseCatalog(path)).map(({ path }) => folderOf(path));
  return folders.map((folder) => ({
    name: (baseName(folder) || nameWithoutFolder).replace(/\.gdb$/i, ''),
    files: new Map(
      files.filter(({ path }) => folderOf(path) === folder).map(({ path, file }) => [baseName(path).toLowerCase(), file]),
    ),
  }));
}

function askWorker(request: GeodatabaseRequest, take: (reply: GeodatabaseReply) => void): Promise<void> {
  // a worker for each layer, since a wasm module never gives memory back
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return new Promise<void>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<GeodatabaseReply>) => {
      if ('isComplete' in data) resolve();
      else if ('problem' in data) reject(new Error(data.problem));
      else take(data);
    };
    worker.onerror = ({ message }) => reject(new Error(message || 'The browser stopped reading. It may be out of memory.'));
    worker.postMessage(request);
  }).finally(() => worker.terminate());
}

export async function geodatabaseLayers({ files }: Geodatabase): Promise<StoredLayer[]> {
  const layers: StoredLayer[] = [];
  await askWorker({ files, layer: null }, (reply) => {
    if (!('listed' in reply)) return;
    for (const { name, tableFile, isTableWithoutGeometry } of reply.listed) {
      const file = files.get(tableFile);
      if (!file) throw new Error(`${name}: ${tableFile} is missing`);
      layers.push({ name, byteSize: file.size, isTableWithoutGeometry });
    }
  });
  return layers;
}

export async function geodatabaseFeatures({ files }: Geodatabase, layer: string): Promise<GeoJSON.FeatureCollection | null> {
  const features: GeoJSON.Feature[] = [];
  const crsCandidates: string[] = [];
  let hasGeometry = false;
  await askWorker({ files, layer }, (reply) => {
    if ('layer' in reply) {
      hasGeometry = reply.layer.hasGeometry;
      crsCandidates.push(...reply.layer.crsCandidates);
    }
    if ('featuresText' in reply) for (const feature of JSON.parse(reply.featuresText)) features.push(feature);
  });
  if (!hasGeometry) return null;
  const collection: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features };
  if (crsCandidates.length === 0) return collection;
  const name = await firstKnownCrs(crsCandidates);
  if (!name) throw new Error(`Its coordinate system is not known: ${crsCandidates.join(', ')}`);
  return { ...collection, crs: { type: 'name', properties: { name } } } as GeoJSON.FeatureCollection;
}
