import { DEFAULT_BRANCH_NAME } from '../../actions/branchLookup';
import { MAX_BRANCH_FEATURES } from '../../lib/branchFeatures';
import { listLayers } from '../../lib/geoplumb';
import { imageryTiles, modelTileset, readAssetImageryBounds } from '../../lib/tiletopiaAssets';
import { rasterTileTemplate, wfsFeatureUrl } from '../../store/ogcLayers';
import { BRANCH_TILES_NOTE } from '../scenario/branchLayer';
import type { CatalogueEntry, EntrySource, ServiceSource } from './content';
import { serviceOfSource } from './layerSources';
import { openPortal } from './openPortal';

type SourceOf<Kind extends EntrySource['kind']> = Extract<EntrySource, { kind: Kind }>;
export type ClosedSource = SourceOf<'dataset'> | SourceOf<'asset'>;

export interface CheckedEntry {
  entry: CatalogueEntry;
  problem: string | null;
  // set when the problem goes away once the data is public
  closedSource?: ClosedSource;
  note?: string;
}

const NOT_FOUND = 404;
const NO_ANSWER = 'The server does not answer, or it does not allow requests from other websites.';

const asVisitor = (address: string, headers?: HeadersInit) => fetch(address, { credentials: 'omit', headers });

type Outcome = Omit<CheckedEntry, 'entry'>;
const OPEN: Outcome = { problem: null };

async function checkDataset(source: SourceOf<'dataset'>): Promise<Outcome> {
  const branches = await asVisitor(`/api/v1/datasets/${source.dataset_id}/branches`);
  if (branches.status === NOT_FOUND) return { problem: 'The dataset is private, or it was deleted.', closedSource: source };
  if (!branches.ok) return { problem: `The dataset could not be read (HTTP ${branches.status}).` };
  const main = ((await branches.json()) as { id: string; name: string }[]).find(({ name }) => name === DEFAULT_BRANCH_NAME);
  if (!main) return { problem: `The dataset has no branch ${DEFAULT_BRANCH_NAME}.` };
  const counted = await asVisitor(`/api/v1/branches/${main.id}/features/count`);
  if (!counted.ok) return { problem: `The dataset could not be read (HTTP ${counted.status}).` };
  const { count } = (await counted.json()) as { count: number };
  return count > MAX_BRANCH_FEATURES ? { problem: null, note: `The dataset is large. ${BRANCH_TILES_NOTE}` } : OPEN;
}

async function checkAsset(source: SourceOf<'asset'>): Promise<Outcome> {
  const closed = { problem: 'The asset is private, or it was deleted.', closedSource: source };
  if (source.form === 'tiles3d') return (await asVisitor(modelTileset(source.asset_id))).ok ? OPEN : closed;
  return readAssetImageryBounds(imageryTiles(source.asset_id)).then(
    () => OPEN,
    () => closed,
  );
}

const EARTH_HALF_METRES = 20_037_508.342789244;

function tileAddress(template: string, source: ServiceSource): string {
  const [west, south, east, north] = source.bounds ?? [0, 0, 0, 0];
  const zoom = 'tile_zooms' in source && source.tile_zooms ? source.tile_zooms.lowest : 0;
  const tiles = 2 ** zoom;
  const latitude = (((south + north) / 2) * Math.PI) / 180;
  const column = Math.floor(((west + east) / 720 + 0.5) * tiles);
  const row = Math.floor((0.5 - Math.asinh(Math.tan(latitude)) / (2 * Math.PI)) * tiles);
  const world = [-EARTH_HALF_METRES, -EARTH_HALF_METRES, EARTH_HALF_METRES, EARTH_HALF_METRES].join();
  return template
    .replace('{bbox-epsg-3857}', world)
    .replaceAll('{z}', String(zoom))
    .replaceAll('{x}', String(column))
    .replaceAll('{y}', String(row));
}

const PMTILES_HEADER = { Range: 'bytes=0-126' };

function requestOfService(source: ServiceSource): Promise<Response> {
  const { type, ...service } = serviceOfSource(source, '');
  switch (type) {
    case 'arcgis':
      return asVisitor(`${service.url}${service.url.includes('?') ? '&' : '?'}f=json`);
    case 'pmtiles':
      return asVisitor(service.url, PMTILES_HEADER);
    case 'wfs':
      return asVisitor(`${wfsFeatureUrl({ ...service, type, id: '' })}&count=1`);
    case 'wms':
    case 'wmts':
    case 'xyz':
      return asVisitor(tileAddress(rasterTileTemplate({ ...service, type, id: '' }), source));
  }
}

async function checkService(source: ServiceSource): Promise<Outcome> {
  let response: Response;
  try {
    response = await requestOfService(source);
  } catch (failure) {
    if (failure instanceof TypeError) return { problem: NO_ANSWER };
    throw failure;
  }
  // tile servers answer 404 for a place without data
  const isEmptyTile = response.status === NOT_FOUND && (source.type === 'xyz' || source.type === 'wmts');
  if (!response.ok && !isEmptyTile) return { problem: `The server answers HTTP ${response.status}.` };
  if (source.type !== 'arcgis') return OPEN;
  // arcgis servers answer HTTP 200 for a layer that needs an account
  const { error } = (await response.json()) as { error?: { message: string } };
  return error ? { problem: `The server answers: ${error.message}` } : OPEN;
}

async function checkLiveLayer({ layer }: SourceOf<'live_raster'>): Promise<Outcome> {
  const isServed = (await listLayers()).some(({ name }) => name === layer);
  return isServed ? OPEN : { problem: 'This server does not have the live layer.' };
}

async function checkPortal(source: SourceOf<'portal'>): Promise<Outcome> {
  try {
    await (await openPortal(source, '')).readPage(0);
    return OPEN;
  } catch (failure) {
    if (failure instanceof TypeError) return { problem: NO_ANSWER };
    if (failure instanceof Error) return { problem: failure.message };
    throw failure;
  }
}

async function checkSource(source: EntrySource): Promise<Outcome> {
  switch (source.kind) {
    case 'dataset':
      return checkDataset(source);
    case 'asset':
      return checkAsset(source);
    case 'live_raster':
      return checkLiveLayer(source);
    case 'service':
      return checkService(source);
    case 'portal':
      return checkPortal(source);
    case 'file':
      // ptolemy checks a file when the page is published, and opens it to visitors then
      return OPEN;
  }
}

// layers of one WMS or WFS address have the same answer
function requestKey(source: EntrySource): string {
  if (source.kind === 'service') return `${source.type} ${source.url}`;
  return JSON.stringify(source);
}

const CHECKS_AT_ONCE = 6;

export async function checkAsVisitor(entries: CatalogueEntry[]): Promise<CheckedEntry[]> {
  const sources = new Map(entries.map(({ source }) => [requestKey(source), source]));
  const waiting = [...sources];
  const outcomes = new Map<string, Outcome>();
  const checkNext = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [key, source] = next;
      outcomes.set(key, await checkSource(source));
    }
  };
  await Promise.all(Array.from({ length: CHECKS_AT_ONCE }, checkNext));
  return entries.map((entry) => {
    const outcome = outcomes.get(requestKey(entry.source));
    if (!outcome) throw new Error(`${entry.name} was not checked`);
    return { entry, ...outcome };
  });
}
