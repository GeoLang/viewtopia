import { arcgisJson } from './arcgisFeatures';
import { asText } from './esriRenderer';
import type { GisProject } from './gisProject';
import { webMapProject } from './webMap';

const ITEM_ID = /^[0-9a-f]{32}$/i;

function itemAddress(link: string): string {
  const notALink = new Error('Paste the link of a web map, such as https://www.arcgis.com/home/item.html?id=…');
  if (!URL.canParse(link)) throw notALink;
  const { origin, pathname, searchParams } = new URL(link);
  const id = searchParams.get('webmap') ?? searchParams.get('id');
  // arcgis enterprise puts its portal in a folder such as /portal
  const portalFolder = /^(.*?)\/(home|apps)\//.exec(pathname)?.[1];
  if (!id || !ITEM_ID.test(id) || portalFolder === undefined) throw notALink;
  return `${origin}${portalFolder}/sharing/rest/content/items/${id}`;
}

export async function webMapFromLink(link: string): Promise<GisProject> {
  const address = itemAddress(link.trim());
  const item = await arcgisJson(`${address}?f=json`);
  if (item.type !== 'Web Map') throw new Error(`The link is a ${String(item.type)}, and only web maps are read.`);
  return webMapProject(await arcgisJson(`${address}/data?f=json`), asText(item.title) ?? 'Web map');
}
