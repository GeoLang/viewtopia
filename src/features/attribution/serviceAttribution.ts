import {
  fetchBranchDataset,
  fetchDatasetAttribution,
} from '../../lib/branchFeatures';
import { absolute, fetchWithPlatformToken, takesPlatformToken } from '../../lib/platformToken';
import { childElement, childText, fetchCapabilities } from '../dataSources/capabilities';
import { attributionText } from './attributions';
import { wfsTypeNames, wmsLayerNames, type OGCLayer } from '../../store/ogcLayers';

const BRANCH_TILE_PATH = /^\/api\/v1\/branches\/([^/]+)\/tiles\//;
const FENESTRA_PATH = /^\/ogc\//;
const FENESTRA_TILE_PATH = /^\/ogc\/(?:wmts|ogc\/collections)\/([^/]+)\//;
// martin serves a source's TileJSON at the tile template without its coordinates
const MARTIN_TEMPLATE = /^(\w+:\/\/[^/]+\/.+)\/\{z\}\/\{x\}\/\{y\}(\?.*)?$/;

function joinedLines(attributions: (string | undefined)[]): string | undefined {
  const stated = attributions.filter((text) => text !== undefined && text !== '');
  return stated.length > 0 ? [...new Set(stated)].join('\n') : undefined;
}

function fenestraDatasetIds(layer: OGCLayer, pathname: string): string[] {
  // fenestra layer names are ptolemy dataset ids, with dataset- in front in WFS
  const tiled = FENESTRA_TILE_PATH.exec(pathname)?.[1];
  if (tiled) return [decodeURIComponent(tiled)];
  if (layer.type === 'wms') return wmsLayerNames(layer).split(',');
  if (layer.type === 'wfs') {
    return wfsTypeNames(layer).split(',').map((name) => name.replace(/^(?:.*:)?\s*(?:dataset-)?/, ''));
  }
  return [];
}

async function datasetsAttribution(datasetIds: string[]): Promise<string | undefined> {
  const attributions = datasetIds.map((id) =>
    fetchDatasetAttribution(encodeURIComponent(id.trim())),
  );
  return joinedLines(await Promise.all(attributions));
}

export function wmsLayerAttribution(layer: Element): string {
  const stated = childElement(layer, 'Attribution');
  if (stated) return childText(stated, 'Title');
  const parent = layer.parentElement;
  return parent?.localName === 'Layer' ? wmsLayerAttribution(parent) : '';
}

async function wmsAttribution(layer: OGCLayer): Promise<string | undefined> {
  const { root } = await fetchCapabilities(layer.url, 'wms');
  const names = wmsLayerNames(layer).split(',').map((name) => name.trim());
  const drawn = [...root.getElementsByTagNameNS('*', 'Layer')].filter((element) =>
    names.includes(childText(element, 'Name')),
  );
  return joinedLines(drawn.map(wmsLayerAttribution));
}

async function tileJsonAttribution(url: string): Promise<string | undefined> {
  const template = MARTIN_TEMPLATE.exec(absolute(url));
  if (!template) return undefined;
  const [, address, query = ''] = template;
  const response = await fetchWithPlatformToken(`${address}${query}`);
  // a tile server that is not martin has no TileJSON here
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) return undefined;
  const { attribution } = (await response.json()) as { attribution?: unknown };
  if (typeof attribution !== 'string') return undefined;
  // TileJSON attributions are html
  return attributionText(attribution) || undefined;
}

export async function fetchServiceAttribution(layer: OGCLayer): Promise<string | undefined> {
  if (takesPlatformToken(layer.url)) {
    const { pathname } = new URL(absolute(layer.url));
    const branchId = BRANCH_TILE_PATH.exec(pathname)?.[1];
    if (branchId) return (await fetchBranchDataset(branchId)).attribution;
    if (FENESTRA_PATH.test(pathname)) {
      return datasetsAttribution(fenestraDatasetIds(layer, pathname));
    }
  }
  if (layer.type === 'wms') return wmsAttribution(layer);
  if (layer.type === 'xyz') return tileJsonAttribution(layer.url);
  return undefined;
}

export interface AttributionResult {
  attribution?: string;
  problem?: string;
}

export async function settledAttribution(
  request: Promise<string | undefined>,
): Promise<AttributionResult> {
  try {
    const attribution = await request;
    return attribution ? { attribution } : {};
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { problem: `Its credit line could not be read: ${reason}` };
  }
}
