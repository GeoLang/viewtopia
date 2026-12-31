import { unzipSync } from 'fflate';
import { tooLargeForBrowser } from '../tilesets/api';
import { readArcgisDocument, readArcgisProject } from './arcgisPro';
import { unzipped, withZipContents } from './dataFiles';
import { baseName, extensionOf, type DataFile } from './filePaths';
import type { GisProject } from './gisProject';
import { readQgisProject } from './qgisProject';
import { isWebMap, readWebMap } from './webMap';

export const PROJECT_FORMATS = ['.qgz', '.qgs', '.qlr', '.aprx', '.mapx', '.lyrx'];
const LAYER_FILE_FORMATS = ['.qlr', '.lyrx'];

const formatOf = (name: string) => `.${extensionOf(name)}`;
const isProjectName = (name: string) => PROJECT_FORMATS.includes(formatOf(name)) && !name.startsWith('__MACOSX/');

async function hasProject(file: File): Promise<boolean> {
  if (isProjectName(file.name)) return true;
  if (tooLargeForBrowser(file)) return false;
  if (formatOf(file.name) === '.json') return isWebMap(await file.text());
  if (formatOf(file.name) !== '.zip') return false;
  const names: string[] = [];
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    unzipSync(bytes, { filter: ({ name }) => names.push(name) < 0 });
  } catch {
    // the layer import reports a zip that cannot be read
    return false;
  }
  return names.some(isProjectName);
}

async function readProject(file: File): Promise<GisProject> {
  const name = baseName(file.name).replace(/\.[^.]+$/, '');
  const format = formatOf(file.name);
  if (format === '.qgz') {
    const entries = unzipped(new Uint8Array(await file.arrayBuffer()));
    const project = Object.keys(entries).find((path) => formatOf(path) === '.qgs');
    if (!project) throw new Error(`${file.name} has no .qgs file inside.`);
    return readQgisProject(new TextDecoder().decode(entries[project]), name);
  }
  if (format === '.aprx') return readArcgisProject(unzipped(new Uint8Array(await file.arrayBuffer())));
  const text = await file.text();
  if (format === '.json') return readWebMap(text, name);
  return format === '.qgs' || format === '.qlr' ? readQgisProject(text, name) : readArcgisDocument(text, name);
}

function joined(projects: GisProject[], areLayerFiles: boolean): GisProject {
  const programs = [...new Set(projects.map(({ program }) => program))].join(', ');
  const maps = projects.flatMap((project) => project.maps);
  if (!areLayerFiles || maps.length === 1) return { program: programs, maps };
  const names = maps.map(({ name }) => name).join(', ');
  return { program: programs, maps: [{ name: names, layers: maps.flatMap(({ layers }) => layers), extent: null }] };
}

export async function projectAmong(files: File[]): Promise<{ project: GisProject; files: DataFile[] } | null> {
  const areProjects = await Promise.all(files.map(hasProject));
  if (!areProjects.includes(true)) return null;
  const contents = await withZipContents(files);
  const projectFiles: File[] = [];
  for (const { path, file } of contents) {
    if (isProjectName(path) || (formatOf(path) === '.json' && isWebMap(await file.text()))) projectFiles.push(file);
  }
  const projects: GisProject[] = [];
  for (const file of projectFiles) projects.push(await readProject(file));
  const areLayerFiles = projectFiles.every(({ name }) => LAYER_FILE_FORMATS.includes(formatOf(name)));
  return {
    project: joined(projects, areLayerFiles),
    files: contents.filter(({ file }) => !projectFiles.includes(file)),
  };
}
