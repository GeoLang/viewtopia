import type { DataSource, Viewer } from 'cesium';

const globes = new Set<Viewer>();

// cesium has no event for changes of light, shadows, depth, translucency, or the show and style of a tileset
export function redrawGlobes(): void {
  for (const viewer of globes) viewer.scene.requestRender();
}

export function stopRedraws(viewer: Viewer): void {
  globes.delete(viewer);
}

export function redrawWhenChanged(viewer: Viewer): void {
  globes.add(viewer);
  const { scene, entities, dataSources } = viewer;
  entities.collectionChanged.addEventListener(redrawGlobes);
  for (const { primitiveAdded, primitiveRemoved } of [scene.primitives, scene.groundPrimitives]) {
    primitiveAdded.addEventListener(redrawGlobes);
    primitiveRemoved.addEventListener(redrawGlobes);
  }
  dataSources.dataSourceAdded.addEventListener((_, source: DataSource) => {
    source.entities.collectionChanged.addEventListener(redrawGlobes);
    source.changedEvent.addEventListener(redrawGlobes);
    redrawGlobes();
  });
  dataSources.dataSourceRemoved.addEventListener((_, source: DataSource) => {
    source.entities.collectionChanged.removeEventListener(redrawGlobes);
    source.changedEvent.removeEventListener(redrawGlobes);
    redrawGlobes();
  });
  dataSources.dataSourceMoved.addEventListener(redrawGlobes);
}
