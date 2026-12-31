import { unzipSync } from 'fflate';
import { filePath, isInFolder } from '../../lib/folderFiles';
import type { ImportProblem } from '../../duckdb/importVector';
import { ALL_IMPORT_FORMATS } from '../../lib/importGeoJson';
import { withZipContents } from '../gisProject/dataFiles';
import { extensionOf } from '../gisProject/filePaths';
import { geodatabaseFeatures, geodatabasesIn, isGeodatabaseCatalog, type Geodatabase, type StoredLayer } from './geodatabases';

async function hasGeodatabase(zip: File): Promise<boolean> {
  const names: string[] = [];
  const bytes = new Uint8Array(await zip.arrayBuffer());
  try {
    unzipSync(bytes, { filter: ({ name }) => names.push(name) < 0 });
  } catch {
    // the layer import reports a zip that cannot be read
    return false;
  }
  return names.some(isGeodatabaseCatalog);
}

export async function geodatabasesAmong(files: File[]): Promise<{ geodatabases: Geodatabase[]; otherFiles: File[] }> {
  const inFolders = geodatabasesIn(files.filter(isInFolder).map((file) => ({ path: filePath(file), file })));
  const geodatabases = [...inFolders];
  const taken = new Set(inFolders.flatMap(({ files }) => [...files.values()]));
  const otherFiles: File[] = [];
  for (const file of files.filter((file) => !taken.has(file))) {
    if (extensionOf(file.name) !== 'zip' || !(await hasGeodatabase(file))) {
      otherFiles.push(file);
      continue;
    }
    const contents = (await withZipContents([file])).slice(1);
    const zipped = geodatabasesIn(contents, file.name.replace(/\.zip$/i, ''));
    const stored = new Set(zipped.flatMap(({ files }) => [...files.values()]));
    geodatabases.push(...zipped);
    for (const { path, file } of contents) {
      if (!stored.has(file) && ALL_IMPORT_FORMATS.includes(`.${extensionOf(path)}`)) otherFiles.push(file);
    }
  }
  return { geodatabases, otherFiles };
}

export interface GeodatabaseImport {
  layers: { name: string; geojson: GeoJSON.FeatureCollection }[];
  problems: ImportProblem[];
}

export async function importGeodatabase(geodatabase: Geodatabase, storedLayers: StoredLayer[]): Promise<GeodatabaseImport> {
  const layers: GeodatabaseImport['layers'] = [];
  const problems: ImportProblem[] = [];
  const tables: string[] = [];
  const emptyLayers: string[] = [];
  for (const { name, isTableWithoutGeometry } of storedLayers) {
    try {
      const geojson = isTableWithoutGeometry ? null : await geodatabaseFeatures(geodatabase, name);
      if (!geojson) tables.push(name);
      else if (geojson.features.length === 0) emptyLayers.push(name);
      else layers.push({ name, geojson });
    } catch (failure) {
      problems.push({ file: name, message: failure instanceof Error ? failure.message : String(failure), level: 'error' });
    }
  }
  const leaveOut = (kind: string, names: string[]) => {
    if (names.length === 0) return;
    problems.push({ file: geodatabase.name, message: `${kind} are left out: ${names.join(', ')}`, level: 'warning' });
  };
  leaveOut('tables without geometry', tables);
  leaveOut('layers without features', emptyLayers);
  return { layers, problems };
}
