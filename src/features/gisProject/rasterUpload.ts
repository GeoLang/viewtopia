import { zipSync } from 'fflate';
import { fromBlob } from 'geotiff';
import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { authHeaders } from '../../lib/apiAuth';
import { HAS_SERVER } from '../../lib/deployment';
import { assetUrlWithTileKey, readAssetImageryBounds } from '../../lib/tiletopiaAssets';
import { uploadForm } from '../../lib/uploadForm';
import { closestPath, extensionOf, filesBeside, stemOf, type DataFile } from './dataFiles';
import type { LayerSource } from './gisProject';
import { RASTER_FORMATS, WORLD_FILE_FORMATS } from './rasterStyle';

type RasterSource = Extract<LayerSource, { kind: 'raster' }>;

export interface ProjectRaster {
  tilesUrl: string;
  bounds: LayerBounds;
}

const ASSETS_URL = '/tiles/v1/assets';
// tiletopia reads these with the files beside them, from one zip
const ZIPPED_FORMATS = ['asc', 'flt', 'img'];
const isRaster = ({ path }: DataFile) => RASTER_FORMATS.includes(extensionOf(path));

function rasterFile({ path }: RasterSource, files: DataFile[]): DataFile | null {
  const exact = closestPath(files, path);
  if (exact && isRaster(exact)) return exact;
  const exported = files.find((file) => isRaster(file) && stemOf(file.path) === stemOf(path));
  if (exported) return exported;
  if (exact) throw new Error(`Rasters of the type .${extensionOf(exact.path)} are not read. Save it as a GeoTIFF.`);
  return null;
}

async function tiffPlacement(file: File): Promise<{ hasGrid: boolean; hasCrs: boolean }> {
  const image = await (await fromBlob(file)).getImage();
  const keys = image.getGeoKeys();
  const hasCrs = Boolean(keys?.ProjectedCSTypeGeoKey || keys?.GeographicTypeGeoKey);
  try {
    image.getOrigin();
    return { hasGrid: true, hasCrs };
  } catch {
    // geotiff throws for a file without an affine transformation
    return { hasGrid: false, hasCrs };
  }
}

async function zipped(data: DataFile, beside: DataFile[]): Promise<File> {
  const entries: Record<string, Uint8Array> = {};
  for (const { file } of [data, ...beside]) entries[file.name] = new Uint8Array(await file.arrayBuffer());
  return new File([zipSync(entries, { level: 1 }) as BlobPart], `${stemOf(data.path)}.zip`);
}

async function uploadFormOf(data: DataFile, files: DataFile[], { crs, style }: RasterSource): Promise<FormData> {
  const form = new FormData();
  const beside = filesBeside(data, files);
  const extension = extensionOf(data.path);
  const isZipped = ZIPPED_FORMATS.includes(extension);
  const file = isZipped
    ? await zipped(data, beside.filter(({ path }) => ['prj', 'hdr'].includes(extensionOf(path))))
    : data.file;
  form.append('name', file.name);
  // tiletopia turns a raster with one band into terrain tiles without this
  form.append('asset_type', 'imagery');
  if (style) form.append('style', JSON.stringify(style));

  const isTiff = ['tif', 'tiff'].includes(extension);
  const { hasGrid, hasCrs } = isTiff
    ? await tiffPlacement(data.file)
    : { hasGrid: isZipped, hasCrs: beside.some(({ path }) => extensionOf(path) === 'prj') && isZipped };
  const worldFile = beside.find(({ path }) => WORLD_FILE_FORMATS.includes(extensionOf(path)));
  const needsWorldFile = !hasGrid && worldFile !== undefined;
  if (needsWorldFile) form.append('world_file', await worldFile.file.text());
  // the crs of the form overrides that of the file
  const needsCrs = needsWorldFile || (hasGrid && !hasCrs && extension !== 'img');
  if (crs && needsCrs) form.append('crs', crs);
  form.append('file', file);
  return form;
}

async function upload(data: DataFile, files: DataFile[], source: RasterSource): Promise<ProjectRaster> {
  if (!HAS_SERVER) throw new Error('The tiles of a raster are made by a server, and this page has none.');
  if (!authHeaders().Authorization) throw new Error('Sign in to add a raster, the server makes its tiles.');
  const form = await uploadFormOf(data, files, source);
  const { id } = (await uploadForm(ASSETS_URL, form, () => {})) as { id: string };
  const tilesUrl = await assetUrlWithTileKey(`${ASSETS_URL}/${id}/imagery/{z}/{x}/{y}.png`);
  return { tilesUrl, bounds: await readAssetImageryBounds(tilesUrl) };
}

// several maps of a project draw the same file
const uploads = new WeakMap<File, Map<string, Promise<ProjectRaster>>>();

export async function projectRaster(source: RasterSource, files: DataFile[]): Promise<ProjectRaster | null> {
  const data = rasterFile(source, files);
  if (!data) return null;
  const ofFile = uploads.get(data.file) ?? new Map<string, Promise<ProjectRaster>>();
  uploads.set(data.file, ofFile);
  const key = JSON.stringify([source.style, source.crs]);
  const started = ofFile.get(key) ?? upload(data, files, source);
  ofFile.set(key, started);
  try {
    return await started;
  } catch (failure) {
    ofFile.delete(key);
    throw failure;
  }
}
