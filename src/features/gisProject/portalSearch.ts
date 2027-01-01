import { arcgisJson } from './arcgisFeatures';
import { asNumber, asObjects, asText } from './esriRenderer';
import type { PortalItem } from './portalItem';

export const PORTAL_ITEM_TYPES = {
  'Web Map': 'Map',
  'Web Scene': '3D scene',
  'Feature Service': 'Layer',
  'Scene Service': '3D layer',
} as const;
export type PortalItemType = keyof typeof PORTAL_ITEM_TYPES;

export interface FoundItem extends PortalItem {
  title: string;
  owner: string;
  type: PortalItemType;
  summary: string | null;
  pictureUrl: string | null;
}

export interface FoundItems {
  items: FoundItem[];
  total: number;
  // null after the last page
  nextStart: number | null;
}

export const PAGE_SIZE = 20;
const isReadType = (type: unknown): type is PortalItemType => String(type) in PORTAL_ITEM_TYPES;

export function portalAddress(typed: string): string {
  const address = /^https?:\/\//i.test(typed.trim()) ? typed.trim() : `https://${typed.trim()}`;
  if (!URL.canParse(address)) throw new Error(`${typed} is not the address of a portal.`);
  const { origin, pathname } = new URL(address);
  return `${origin}${pathname.replace(/\/(home|apps)(\/.*)?$/, '').replace(/\/$/, '')}`;
}

interface PortalSearch {
  portal: string;
  words: string;
  types: PortalItemType[];
  start: number;
}

export async function searchPortal({ portal, words, types, start }: PortalSearch): Promise<FoundItems> {
  const wantedTypes = types.map((type) => `type:"${type}"`).join(' OR ');
  const parameters = new URLSearchParams({
    // arcgis finds "Web Mapping Application" for the type "Web Map" too
    q: `${words === '' ? '' : `(${words}) AND `}(${wantedTypes}) AND access:public -type:"Web Mapping Application"`,
    num: String(PAGE_SIZE),
    start: String(start),
    f: 'json',
  });
  const answer = await arcgisJson(`${portal}/sharing/rest/search?${parameters}`);
  const items = asObjects(answer.results).flatMap(({ id, title, owner, type, snippet, thumbnail }) => {
    if (!isReadType(type)) return [];
    const picture = asText(thumbnail);
    return {
      portal,
      id: String(id),
      title: asText(title) ?? 'Untitled',
      owner: String(owner),
      type,
      summary: asText(snippet),
      pictureUrl: picture && `${portal}/sharing/rest/content/items/${String(id)}/info/${picture}`,
    };
  });
  const nextStart = asNumber(answer.nextStart);
  return { items, total: asNumber(answer.total) ?? items.length, nextStart: nextStart && nextStart > 0 ? nextStart : null };
}
