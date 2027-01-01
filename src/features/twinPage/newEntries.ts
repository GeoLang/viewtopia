import { DEFAULT_BRANCH_NAME } from '../../actions/branchLookup';
import { fetchBranches, fetchDatasetMetadata, type DatasetMetadata } from '../../lib/branchFeatures';
import { randomUuid } from '../../lib/randomUuid';
import type { ReadyAsset } from '../../lib/tiletopiaAssets';
import { webLink } from '../../lib/webLink';
import type { ListedService } from '../dataSources/serviceListing';
import type { DatasetListing } from '../listings/listings';
import { serviceAddressProblem, type CatalogueEntry, type EntrySource, type FileSource, type PortalSource } from './content';
import { FILE_KINDS, uploadCatalogueFile } from './catalogueFiles';
import { sourceOfService, type AddableLayer, type CopiedLayer } from './layerSources';
import { openPortal } from './openPortal';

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

export async function entryFromFeatures(projectId: string, { name, credit, features, style }: CopiedLayer): Promise<CatalogueEntry> {
  const file = new File([JSON.stringify(features)], `${name}.geojson`, { type: 'application/geo+json' });
  return newEntry(name, await uploadCatalogueFile(projectId, file, ['geojson']), { credit, ...(style ? { style } : {}) });
}

export function entryFromFile(source: FileSource, { name }: File): CatalogueEntry {
  const extension = FILE_KINDS[source.format].extensions.find((candidate) => name.toLowerCase().endsWith(candidate)) ?? '';
  return newEntry(name.slice(0, name.length - extension.length), source);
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

function requireOpenAddress(address: string): void {
  const problem = serviceAddressProblem(address);
  if (problem) throw new Error(problem);
}

export async function entryFromPortal(source: PortalSource): Promise<CatalogueEntry> {
  requireOpenAddress(source.url);
  const { title, readPage } = await openPortal(source, '');
  const { datasets, hasMore } = await readPage(0);
  if (datasets.length === 0 && !hasMore) throw new Error('Nothing found that the map can show');
  return newEntry(title, source);
}

export function entryFromList(title: string, source: PortalSource): CatalogueEntry {
  requireOpenAddress(source.url);
  return newEntry(title, source);
}

export function entryFromService(service: ListedService): CatalogueEntry {
  requireOpenAddress(service.url);
  return newEntry(service.name, sourceOfService(service), { credit: service.attribution ?? '' });
}
