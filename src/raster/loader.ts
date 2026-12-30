import { fromArrayBuffer, fromUrl, type GeoTIFF } from 'geotiff';

export interface LoadedRaster {
  metadata: { width: number; height: number; bands: number; crs: string; noData: number | null };
  bands: Float32Array[];
}

interface LoadOptions {
  maxDimension: number;
}

export async function loadCogFromUrl(url: string, options: LoadOptions): Promise<LoadedRaster> {
  return loadFromTiff(await fromUrl(url), options);
}

export async function loadCogFromBuffer(buffer: ArrayBuffer, options: LoadOptions): Promise<LoadedRaster> {
  return loadFromTiff(await fromArrayBuffer(buffer), options);
}

async function loadFromTiff(tiff: GeoTIFF, { maxDimension }: LoadOptions): Promise<LoadedRaster> {
  const image = await tiff.getImage();
  const scale = Math.min(1, maxDimension / Math.max(image.getWidth(), image.getHeight()));
  const width = Math.round(image.getWidth() * scale);
  const height = Math.round(image.getHeight() * scale);
  const samples = Array.from({ length: image.getSamplesPerPixel() }, (_, band) => band);
  const rasters = await image.readRasters({ width, height, samples });
  const geoKeys = image.getGeoKeys();
  const epsg = geoKeys?.ProjectedCSTypeGeoKey || geoKeys?.GeographicTypeGeoKey || 4326;
  const noData = image.getGDALNoData();
  return {
    metadata: {
      width,
      height,
      bands: samples.length,
      crs: `EPSG:${epsg}`,
      // the bands are float32, which has no exact 1e20 or -9999.9
      noData: noData === null ? null : Math.fround(noData),
    },
    bands: samples.map((band) => new Float32Array(rasters[band] as ArrayLike<number>)),
  };
}
