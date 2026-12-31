import { DEFAULT_BRANCH_NAME } from '../../actions/branchLookup';
import { fetchBranches, fetchDatasetMetadata, type DatasetMetadata } from '../../lib/branchFeatures';
import { randomUuid } from '../../lib/randomUuid';
import type { ReadyAsset } from '../../lib/tiletopiaAssets';
import { webLink } from '../../lib/webLink';
import type { ListedService } from '../dataSources/serviceListing';
import type { DatasetListing } from '../listings/listings';
import { serviceAddressProblem, type CatalogueEntry, type EntrySource } from './content';
import { sourceOfService, type AddableLayer } from './layerSources';

function newEntry(name: string, source: EntrySource, texts: Partial<CatalogueEntry> = {}): CatalogueEntry {
  return { id: randomUuid(), name, description: '', credit: '', licence: '', ...texts, source };
}

const linkText = (text: string) => text.replace(/[\\[\]]/g, '\\$&');

function datasetTexts({ description, license, license_url: licenseUrl, attribution }: DatasetMetadata) {
  const licenceName = license ?? licenseUrl ?? '';
  const link = licenseUrl && webLink(licenseUrl);
  return { description, credit: attribution ?? '', licence: link ? `[${linkText(licenceName)}](<${link}>)` : licenceName };
}

export async function entryFromLayer({ name, credit, source, style, branchId }: AddableLayer): Promise<CatalogueEntry> {
  const styled = style ? { style } : {};
  if (source.kind !== 'dataset') return newEntry(name, source, { credit, ...styled });
  const branches = await fetchBranches(source.dataset_id);
  const branch = branches.find(({ id }) => id === branchId);
  if (branch?.name !== DEFAULT_BRANCH_NAME) {
    throw new Error(`${name} shows the branch ${branch?.name ?? branchId}. Catalogues show the branch ${DEFAULT_BRANCH_NAME} only.`);
  }
  return newEntry(name, source, { ...datasetTexts(await fetchDatasetMetadata(source.dataset_id)), ...styled });
}

export const entryFromListing = (listing: DatasetListing): CatalogueEntry =>
  newEntry(listing.name, { kind: 'dataset', dataset_id: listing.id }, datasetTexts(listing));

export const assetForm = ({ assetType }: ReadyAsset): 'imagery' | 'tiles3d' | null => {
  if (assetType === 'imagery') return 'imagery';
  // the others are opened on the globe without a layer
  return ['terrain', 'czml', 'kml', 'geojson'].includes(assetType) ? null : 'tiles3d';
};

export const entryFromLiveLayer = (layer: string): CatalogueEntry => newEntry(layer, { kind: 'live_raster', layer });

export function entryFromAsset(asset: ReadyAsset, form: 'imagery' | 'tiles3d'): CatalogueEntry {
  return newEntry(asset.name, { kind: 'asset', asset_id: asset.id, form });
}

export function entryFromService(service: ListedService): CatalogueEntry {
  const problem = serviceAddressProblem(service.url);
  if (problem) throw new Error(problem);
  return newEntry(service.name, sourceOfService(service), { credit: service.attribution ?? '' });
}
