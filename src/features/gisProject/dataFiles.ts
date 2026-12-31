import { unzipSync } from 'fflate';
import { parseImport, IMPORT_FORMATS, VECTOR_IMPORT_FORMATS } from '../../lib/importGeoJson';
import { lonLatFeatures, leftOutNote } from '../../lib/lonLatFeatures';
import { filePath } from '../../lib/folderFiles';
import { importVectorFiles } from '../../duckdb/importVector';
import { geodatabaseFeatures, geodatabaseLayers, geodatabasesIn } from '../geodatabase/geodatabases';
import { baseName, extensionOf, filesBeside, stemOf, type DataFile } from './filePaths';
import type { LayerSource } from './gisProject';

type FileSource = Extract<LayerSource, { kind: 'file' }>;

export interface LoadedFeatures {
  geojson: GeoJSON.FeatureCollection;
  losses: string[];
}

const stepsOf = (path: string) =>
  path
    .toLowerCase()
    .split(/[\\/]/)
    .filter((step) => step !== '' && step !== '.' && step !== '..');

export function unzipped(bytes: Uint8Array): Record<string, Uint8Array> {
  return unzipSync(bytes, { filter: ({ name }) => !name.endsWith('/') && !name.startsWith('__MACOSX/') });
}

export async function withZipContents(files: File[]): Promise<DataFile[]> {
  const contents: DataFile[] = [];
  for (const file of files) {
    contents.push({ path: filePath(file), file });
    if (extensionOf(file.name) !== 'zip') continue;
    for (const [path, bytes] of Object.entries(unzipped(new Uint8Array(await file.arrayBuffer())))) {
      contents.push({ path, file: new File([bytes as BlobPart], baseName(path)) });
    }
  }
  return contents;
}

function sharedSteps(one: string, other: string): number {
  const [left, right] = [stepsOf(one).reverse(), stepsOf(other).reverse()];
  const different = left.findIndex((step, index) => step !== right[index]);
  return different < 0 ? left.length : different;
}

export function closestPath(files: DataFile[], path: string): DataFile | undefined {
  return files
    .filter((file) => sharedSteps(file.path, path) > 0)
    .sort((one, other) => sharedSteps(other.path, path) - sharedSteps(one.path, path))[0];
}

const isReadable = (path: string) =>
  [...IMPORT_FORMATS, ...VECTOR_IMPORT_FORMATS].includes(`.${extensionOf(path)}`) &&
  !['zip', 'dbf', 'shx', 'prj', 'cpg'].includes(extensionOf(path));

async function featuresOf(data: DataFile, files: DataFile[], layerName: string | null): Promise<LoadedFeatures | null> {
  const extension = extensionOf(data.path);
  if (IMPORT_FORMATS.includes(`.${extension}`)) {
    const { skippedRowCount, ...parsed } = parseImport(data.file.name, await data.file.text());
    const { geojson, leftOutCount } = await lonLatFeatures(parsed);
    const losses = [skippedRowCount > 0 ? `${skippedRowCount} rows have no position.` : '', lossOf(leftOutCount)];
    return { geojson, losses: losses.filter(Boolean) };
  }
  const sidecars = extension === 'shp' ? filesBeside(data, files) : [];
  const wanted = extension === 'gpkg' ? layerName : null;
  const { layers, problems } = await importVectorFiles(
    [data, ...sidecars.filter(({ path }) => ['dbf', 'shx', 'prj', 'cpg'].includes(extensionOf(path)))].map(({ file }) => file),
    undefined,
    wanted,
  );
  const failure = problems.find(({ level }) => level === 'error');
  if (failure) throw new Error(`${data.file.name}: ${failure.message}`);
  if (layers.length === 0) return null;
  const { geojson, leftOutCount } = await lonLatFeatures(layers[0].geojson);
  const others = firstLayerNote(data.file.name, layers.length);
  return { geojson, losses: [...problems.map(({ message }) => message), ...others, lossOf(leftOutCount)].filter(Boolean) };
}

const lossOf = (leftOutCount: number) => leftOutNote(leftOutCount).replace(/^, /, '');

const firstLayerNote = (fileName: string, layerCount: number) =>
  layerCount > 1 ? [`${fileName} has ${layerCount} layers, and the first one is used.`] : [];

async function featuresInGeodatabase({ path, layerName }: FileSource, files: DataFile[]): Promise<LoadedFeatures | null> {
  const geodatabase = geodatabasesIn(files).find(({ name }) => name.toLowerCase() === stemOf(path));
  if (!geodatabase) return null;
  const names = (await geodatabaseLayers(geodatabase)).map(({ name }) => name);
  const name = layerName === null ? names[0] : names.find((listed) => listed.toLowerCase() === layerName.toLowerCase());
  if (!name) throw new Error(`${baseName(path)} has no layer ${layerName}. It has ${names.join(', ')}.`);
  const stored = await geodatabaseFeatures(geodatabase, name);
  if (!stored) throw new Error(`${name} is a table without geometry.`);
  if (stored.features.length === 0) throw new Error(`${name} has no features.`);
  const { geojson, leftOutCount } = await lonLatFeatures(stored);
  const note = layerName === null ? firstLayerNote(baseName(path), names.length) : [];
  return { geojson, losses: [...note, lossOf(leftOutCount)].filter(Boolean) };
}

export async function fileFeatures(source: FileSource, files: DataFile[]): Promise<LoadedFeatures | null> {
  if (extensionOf(source.path) === 'gdb') {
    const stored = await featuresInGeodatabase(source, files);
    if (stored) return stored;
  }
  const exact = closestPath(files, source.path);
  if (exact && !isReadable(exact.path)) {
    throw new Error(`Files of the type .${extensionOf(exact.path)} are not read. Save it as a GeoPackage.`);
  }
  const readable = files.filter(({ path }) => isReadable(path));
  // an export of the layer takes the place of a file the browser cannot read
  const exported = readable.filter(({ path }) => stemOf(path) === (source.layerName ?? stemOf(source.path)).toLowerCase());
  const packages = source.layerName ? readable.filter(({ path }) => extensionOf(path) === 'gpkg') : [];
  for (const candidate of new Set([...(exact ? [exact] : []), ...exported, ...packages])) {
    const features = await featuresOf(candidate, files, source.layerName);
    if (features) return features;
  }
  return null;
}
