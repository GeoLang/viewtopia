import { isFolder, type CatalogueFolder, type CatalogueItem, type FileSource, type TwinPageContent } from './content';

export class EditConflict extends Error {}

export interface ItemPlace {
  // null is the top level
  folderId: string | null;
  // null is the end of the folder
  beforeId: string | null;
}

export interface CatalogueRow {
  item: CatalogueItem;
  level: number;
  folderId: string | null;
  siblings: CatalogueItem[];
}

export function catalogueRows(
  items: CatalogueItem[],
  closedFolderIds: ReadonlySet<string>,
  level = 0,
  folderId: string | null = null,
): CatalogueRow[] {
  return items.flatMap((item) => {
    const row = { item, level, folderId, siblings: items };
    if (!isFolder(item) || closedFolderIds.has(item.id)) return [row];
    return [row, ...catalogueRows(item.children, closedFolderIds, level + 1, item.id)];
  });
}

export function findItem(items: CatalogueItem[], id: string): CatalogueItem | undefined {
  for (const item of items) {
    const found = item.id === id ? item : isFolder(item) ? findItem(item.children, id) : undefined;
    if (found) return found;
  }
  return undefined;
}

function requiredItem(items: CatalogueItem[], id: string): CatalogueItem {
  const item = findItem(items, id);
  if (!item) throw new EditConflict('Another editor removed the item.');
  return item;
}

function mapItems(items: CatalogueItem[], change: (item: CatalogueItem) => CatalogueItem[]): CatalogueItem[] {
  return items.flatMap((item) =>
    change(isFolder(item) ? { ...item, children: mapItems(item.children, change) } : item),
  );
}

function insertedInto(items: CatalogueItem[], item: CatalogueItem, beforeId: string | null): CatalogueItem[] {
  if (beforeId === null) return [...items, item];
  const place = items.findIndex(({ id }) => id === beforeId);
  if (place === -1) throw new EditConflict('Another editor changed the folder. Look at it and move the item again.');
  return [...items.slice(0, place), item, ...items.slice(place)];
}

function withItemAt(items: CatalogueItem[], item: CatalogueItem, { folderId, beforeId }: ItemPlace): CatalogueItem[] {
  if (folderId === null) return insertedInto(items, item, beforeId);
  if (!isFolder(requiredItem(items, folderId))) throw new EditConflict('Items can only be put into a folder.');
  return mapItems(items, (candidate) =>
    candidate.id === folderId && isFolder(candidate)
      ? [{ ...candidate, children: insertedInto(candidate.children, item, beforeId) }]
      : [candidate],
  );
}

const withoutItem = (items: CatalogueItem[], id: string) => mapItems(items, (item) => (item.id === id ? [] : [item]));

export function addItem(content: TwinPageContent, item: CatalogueItem, folderId: string | null): TwinPageContent {
  return { ...content, catalogue: withItemAt(content.catalogue, item, { folderId, beforeId: null }) };
}

export function moveItem(content: TwinPageContent, id: string, place: ItemPlace): TwinPageContent {
  const item = requiredItem(content.catalogue, id);
  if (place.beforeId === id) return content;
  const isInsideItself = place.folderId !== null && findItem([item], place.folderId) !== undefined;
  if (isInsideItself) throw new EditConflict('A folder cannot be moved into itself.');
  return { ...content, catalogue: withItemAt(withoutItem(content.catalogue, id), item, place) };
}

export function removeItem(content: TwinPageContent, id: string): TwinPageContent {
  requiredItem(content.catalogue, id);
  const catalogue = withoutItem(content.catalogue, id);
  const withRemainingEntries = <View extends { entries: string[] }>(view: View): View => ({
    ...view,
    entries: view.entries.filter((entryId) => findItem(catalogue, entryId)),
  });
  const { start } = content;
  const stories = content.stories.map((story) => ({ ...story, steps: story.steps.map(withRemainingEntries) }));
  return { ...content, catalogue, stories, ...(start ? { start: withRemainingEntries(start) } : {}) };
}

export function replaceFile(content: TwinPageContent, id: string, source: FileSource): TwinPageContent {
  requiredItem(content.catalogue, id);
  const catalogue = mapItems(content.catalogue, (item) => (item.id === id && !isFolder(item) ? [{ ...item, source }] : [item]));
  return { ...content, catalogue };
}

export type ItemTexts = Pick<CatalogueFolder, 'name' | 'description'> & { credit?: string; licence?: string };
export type PageTexts = Pick<TwinPageContent, 'organisation' | 'title' | 'introduction'>;

export interface TextEdits<Texts> {
  before: Partial<Texts>;
  after: Partial<Texts>;
}

export function withChangedTexts<Texts extends object>(current: Texts, { before, after }: TextEdits<Texts>): Texts {
  const changed = Object.keys(after) as (keyof Texts)[];
  if (changed.some((field) => current[field] !== before[field] && current[field] !== after[field])) {
    throw new EditConflict('Another editor changed the same text. Your text is still in the form, and saving it again replaces theirs.');
  }
  return { ...current, ...after };
}

export function changeItemTexts(
  content: TwinPageContent,
  id: string,
  { before, after }: TextEdits<ItemTexts>,
): TwinPageContent {
  requiredItem(content.catalogue, id);
  const catalogue = mapItems(content.catalogue, (item) =>
    item.id === id ? [withChangedTexts<CatalogueItem>(item, { before, after })] : [item],
  );
  return { ...content, catalogue };
}

export function changePageTexts(
  content: TwinPageContent,
  { before, after }: TextEdits<PageTexts>,
): TwinPageContent {
  return withChangedTexts<TwinPageContent>(content, { before, after });
}
