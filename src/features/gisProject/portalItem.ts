import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { arcgisJson } from './arcgisFeatures';
import { asObjects, asText, type Json } from './esriRenderer';
import type { GisProject, GisProjectLayer, LayerSource } from './gisProject';
import { webMapProject } from './webMap';

export const ARCGIS_ONLINE = 'https://www.arcgis.com';
// the heights of scene layers are above sea level, as the heights of this terrain are
const WORLD_TERRAIN_URL = 'https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer';
const ITEM_ID = /^[0-9a-f]{32}$/i;

export interface PortalItem {
  portal: string;
  id: string;
}

export function linkedItem(link: string): PortalItem {
  const notALink = new Error('Paste the link of a map, scene or layer, such as https://www.arcgis.com/home/item.html?id=…');
  if (!URL.canParse(link.trim())) throw notALink;
  const { origin, pathname, searchParams } = new URL(link.trim());
  const id = searchParams.get('webmap') ?? searchParams.get('webscene') ?? searchParams.get('id');
  // arcgis enterprise puts its portal in a folder such as /portal
  const portalFolder = /^(.*?)\/(home|apps)\//.exec(pathname)?.[1];
  if (!id || !ITEM_ID.test(id) || portalFolder === undefined) throw notALink;
  return { portal: `${origin}${portalFolder}`, id };
}

export const serviceLayer = (name: string, source: LayerSource): GisProjectLayer => ({
  name,
  isVisible: true,
  source,
  style: null,
  opacity: null,
  zoomRange: null,
  labelField: null,
  losses: [],
});

function itemBounds({ extent }: Json): LayerBounds | null {
  const edges = Array.isArray(extent) ? extent.flat().map(Number) : [];
  return edges.length === 4 && edges.every(Number.isFinite) ? (edges as LayerBounds) : null;
}

async function serviceProject(item: Json, title: string): Promise<GisProject> {
  const url = asText(item.url)?.replace(/\/$/, '');
  if (!url) throw new Error(`${title} has no address of a service.`);
  const isScene = item.type === 'Scene Service';
  const credit = asText(item.accessInformation);
  const source = (layerUrl: string): LayerSource =>
    isScene ? { kind: 'sceneLayer', url: layerUrl, credit } : { kind: 'arcgisFeatures', url: layerUrl, where: '1=1' };
  // some items are one layer of a service
  const isOneLayer = /\/\d+$/.test(url);
  const layers = isOneLayer ? [] : asObjects((await arcgisJson(`${url}?f=json`)).layers);
  const layerUrl = (id: unknown) => (isScene ? `${url}/layers/${String(id)}` : `${url}/${String(id)}`);
  const bounds = itemBounds(item);
  return {
    program: 'ArcGIS',
    maps: [
      {
        name: title,
        layers: isOneLayer
          ? [serviceLayer(title, source(url))]
          : layers.map(({ id, name }) => serviceLayer(asText(name) ?? title, source(layerUrl(id)))),
        extent: bounds && { bounds, crs: 'EPSG:4326' },
        ...(isScene ? { scene: { camera: null, terrainUrl: WORLD_TERRAIN_URL } } : {}),
      },
    ],
  };
}

export async function portalItemProject({ portal, id }: PortalItem): Promise<GisProject> {
  const address = `${portal}/sharing/rest/content/items/${id}`;
  const item = await arcgisJson(`${address}?f=json`);
  const title = asText(item.title) ?? 'ArcGIS item';
  switch (item.type) {
    case 'Web Map':
    case 'Web Scene':
      return webMapProject(await arcgisJson(`${address}/data?f=json`), title, asText(item.accessInformation));
    case 'Feature Service':
    case 'Scene Service':
      return serviceProject(item, title);
    default:
      throw new Error(`${title} is a ${String(item.type)}. Only web maps, web scenes, feature layers and 3D layers are read.`);
  }
}
