import { unzipSync, zipSync } from 'fflate';
import { authHeaders, noticeRefusal } from '../../lib/apiAuth';
import { HAS_SERVER } from '../../lib/deployment';
import { parseImport, IMPORT_FORMATS, VECTOR_IMPORT_FORMATS } from '../../lib/importGeoJson';
import { lonLatFeatures, leftOutNote } from '../../lib/lonLatFeatures';
import { filePath } from '../../lib/folderFiles';
import { importVectorFiles } from '../../duckdb/importVector';
import type { LayerSource } from './gisProject';

export interface DataFile {
  // with its folder when it came out of a zip or a folder
  path: string;
  file: File;
}

export interface ProjectData {
  files: DataFile[];
  // the layers a project reads from each geodatabase, so one upload converts them all
  geodatabaseLayers: Map<string, string[]>;
  convertedGeodatabases: Map<string, Promise<File | null>>;
}

type FileSource = Extract<LayerSource, { kind: 'file' }>;

export interface LoadedFeatures {
  geojson: GeoJSON.FeatureCollection;
  losses: string[];
}

const GEODATABASE_URL = '/tiles/v1/geodatabases/geopackage';

const stepsOf = (path: string) =>
  path
    .toLowerCase()
    .split(/[\\/]/)
    .filter((step) => step !== '' && step !== '.' && step !== '..');
export const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;
export const extensionOf = (path: string) => /\.([^./\\]+)$/.exec(path)?.[1].toLowerCase() ?? '';
export const stemOf = (path: string) => baseName(path).replace(/\.[^.]+$/, '').toLowerCase();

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

const folderAndStem = (path: string) => path.toLowerCase().replace(/\.[^.\\/]+$/, '');

export function filesBeside(data: DataFile, files: DataFile[]): DataFile[] {
  return files.filter(({ path }) => path !== data.path && folderAndStem(path) === folderAndStem(data.path));
}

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
  const others = layers.length > 1 ? [`${data.file.name} has ${layers.length} layers, and the first one is used.`] : [];
  return { geojson, losses: [...problems.map(({ message }) => message), ...others, lossOf(leftOutCount)].filter(Boolean) };
}

const lossOf = (leftOutCount: number) => leftOutNote(leftOutCount).replace(/^, /, '');

const folderOf = (source: FileSource) => baseName(source.path).toLowerCase();
const isGeodatabase = (source: LayerSource): source is FileSource =>
  source.kind === 'file' && extensionOf(source.path) === 'gdb';

export function projectData(files: DataFile[], sources: LayerSource[]): ProjectData {
  const geodatabaseLayers = new Map<string, string[]>();
  for (const source of sources.filter(isGeodatabase)) {
    const layers = geodatabaseLayers.get(folderOf(source)) ?? [];
    if (source.layerName) geodatabaseLayers.set(folderOf(source), [...layers, source.layerName]);
  }
  return { files, geodatabaseLayers, convertedGeodatabases: new Map() };
}

async function convertGeodatabase({ files, geodatabaseLayers }: ProjectData, folder: string): Promise<File | null> {
  const inside = files.filter(({ path }) => stepsOf(path).slice(0, -1).includes(folder));
  if (inside.length === 0) return null;
  if (!HAS_SERVER) throw new Error('A file geodatabase is converted by a server, and this page has none. Save the layer as a GeoPackage.');
  const headers = authHeaders();
  if (!headers.Authorization) throw new Error('Sign in to read a file geodatabase, the server converts it.');
  const entries: Record<string, Uint8Array> = {};
  for (const { path, file } of inside) {
    entries[`${folder}/${baseName(path)}`] = new Uint8Array(await file.arrayBuffer());
  }
  const form = new FormData();
  for (const layer of geodatabaseLayers.get(folder) ?? []) form.append('layer', layer);
  form.append('file', new Blob([zipSync(entries, { level: 1 }) as BlobPart]), 'geodatabase.zip');
  const response = await fetch(GEODATABASE_URL, { method: 'POST', headers, body: form });
  noticeRefusal(response.status);
  if (!response.ok) {
    const answer = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(answer?.error ?? `The server could not convert the geodatabase (HTTP ${response.status}).`);
  }
  return new File([await response.arrayBuffer()], `${folder}.gpkg`);
}

async function geodatabaseFeatures(source: FileSource, data: ProjectData): Promise<LoadedFeatures | null> {
  const folder = folderOf(source);
  const conversion = data.convertedGeodatabases.get(folder) ?? convertGeodatabase(data, folder);
  data.convertedGeodatabases.set(folder, conversion);
  const file = await conversion;
  return file && featuresOf({ path: file.name, file }, [], source.layerName);
}

export async function fileFeatures(source: FileSource, data: ProjectData): Promise<LoadedFeatures | null> {
  const { files } = data;
  if (isGeodatabase(source)) {
    const converted = await geodatabaseFeatures(source, data);
    if (converted) return converted;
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
