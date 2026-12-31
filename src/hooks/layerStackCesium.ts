import type { ImageryLayer, ImageryProvider, Viewer } from 'cesium';
import { layerOrder } from '../store/layerOrder';

const layerIdOfImagery = new WeakMap<ImageryLayer, string>();

export function stackCesiumImagery(viewer: Viewer, order: string[]): void {
  const { imageryLayers } = viewer;
  const all = Array.from({ length: imageryLayers.length }, (_, index) => imageryLayers.get(index));
  const isOrdered = (imagery: ImageryLayer) => layerIdOfImagery.has(imagery);
  const placeOf = (imagery: ImageryLayer) => order.indexOf(layerIdOfImagery.get(imagery) ?? '');
  const drawn = all.filter(isOrdered);
  const stacked = [...drawn].sort((left, right) => placeOf(left) - placeOf(right));
  if (stacked.every((imagery, index) => imagery === drawn[index])) return;

  const above = all.slice(all.findIndex(isOrdered)).filter((imagery) => !isOrdered(imagery));
  for (const imagery of [...stacked, ...above]) imageryLayers.raiseToTop(imagery);
}

export function addOrderedImagery(viewer: Viewer, id: string, provider: ImageryProvider): ImageryLayer {
  const imagery = viewer.imageryLayers.addImageryProvider(provider);
  layerIdOfImagery.set(imagery, id);
  stackCesiumImagery(viewer, layerOrder());
  return imagery;
}
