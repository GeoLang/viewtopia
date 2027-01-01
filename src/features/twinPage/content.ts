import { z } from 'zod';
import type { LiveLayerStyleOverrides } from '../../live/types';
import type { AgentLayerStyle } from '../../store/agentLayers';
import { BREAK_METHODS, COLOR_RAMPS, RULE_OPS } from '../symbology/symbology';

export const MOST_ENTRIES = 500;
export const MOST_FOLDER_LEVELS = 5;
export const MOST_CONTENT_BYTES = 1024 * 1024;

const percentDecoded = (value: string) =>
  value.replace(/%([0-9a-f]{2})/gi, (_encoded, code: string) => String.fromCharCode(Number.parseInt(code, 16)));

// azure signs addresses with sig, amazon and google with a parameter that ends in signature
const hasKeyParameter = (value: string) => /[?&;#][^\s?&;#=]*(key|token|sig|signature|secret|password)=/i.test(percentDecoded(value));

export function serviceAddressProblem(address: string): string | null {
  if (!URL.canParse(address)) return 'It is not a web address.';
  const { hostname, protocol, username, password } = new URL(address);
  if (hostname === window.location.hostname) return 'It is an address of this server. Add the dataset, asset or live layer itself.';
  if (protocol !== 'https:') return 'Only services with an https address can be added.';
  if (username || password) return 'The address has a user name or a password in it.';
  return hasKeyParameter(address) ? 'The address has an access key in it.' : null;
}

const text = z.string().refine((value) => !hasKeyParameter(value), 'A text has an access key in it.');
const name = text.refine((value) => value.trim() !== '', 'A name is missing.');
const id = z.guid();
const number = z.number();
const zoom = z.number().min(0).max(30);

const symbolSize = { radius: number.optional(), lineWidth: number.optional() };
const classSymbol = { ...symbolSize, color: text };
const condition = { field: text, op: z.enum(RULE_OPS), value: text };

const symbology = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('graduated'),
    field: text,
    method: z.enum(BREAK_METHODS),
    ramp: z.enum(COLOR_RAMPS),
    breaks: z.array(number),
    colors: z.array(text),
    classSizes: z.array(z.strictObject(symbolSize)).optional(),
  }),
  z.strictObject({
    kind: z.literal('categorized'),
    field: text,
    categories: z.array(z.strictObject({ ...classSymbol, value: z.union([text, number]) })),
  }),
  z.strictObject({ kind: z.literal('rules'), rules: z.array(z.strictObject({ ...condition, ...classSymbol })) }),
  z.strictObject({
    kind: z.literal('expression'),
    expression: text,
    ramp: z.enum(COLOR_RAMPS),
    domain: z.tuple([number, number]),
    sizes: z.tuple([number, number]).optional(),
  }),
]);

const lineHeights = z.discriminatedUnion('from', [
  z.strictObject({ from: z.literal('file'), addedMetres: number }),
  z.strictObject({ from: z.literal('height'), field: text, addedMetres: number }),
  z.strictObject({ from: z.literal('depth'), field: text }),
]);

const style = z.strictObject({
  color: text.optional(),
  style: z
    .strictObject({
      ...symbolSize,
      opacity: z.number().min(0).max(1).optional(),
      filled: z.boolean().optional(),
      stroked: z.boolean().optional(),
      markerNumberField: text.optional(),
      markerTitleField: text.optional(),
      lineHeights: lineHeights.optional(),
    } satisfies Record<keyof AgentLayerStyle, z.ZodType>)
    .optional(),
  symbology: symbology.optional(),
  zoomRange: z.strictObject({ min: number, max: number }).optional(),
  filter: z.array(z.strictObject(condition)).optional(),
  labelField: text.optional(),
  clickFields: z.array(text).optional(),
  voxels: z
    .strictObject({ variable: text, minimum: number, maximum: number, ramp: z.enum(COLOR_RAMPS) })
    .optional(),
} satisfies Record<Exclude<keyof LiveLayerStyleOverrides, 'resultUrl' | 'liveFeed'>, z.ZodType>);

// ptolemy deletes attachments with this when a published page does not name them
export const PAGE_FILE = { twin_page: true };

export const FILE_FORMATS = ['geojson', 'csv', 'pdf'] as const;
const PORTAL_TYPES = ['ckan', 'socrata', 'csw', 'arcgis', 'map_service'] as const;
const LAYER_IN_ADDRESS = ['wmts', 'xyz', 'pmtiles', 'arcgis'] as const;
const serviceAddress = z.string().superRefine((address, context) => {
  const problem = serviceAddressProblem(address);
  if (problem) context.addIssue(problem);
});
const bounds = z.tuple([number, number, number, number]).optional();

const source = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('dataset'), dataset_id: id }),
  z.strictObject({ kind: z.literal('asset'), asset_id: id, form: z.enum(['tiles3d', 'imagery']) }),
  z.strictObject({ kind: z.literal('live_raster'), layer: name }),
  z.strictObject({ kind: z.literal('portal'), type: z.enum(PORTAL_TYPES), url: serviceAddress, query: text }),
  z.strictObject({ kind: z.literal('file'), file_id: id, format: z.enum(FILE_FORMATS) }),
  z.discriminatedUnion('type', [
    z.strictObject({ kind: z.literal('service'), type: z.enum(['wms', 'wfs']), url: serviceAddress, layer: name, bounds }),
    z.strictObject({
      kind: z.literal('service'),
      type: z.enum(LAYER_IN_ADDRESS),
      url: serviceAddress,
      bounds,
      tile_zooms: z.strictObject({ lowest: zoom, highest: zoom }).optional(),
    }),
  ]),
]);

const entry = z.strictObject({
  id,
  name,
  description: text,
  credit: text,
  licence: text,
  style: style.optional(),
  source,
});

export type EntryStyle = z.infer<typeof style>;
export type EntrySource = z.infer<typeof source>;
export type ServiceSource = Extract<EntrySource, { kind: 'service' }>;
export type PortalSource = Extract<EntrySource, { kind: 'portal' }>;
export type FileSource = Extract<EntrySource, { kind: 'file' }>;
export type FileFormat = FileSource['format'];
export type CatalogueEntry = z.infer<typeof entry>;

export interface CatalogueFolder {
  id: string;
  name: string;
  description: string;
  children: CatalogueItem[];
}

export type CatalogueItem = CatalogueFolder | CatalogueEntry;

export function isFolder(item: CatalogueItem): item is CatalogueFolder {
  return 'children' in item;
}

const item: z.ZodType<CatalogueItem> = z.unknown().transform((value, context): CatalogueItem => {
  const isFolderValue = typeof value === 'object' && value !== null && 'children' in value;
  const parsed = (isFolderValue ? folder : entry).safeParse(value);
  if (parsed.success) return parsed.data;
  for (const { message, path } of parsed.error.issues) context.addIssue({ code: 'custom', message, path });
  return z.NEVER;
});

const folder = z.strictObject({ id, name, description: text, children: z.array(item) });

// the self-hosted basemap is an address in the settings of one browser
export const START_BASEMAPS = ['liberty', 'bright', 'positron', 'dark', 'osm', 'satellite', 'topo'] as const;

const camera = z.strictObject({ lng: number, lat: number, height: number, heading: number, pitch: number, roll: number });

const view = { renderer: z.enum(['cesium', 'maplibre']), camera, entries: z.array(id) };
const start = z.strictObject({ ...view, basemap: z.enum(START_BASEMAPS) });

export type StartView = z.infer<typeof start>;

const title = text.refine((value) => value.trim() !== '', 'A title is missing.');
// ptolemy leaves the notes out of the published copy
const storyStep = z.strictObject({ id, title, text, notes: text.default(''), ...view });
const story = z.strictObject({ id, title, steps: z.array(storyStep).min(1, 'A story has no steps.') });

export type StoryStep = z.infer<typeof storyStep>;
export type CatalogueView = Pick<StoryStep, keyof typeof view>;
export type Story = z.infer<typeof story>;

export const isLayerEntry = ({ source }: CatalogueEntry) =>
  source.kind !== 'portal' && !(source.kind === 'file' && source.format === 'pdf');

export function entriesIn(items: CatalogueItem[]): CatalogueEntry[] {
  return items.flatMap((child) => (isFolder(child) ? entriesIn(child.children) : [child]));
}

function foldersIn(items: CatalogueItem[]): CatalogueFolder[] {
  return items.filter(isFolder).flatMap((child) => [child, ...foldersIn(child.children)]);
}

function folderLevels(items: CatalogueItem[]): number {
  return Math.max(0, ...items.filter(isFolder).map(({ children }) => 1 + folderLevels(children)));
}

function storiesProblem({ catalogue, stories }: TwinPageContent): string | null {
  const layerIds = entriesIn(catalogue).filter(isLayerEntry).map((child) => child.id);
  const ids = stories.flatMap(({ id: storyId, steps }) => [storyId, ...steps.map((step) => step.id)]);
  if (new Set(ids).size < ids.length) return 'Two stories or steps have the same id.';
  const wrongStep = stories.flatMap(({ steps }) => steps).find(({ entries }) => entries.some((entryId) => !layerIds.includes(entryId)));
  return wrongStep ? `${wrongStep.title}: The step has an entry that is not a layer of the catalogue.` : null;
}

function contentProblem(page: TwinPageContent): string | null {
  const { catalogue, start: startView } = page;
  const entryIds = entriesIn(catalogue).map((child) => child.id);
  const ids = [...entryIds, ...foldersIn(catalogue).map((child) => child.id)];
  if (entryIds.length > MOST_ENTRIES) return `The catalogue has more than ${MOST_ENTRIES} entries.`;
  if (folderLevels(catalogue) > MOST_FOLDER_LEVELS) return `Folders can be ${MOST_FOLDER_LEVELS} levels deep at most.`;
  if (new Set(ids).size < ids.length) return 'Two items of the catalogue have the same id.';
  if (startView?.entries.some((entryId) => !entryIds.includes(entryId))) return 'The start view has an entry that is not in the catalogue.';
  return storiesProblem(page);
}

const content = z.strictObject({
  organisation: text,
  title: text,
  introduction: text,
  logo: id.optional(),
  start: start.optional(),
  catalogue: z.array(item),
  stories: z.array(story).default([]),
});

export type TwinPageContent = z.infer<typeof content>;

export const EMPTY_TWIN_PAGE: TwinPageContent = { organisation: '', title: '', introduction: '', catalogue: [], stories: [] };

export function parseTwinPage(value: unknown): TwinPageContent {
  const parsed = content.safeParse(value);
  if (!parsed.success) {
    const [{ message, path }] = parsed.error.issues;
    throw new Error(path.length === 0 ? message : `${message} (${path.join('.')})`);
  }
  const problem = contentProblem(parsed.data);
  if (problem) throw new Error(problem);
  if (new TextEncoder().encode(JSON.stringify(parsed.data)).length > MOST_CONTENT_BYTES) {
    throw new Error('The page is larger than 1 MB. Shorten the descriptions or remove entries.');
  }
  return parsed.data;
}
