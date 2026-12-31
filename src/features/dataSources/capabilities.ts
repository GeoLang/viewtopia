import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { absolute, fetchWithPlatformToken } from '../../lib/platformToken';
import { setParam } from '../../store/ogcLayers';

export type CapabilitiesService = 'wms' | 'wmts' | 'wfs';

const VERSIONS: Record<CapabilitiesService, string> = { wms: '1.3.0', wmts: '1.0.0', wfs: '2.0.0' };

export interface Capabilities {
  service: CapabilitiesService;
  root: Element;
}

export function childElements(parent: Element, localName: string): Element[] {
  return [...parent.children].filter((child) => child.localName === localName);
}

export function childElement(parent: Element | undefined, localName: string): Element | undefined {
  return [...(parent?.children ?? [])].find((child) => child.localName === localName);
}

export function elementText(element: Element | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function childText(parent: Element | undefined, localName: string): string {
  return elementText(childElement(parent, localName));
}

export function usableBounds(edges: number[]): LayerBounds | undefined {
  const [west, south, east, north] = edges;
  const isBox = edges.length === 4 && edges.every(Number.isFinite) && west < east && south < north;
  return isBox ? [Math.max(west, -180), Math.max(south, -90), Math.min(east, 180), Math.min(north, 90)] : undefined;
}

export function owsBounds(layer: Element): LayerBounds | undefined {
  const box = childElement(layer, 'WGS84BoundingBox');
  const corners = `${childText(box, 'LowerCorner')} ${childText(box, 'UpperCorner')}`;
  return usableBounds(corners.trim().split(' ').map(Number));
}

export function providerName(root: Element): string | undefined {
  return childText(childElement(root, 'ServiceProvider'), 'ProviderName') || undefined;
}

export function serviceOperation(root: Element, operation: string): Element | undefined {
  const operations = childElement(root, 'OperationsMetadata');
  return operations && childElements(operations, 'Operation').find((element) => element.getAttribute('name') === operation);
}

function serviceOf(root: Element): CapabilitiesService | null {
  if (root.localName === 'WMS_Capabilities' || root.localName === 'WMT_MS_Capabilities') return 'wms';
  if (root.localName === 'WFS_Capabilities') return 'wfs';
  return root.localName === 'Capabilities' && root.namespaceURI?.includes('/wmts/') ? 'wmts' : null;
}

function capabilitiesUrl(address: string, service: CapabilitiesService): string {
  if (/\.xml(\?|$)/i.test(address)) return absolute(address);
  const [base, query] = absolute(address).split('?');
  const parameters = new URLSearchParams(query ?? '');
  setParam(parameters, 'service', service.toUpperCase());
  setParam(parameters, 'version', VERSIONS[service]);
  setParam(parameters, 'request', 'GetCapabilities');
  return `${base}?${parameters}`;
}

export async function fetchCapabilities(address: string, service: CapabilitiesService): Promise<Capabilities> {
  const response = await fetchWithPlatformToken(capabilitiesUrl(address, service));
  if (!response.ok) throw new Error(`GetCapabilities answered HTTP ${response.status}`);
  const root = new DOMParser().parseFromString(await response.text(), 'text/xml').documentElement;
  if (root.localName === 'parsererror' || root.getElementsByTagName('parsererror').length > 0) {
    throw new Error('GetCapabilities is not XML');
  }
  const answered = serviceOf(root);
  if (answered) return { service: answered, root };
  const [exception] = [
    ...root.getElementsByTagNameNS('*', 'ExceptionText'),
    ...root.getElementsByTagNameNS('*', 'ServiceException'),
  ];
  throw new Error(elementText(exception) || 'GetCapabilities has no list of layers');
}
