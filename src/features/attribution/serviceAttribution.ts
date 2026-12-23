import {
  fetchBranchDataset,
  fetchDatasetAttribution,
  fetchDatasets,
} from '../../lib/branchFeatures';
import { absolute, fetchWithPlatformToken, takesPlatformToken } from '../../lib/platformToken';
import { setParam, wfsTypeNames, wmsLayerNames, type OGCLayer } from '../../store/ogcLayers';

const BRANCH_TILE_PATH = /^\/api\/v1\/branches\/([^/]+)\/tiles\//;
const FENESTRA_PATH = /^\/ogc\//;
const FENESTRA_TILE_PATH = /^\/ogc\/(?:wmts|ogc\/collections)\/([^/]+)\//;
// martin serves a source's TileJSON at the tile template without its coordinates
const MARTIN_TEMPLATE = /^(\w+:\/\/[^/]+\/.+)\/\{z\}\/\{x\}\/\{y\}(\?.*)?$/;

function joinedLines(attributions: (string | undefined)[]): string | undefined {
  const stated = attributions.filter((text) => text !== undefined && text !== '');
  return stated.length > 0 ? [...new Set(stated)].join('\n') : undefined;
}

function singleLine(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

function fenestraDatasetNames(layer: OGCLayer, pathname: string): string[] {
  // fenestra names each layer after its ptolemy dataset
  const tiled = FENESTRA_TILE_PATH.exec(pathname)?.[1];
  if (tiled) return [decodeURIComponent(tiled)];
  if (layer.type === 'wms') return wmsLayerNames(layer).split(',');
  if (layer.type === 'wfs') {
    return wfsTypeNames(layer).split(',').map((name) => name.replace(/^.*:/, ''));
  }
  return [];
}

async function namedDatasetsAttribution(names: string[]): Promise<string | undefined> {
  if (names.length === 0) return undefined;
  const datasets = await fetchDatasets();
  const attributions = names.map((name) => {
    const dataset = datasets.find((candidate) => candidate.name === name.trim());
    if (!dataset) throw new Error(`ptolemy lists no dataset named ${name.trim()}`);
    return fetchDatasetAttribution(dataset.id);
  });
  return joinedLines(await Promise.all(attributions));
}

function childElement(parent: Element, localName: string): Element | undefined {
  return [...parent.children].find((child) => child.localName === localName);
}

function wmsLayerAttribution(layer: Element): string {
  const stated = childElement(layer, 'Attribution');
  if (stated) return singleLine(childElement(stated, 'Title')?.textContent);
  const parent = layer.parentElement;
  return parent?.localName === 'Layer' ? wmsLayerAttribution(parent) : '';
}

async function wmsAttribution(layer: OGCLayer): Promise<string | undefined> {
  const [address, query] = absolute(layer.url).split('?');
  const parameters = new URLSearchParams(query ?? '');
  setParam(parameters, 'service', 'WMS');
  setParam(parameters, 'version', '1.3.0');
  setParam(parameters, 'request', 'GetCapabilities');
  const response = await fetchWithPlatformToken(`${address}?${parameters}`);
  if (!response.ok) throw new Error(`GetCapabilities answered HTTP ${response.status}`);
  const capabilities = new DOMParser().parseFromString(await response.text(), 'text/xml');
  if (capabilities.querySelector('parsererror')) throw new Error('GetCapabilities is not XML');
  const names = wmsLayerNames(layer).split(',').map((name) => name.trim());
  const drawn = [...capabilities.getElementsByTagNameNS('*', 'Layer')].filter((element) =>
    names.includes(singleLine(childElement(element, 'Name')?.textContent)),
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
  const { body } = new DOMParser().parseFromString(attribution, 'text/html');
  return singleLine(body.textContent) || undefined;
}

export async function fetchServiceAttribution(layer: OGCLayer): Promise<string | undefined> {
  if (takesPlatformToken(layer.url)) {
    const { pathname } = new URL(absolute(layer.url));
    const branchId = BRANCH_TILE_PATH.exec(pathname)?.[1];
    if (branchId) return (await fetchBranchDataset(branchId)).attribution;
    if (FENESTRA_PATH.test(pathname)) {
      return namedDatasetsAttribution(fenestraDatasetNames(layer, pathname));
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
