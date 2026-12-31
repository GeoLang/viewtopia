import { z } from 'zod';
import type { LiveLayerStyleOverrides } from '../../live/types';
import type { AgentLayerStyle } from '../../store/agentLayers';
import { BREAK_METHODS, COLOR_RAMPS, RULE_OPS } from '../symbology/symbology';

export const MOST_ENTRIES = 500;
export const MOST_FOLDER_LEVELS = 5;
export const MOST_CONTENT_BYTES = 1024 * 1024;

const KEY_PARAMETERS = ['tile_key', 'access_token', 'token'];
const KEY_IN_LINK = new RegExp(`[?&;](${KEY_PARAMETERS.join('|')})=`, 'i');

export function serviceAddressProblem(address: string): string | null {
  if (!URL.canParse(address)) return 'It is not a web address.';
  const { origin, protocol, username, password, searchParams } = new URL(address);
  if (origin === window.location.origin) return 'It is an address of this server. Add the dataset, asset or live layer itself.';
  if (protocol !== 'https:') return 'Only services with an https address can be added.';
  if (username || password) return 'The address has a user name or a password in it.';
  const hasKey = [...searchParams.keys()].some((parameter) => KEY_PARAMETERS.includes(parameter.toLowerCase()));
  return hasKey ? 'The address has an access key in it.' : null;
}

const text = z.string().refine((value) => !KEY_IN_LINK.test(value), 'A link in the text has an access key in it.');
const name = text.refine((value) => value.trim() !== '', 'A name is missing.');
const id = z.guid();
const number = z.number();
const zoom = z.number().min(0).max(30);

const symbolSize = { radius: number.optional(), lineWidth: number.optional() };
const classSymbol = { ...symbolSize, color: z.string() };
const condition = { field: z.string(), op: z.enum(RULE_OPS), value: z.string() };

const symbology = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('graduated'),
    field: z.string(),
    method: z.enum(BREAK_METHODS),
    ramp: z.enum(COLOR_RAMPS),
    breaks: z.array(number),
    colors: z.array(z.string()),
    classSizes: z.array(z.strictObject(symbolSize)).optional(),
  }),
  z.strictObject({
    kind: z.literal('categorized'),
    field: z.string(),
    categories: z.array(z.strictObject({ ...classSymbol, value: z.union([z.string(), number]) })),
  }),
  z.strictObject({ kind: z.literal('rules'), rules: z.array(z.strictObject({ ...condition, ...classSymbol })) }),
  z.strictObject({
    kind: z.literal('expression'),
    expression: z.string(),
    ramp: z.enum(COLOR_RAMPS),
    domain: z.tuple([number, number]),
    sizes: z.tuple([number, number]).optional(),
  }),
]);

const lineHeights = z.discriminatedUnion('from', [
  z.strictObject({ from: z.literal('file'), addedMetres: number }),
  z.strictObject({ from: z.literal('height'), field: z.string(), addedMetres: number }),
  z.strictObject({ from: z.literal('depth'), field: z.string() }),
]);

const style = z.strictObject({
  color: z.string().optional(),
  style: z
    .strictObject({
      ...symbolSize,
      opacity: z.number().min(0).max(1).optional(),
      filled: z.boolean().optional(),
      stroked: z.boolean().optional(),
      markerNumberField: z.string().optional(),
      markerTitleField: z.string().optional(),
      lineHeights: lineHeights.optional(),
    } satisfies Record<keyof AgentLayerStyle, z.ZodType>)
    .optional(),
  symbology: symbology.optional(),
  zoomRange: z.strictObject({ min: number, max: number }).optional(),
  filter: z.array(z.strictObject(condition)).optional(),
  labelField: z.string().optional(),
  clickFields: z.array(z.string()).optional(),
  voxels: z
    .strictObject({ variable: z.string(), minimum: number, maximum: number, ramp: z.enum(COLOR_RAMPS) })
    .optional(),
} satisfies Record<Exclude<keyof LiveLayerStyleOverrides, 'resultUrl' | 'liveFeed'>, z.ZodType>);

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

const start = z.strictObject({
  renderer: z.enum(['cesium', 'maplibre']),
  basemap: z.enum(START_BASEMAPS),
  camera: z.strictObject({ lng: number, lat: number, height: number, heading: number, pitch: number, roll: number }),
  entries: z.array(id),
});

export type StartView = z.infer<typeof start>;

export function entriesIn(items: CatalogueItem[]): CatalogueEntry[] {
  return items.flatMap((child) => (isFolder(child) ? entriesIn(child.children) : [child]));
}

function foldersIn(items: CatalogueItem[]): CatalogueFolder[] {
  return items.filter(isFolder).flatMap((child) => [child, ...foldersIn(child.children)]);
}

function folderLevels(items: CatalogueItem[]): number {
  return Math.max(0, ...items.filter(isFolder).map(({ children }) => 1 + folderLevels(children)));
}

function contentProblem({ catalogue, start: startView }: TwinPageContent): string | null {
  const entryIds = entriesIn(catalogue).map((child) => child.id);
  const ids = [...entryIds, ...foldersIn(catalogue).map((child) => child.id)];
  if (entryIds.length > MOST_ENTRIES) return `The catalogue has more than ${MOST_ENTRIES} entries.`;
  if (folderLevels(catalogue) > MOST_FOLDER_LEVELS) return `Folders can be ${MOST_FOLDER_LEVELS} levels deep at most.`;
  if (new Set(ids).size < ids.length) return 'Two items of the catalogue have the same id.';
  if (startView?.entries.some((entryId) => !entryIds.includes(entryId))) return 'The start view has an entry that is not in the catalogue.';
  return null;
}

const content = z.strictObject({
  organisation: text,
  title: text,
  introduction: text,
  start: start.optional(),
  catalogue: z.array(item),
});

export type TwinPageContent = z.infer<typeof content>;

export const EMPTY_TWIN_PAGE: TwinPageContent = { organisation: '', title: '', introduction: '', catalogue: [] };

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
