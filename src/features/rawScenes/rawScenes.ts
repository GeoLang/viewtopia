import { request, type StartedRasterOp } from '../rasterTools/rasterOps';
import { uploadForm } from '../../lib/uploadForm';

const SCENES = '/scenes';
export const SCENE_FILES = '.zip,.tif,.tiff,.jp2,.til,.imd,.rpb,.xml,.txt';
// tiletopia refuses longer names
export const LONGEST_NAME = 200;

export interface SceneImage {
  name: string;
  columns: number;
  rows: number;
  bands: number;
  // of a radar image, one for each band
  polarisations: string[] | null;
  cell_size: number;
  bounds: [west: number, south: number, east: number, north: number];
}

export interface RawScene {
  id: string;
  name: string;
  deleted_at: string;
  images: SceneImage[];
  unusable: string[];
}

export interface OrthorectifyRequest {
  image: string;
  terrain: 'terrain' | { asset: string };
  heights_above?: 'mean_sea_level' | 'wgs84';
  metres_per_height_unit?: number;
  cell_size?: number;
  name: string;
}

export type TerrainHeights = Pick<OrthorectifyRequest, 'heights_above' | 'metres_per_height_unit'>;

export const TERRAIN_HEIGHTS: Record<string, { label: string; sent: TerrainHeights }> = {
  file: { label: 'As its file says', sent: {} },
  sea: { label: 'Metres above sea level', sent: { heights_above: 'mean_sea_level', metres_per_height_unit: 1 } },
  ellipsoid: { label: 'Metres above the ellipsoid', sent: { heights_above: 'wgs84', metres_per_height_unit: 1 } },
  feet: { label: 'Feet above sea level', sent: { heights_above: 'mean_sea_level', metres_per_height_unit: 0.3048 } },
};

export async function listScenes(): Promise<RawScene[]> {
  const { scenes } = await (await request(SCENES)).json();
  return scenes;
}

export async function deleteScene(id: string): Promise<void> {
  await request(`${SCENES}/${id}`, { method: 'DELETE' });
}

export async function uploadScene(files: File[], onProgress: (fraction: number) => void): Promise<RawScene> {
  const form = new FormData();
  for (const file of files) form.append('file', file);
  return (await uploadForm(`/tiles/v1${SCENES}`, form, onProgress)) as RawScene;
}

export async function startScene(id: string, body: OrthorectifyRequest): Promise<StartedRasterOp> {
  return (await request(`${SCENES}/${id}/orthorectify`, { method: 'POST', body: JSON.stringify(body) })).json();
}

const metres = (cellSize: number) => `${Number(cellSize.toPrecision(2))} m`;

export function imageLabel(image: SceneImage, images: SceneImage[]): string {
  if (image.polarisations) return `Radar ${image.polarisations.join(' and ')}, ${metres(image.cell_size)}`;
  const kind = image.bands === 1 ? 'Black and white' : `Colour, ${image.bands} bands`;
  const label = `${kind}, ${metres(image.cell_size)}`;
  const isAlone = images.filter(({ bands }) => bands === image.bands).length === 1;
  return isAlone ? label : `${label}, ${image.name.split('/').pop()}`;
}

export function resultName(scene: RawScene, image: SceneImage): string {
  const product = scene.name.replace(/(\.safe)?\.zip$/i, '');
  const label = imageLabel(image, scene.images);
  // the layer list cuts a long name, and all images of a Sentinel-1 product start with the same 60 letters
  return (image.polarisations ? [label, product] : [product, label]).join(', ').slice(0, LONGEST_NAME);
}

export function firstImage({ images }: RawScene): string {
  return (images.find(({ bands }) => bands >= 3) ?? images[0]).name;
}
