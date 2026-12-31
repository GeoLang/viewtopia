import { notifications } from '@mantine/notifications';
import { HAS_SERVER } from '../../lib/deployment';
import type { ImportStatus } from '../../lib/importFiles';
import { extensionOf, filesBeside, type DataFile } from '../gisProject/filePaths';
import { showLocalRaster } from './drawLocalRaster';
import { openLocalRaster, RasterNotDrawnError } from './localRasters';
import { TIFF_FORMATS } from './openRaster';
import { useRasterUploadStore } from './uploadOffer';

async function importRaster(data: DataFile, files: DataFile[]): Promise<ImportStatus> {
  const { name } = data.file;
  try {
    const raster = await openLocalRaster({ name: name.replace(/\.tiff?$/i, ''), data, files });
    showLocalRaster(raster);
    const { width, height, bandCount } = raster;
    const text = `${name}: ${width} x ${height} cells, ${bandCount} ${bandCount === 1 ? 'band' : 'bands'}`;
    return { text, failed: false };
  } catch (failure) {
    const reason = failure instanceof Error ? failure.message : String(failure);
    if (failure instanceof RasterNotDrawnError && failure.fitsServer && HAS_SERVER) {
      const source = { kind: 'raster' as const, path: data.path, crs: null, style: null };
      useRasterUploadStore.getState().offer({ name, source, files, reason, layerId: null });
    }
    return { text: `${name}: ${reason}`, failed: true };
  }
}

// returns the files it did not take
export async function importRasters(files: File[], onStatus: (status: ImportStatus) => void): Promise<File[]> {
  const named = files.map((file): DataFile => ({ path: file.name, file }));
  const rasters = named.filter(({ path }) => TIFF_FORMATS.includes(extensionOf(path)));
  for (const raster of rasters) {
    const status = await importRaster(raster, named);
    onStatus(status);
    notifications.show({
      title: status.failed ? 'Import failed' : 'Imported',
      message: status.text,
      color: status.failed ? 'red' : 'green',
    });
  }
  const taken = new Set(rasters.flatMap((raster) => [raster, ...filesBeside(raster, named)]).map(({ file }) => file));
  return files.filter((file) => !taken.has(file));
}
