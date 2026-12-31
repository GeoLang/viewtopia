import * as maplibregl from 'maplibre-gl';
import { flyToBoundsOutsideView } from '../../lib/flyToBounds';
import { useOgcLayerStore, type OGCLayer } from '../../store/ogcLayers';
import { localTile, type LocalRaster, type TileAddress } from './localRasters';
import { TILE_SIDE } from './tilePicture';

const PROTOCOL = 'local-raster';
const ADDRESS = /^local-raster:\/\/([^/]+)\/(\d+)\/(\d+)\/(\d+)$/;

export const localRasterUrl = (id: string) => `${PROTOCOL}://${id}/{z}/{x}/{y}`;

export function localRasterIn({ type, url }: Pick<OGCLayer, 'type' | 'url'>): string | null {
  return type === 'local-raster' ? url.split('/')[2] : null;
}

export function registerLocalRasterProtocol(): void {
  maplibregl.addProtocol(PROTOCOL, async ({ url }) => {
    const [, id, z, x, y] = ADDRESS.exec(url) ?? [];
    const picture = await localTile(id, { z: Number(z), x: Number(x), y: Number(y) });
    return { data: await createImageBitmap(picture) };
  });
}

export async function drawTileOn(canvas: HTMLCanvasElement, id: string, address: TileAddress): Promise<HTMLCanvasElement> {
  canvas.width = TILE_SIDE;
  canvas.height = TILE_SIDE;
  canvas.getContext('2d')?.putImageData(await localTile(id, address), 0, 0);
  return canvas;
}

export function localRasterLayer({ id, name, bounds, highestZoom }: LocalRaster): OGCLayer {
  return {
    id,
    name,
    type: 'local-raster',
    url: localRasterUrl(id),
    bounds,
    tileZooms: { lowest: 0, highest: highestZoom },
  };
}

export function showLocalRaster(raster: LocalRaster): void {
  useOgcLayerStore.getState().putLayer(localRasterLayer(raster));
  flyToBoundsOutsideView(raster.bounds);
}
