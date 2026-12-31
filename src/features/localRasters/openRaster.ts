import { RASTER_FORMATS, WORLD_FILE_FORMATS, type RasterStyle } from '../gisProject/rasterStyle';
import { extensionOf, filesBeside, type DataFile } from '../gisProject/filePaths';
import { imageCorners, parseWorldFile } from '../../overlay/worldFile';
import {
  NotDrawnLocallyError,
  openAsciiGrid,
  openFloatGrid,
  openPicture,
  openTiff,
  type Placement,
  type RasterFile,
} from './rasterFile';

export const TIFF_FORMATS = ['tif', 'tiff'];
const PICTURE_FORMATS = ['png', 'jpg', 'jpeg'];

export interface RasterFiles {
  path: string;
  file: File;
  header: File | null;
  worldFile: File | null;
  projection: File | null;
}

export interface RasterDescription {
  files: RasterFiles;
  // of the project, for a file that does not say its own
  crs: string | null;
  style: RasterStyle | null;
}

export function rasterFiles(data: DataFile, files: DataFile[]): RasterFiles {
  const beside = filesBeside(data, files);
  const withExtension = (...extensions: string[]) =>
    beside.find(({ path }) => extensions.includes(extensionOf(path)))?.file ?? null;
  return {
    path: data.path,
    file: data.file,
    header: withExtension('hdr'),
    worldFile: withExtension(...WORLD_FILE_FORMATS),
    projection: withExtension('prj'),
  };
}

function openFile({ path, file, header }: RasterFiles): Promise<RasterFile> {
  const extension = extensionOf(path);
  if (TIFF_FORMATS.includes(extension)) return openTiff(file);
  if (PICTURE_FORMATS.includes(extension)) return openPicture(file);
  if (extension === 'asc') return openAsciiGrid(file);
  if (extension === 'flt') {
    if (!header) throw new Error(`${file.name} needs its .hdr file.`);
    return openFloatGrid(file, header);
  }
  const reason = RASTER_FORMATS.includes(extension) ? 'are read on the server only' : 'are not read';
  throw new NotDrawnLocallyError(`Files of the type .${extension} ${reason}.`);
}

function worldFilePlacement(text: string, { width, height }: { width: number; height: number }): Placement {
  const world = parseWorldFile(text);
  const [[left, top]] = imageCorners(world, width, height);
  return [left, world.scaleX, world.skewX, top, world.skewY, world.scaleY];
}

const MEBIBYTE = 2 ** 20;
// 8192 x 8192 heights of 32 bits
export const MOST_UNTILED_BYTES = 256 * MEBIBYTE;

function sizeProblem({ levels }: RasterFile): string | null {
  const coarsest = levels[levels.length - 1];
  const isLarge = ({ bytes }: { bytes: number }) => bytes > MOST_UNTILED_BYTES;
  if (!isLarge(coarsest) && levels.every((level) => level.isTiled || !isLarge(level))) return null;
  const [{ bytes }] = levels;
  const size = `${Math.round(bytes / MEBIBYTE).toLocaleString('en')} MB of cells`;
  return `It has ${size} without tiles and overviews, and the browser draws such files up to ${MOST_UNTILED_BYTES / MEBIBYTE} MB.`;
}

export interface OpenedRaster {
  file: RasterFile;
  placement: Placement;
  crs: string;
}

export async function openRaster({ files, crs: projectCrs }: RasterDescription): Promise<OpenedRaster> {
  const file = await openFile(files);
  const problem = sizeProblem(file);
  if (problem) throw new NotDrawnLocallyError(problem);
  const written = await files.worldFile?.text();
  const placement = file.placement ?? (written === undefined ? null : worldFilePlacement(written, file.levels[0]));
  if (!placement) throw new Error(`${files.file.name} does not say where it lies. Add its world file, such as .tfw.`);
  const crs = file.crs ?? projectCrs ?? (await files.projection?.text())?.trim();
  if (!crs) throw new Error(`${files.file.name} does not say its coordinate system. Add its .prj file.`);
  return { file, placement, crs };
}
