import { DEFAULT_BRANCH_NAME } from '../../actions/branchLookup';
import { fetchBranches, branchLayerId } from '../../lib/branchFeatures';
import { flyToBoundsOutsideView } from '../../lib/flyToBounds';
import { listLayers, tileUrl } from '../../lib/geoplumb';
import { randomUuid } from '../../lib/randomUuid';
import { assetUrlWithTileKey, imageryTiles, modelTileset, readAssetImageryBounds } from '../../lib/tiletopiaAssets';
import { PtolemyRequestError } from '../../projects/api';
import { useAgentLayerStore } from '../../store/agentLayers';
import { useOgcLayerStore } from '../../store/ogcLayers';
import { addModelToGlobe } from '../../viewer/addModelToGlobe';
import { addFeatureLayer } from '../dataSources/arcgisListing';
import { importFileIntoViewer } from '../dataSources/importIntoViewer';
import { addListedService } from '../dataSources/ogcService';
import { drawDatasetBranch, drawnDatasetText } from '../scenario/branchLayer';
import { withDrawnFeatures } from '../symbology/symbology';
import { readCatalogueFile } from './catalogueFiles';
import type { CatalogueEntry, EntrySource } from './content';
import { describedLayers, layerWithSource, serviceOfSource } from './layerSources';

type EntryOf<Kind extends EntrySource['kind']> = CatalogueEntry & { source: Extract<EntrySource, { kind: Kind }> };

const NOT_FOUND = 404;
const CLOSED_TO_USER = 'It was deleted, or its owner has not opened it to you.';

async function addDataset({ name, style, source }: EntryOf<'dataset'>): Promise<string> {
  const branches = await fetchBranches(source.dataset_id).catch((failure: unknown) => {
    const isClosed = failure instanceof PtolemyRequestError && failure.status === NOT_FOUND;
    throw isClosed ? new Error(CLOSED_TO_USER) : failure;
  });
  const main = branches.find((branch) => branch.name === DEFAULT_BRANCH_NAME);
  if (!main) throw new Error(`The dataset has no branch ${DEFAULT_BRANCH_NAME}.`);
  const drawn = await drawDatasetBranch({ id: source.dataset_id, name }, main.id, null);
  if (drawn.isTiled) {
    useOgcLayerStore.getState().setLayerOpacity(branchLayerId(main.id), style?.style?.opacity ?? 1);
  }
  return drawnDatasetText(drawn);
}

async function addAsset({ name, credit, style, source }: EntryOf<'asset'>): Promise<string> {
  const { asset_id: assetId, form } = source;
  const attribution = credit || undefined;
  if (form === 'tiles3d') {
    const url = await assetUrlWithTileKey(modelTileset(assetId));
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(CLOSED_TO_USER);
    await addModelToGlobe({ id: assetId, name, url, visible: true, attribution, voxelStyle: style?.voxels });
    return `Added ${name}`;
  }
  const url = await assetUrlWithTileKey(imageryTiles(assetId));
  const bounds = await readAssetImageryBounds(url);
  const opacity = style?.style?.opacity;
  useOgcLayerStore.getState().putLayer({ id: randomUuid(), name, type: 'xyz', url, bounds, attribution, opacity });
  flyToBoundsOutsideView(bounds);
  return `Added ${name}`;
}

async function addLiveRaster({ name, credit, style, source }: EntryOf<'live_raster'>): Promise<string> {
  const layers = await listLayers();
  if (!layers.some((layer) => layer.name === source.layer)) throw new Error('This server does not have the live layer.');
  useOgcLayerStore.getState().putLayer({
    id: randomUuid(),
    name,
    type: 'xyz',
    url: tileUrl(source.layer),
    attribution: credit || undefined,
    opacity: style?.style?.opacity,
  });
  return `Added ${name}`;
}

async function addService({ name, credit, style, source }: EntryOf<'service'>): Promise<string> {
  const { type, ...service } = serviceOfSource(source, name);
  if (type === 'arcgis') return addFeatureLayer(name, service.url, credit || undefined);
  const opacity = type === 'wfs' ? undefined : style?.style?.opacity;
  return addListedService({ ...service, type, attribution: credit || undefined, opacity });
}

async function addFile({ name, credit, source }: EntryOf<'file'>): Promise<string> {
  if (source.format === 'pdf') throw new Error('It is a PDF, which is downloaded.');
  const file = new File([await readCatalogueFile(source)], `${name}.${source.format}`);
  const { text, failed } = await importFileIntoViewer(file, (layer) => ({
    ...layer,
    name,
    catalogueFile: source,
    ...(credit ? { attribution: credit } : {}),
  }));
  if (failed) throw new Error(text);
  return text;
}

function addSource(entry: CatalogueEntry): Promise<string> {
  const { source } = entry;
  switch (source.kind) {
    case 'dataset':
      return addDataset({ ...entry, source });
    case 'asset':
      return addAsset({ ...entry, source });
    case 'live_raster':
      return addLiveRaster({ ...entry, source });
    case 'service':
      return addService({ ...entry, source });
    case 'portal':
      throw new Error('It is a portal, and its layers are added one by one.');
    case 'file':
      return addFile({ ...entry, source });
  }
}

async function addNewEntry(entry: CatalogueEntry): Promise<string> {
  if (layerWithSource(describedLayers(), entry.source)) return `${entry.name} is on the map already.`;
  const outcome = await addSource(entry);
  const drawn = layerWithSource(describedLayers(), entry.source);
  const { layers, addLayer } = useAgentLayerStore.getState();
  const features = layers.find(({ id }) => id === drawn?.id);
  if (features && entry.style) {
    const { voxels: _ofModels, ...style } = entry.style;
    addLayer(withDrawnFeatures({ ...features, ...style }), false);
  }
  return outcome;
}

const entriesBeingAdded = new Map<string, Promise<string>>();

export function addEntryToMap(entry: CatalogueEntry): Promise<string> {
  const known = entriesBeingAdded.get(entry.id);
  if (known) return known;
  const adding = addNewEntry(entry).finally(() => entriesBeingAdded.delete(entry.id));
  entriesBeingAdded.set(entry.id, adding);
  return adding;
}
