import { asNumber, asObject, asObjects, asText, labelColumn, restStyle, type Json } from './esriRenderer';
import type { ArcgisSelection, LayerStyle } from './gisProject';

export const MOST_FEATURES = 50_000;
export const EVERY_FEATURE = '1=1';
const DEFAULT_PAGE_SIZE = 1000;

export async function arcgisJson(url: string): Promise<Json> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The service answered HTTP ${response.status}.`);
  const answer = asObject(await response.json());
  // arcgis servers answer errors with HTTP 200
  const error = asObject(answer?.error);
  if (!answer || error) throw new Error(`The service refused: ${asText(error?.message) ?? 'no reason given'}`);
  return answer;
}

export interface ServiceLayer {
  geojson: GeoJSON.FeatureCollection;
  style: LayerStyle;
  alpha: number;
  labelField: string | null;
  attribution: string | null;
}

async function queryLayer({ url, where, bounds }: ArcgisSelection, parameters: Record<string, string>): Promise<Json> {
  const area = bounds && {
    geometry: [bounds.west, bounds.south, bounds.east, bounds.north].join(','),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
  };
  return arcgisJson(`${url}/query?${new URLSearchParams({ where, ...area, ...parameters })}`);
}

export async function arcgisCount(selection: ArcgisSelection): Promise<number | null> {
  return asNumber((await queryLayer(selection, { returnCountOnly: 'true', f: 'json' })).count);
}

export async function arcgisFeatures(selection: ArcgisSelection): Promise<ServiceLayer> {
  const description = await arcgisJson(`${selection.url}?f=json`);
  const count = await arcgisCount(selection);
  if (count !== null && count > MOST_FEATURES) {
    throw new Error(`It has ${count} features, and at most ${MOST_FEATURES} of a service are drawn.`);
  }
  const pageSize = asNumber(description.maxRecordCount) ?? DEFAULT_PAGE_SIZE;
  const features: GeoJSON.Feature[] = [];
  for (;;) {
    const page = await queryLayer(selection, {
      outFields: '*',
      outSR: '4326',
      f: 'geojson',
      resultOffset: String(features.length),
      resultRecordCount: String(pageSize),
    });
    const found = asObjects(page.features) as unknown as GeoJSON.Feature[];
    features.push(...found);
    const isMore = page.exceededTransferLimit === true || asObject(page.properties)?.exceededTransferLimit === true;
    if (found.length === 0 || !isMore) break;
  }
  const located = features.filter(({ geometry }) => geometry !== null);
  if (located.length === 0) throw new Error('The service gave no features.');
  const drawing = asObject(description.drawingInfo);
  const [labelClass] = asObjects(drawing?.labelingInfo);
  const expression = asText(asObject(labelClass?.labelExpressionInfo)?.expression) ?? asText(labelClass?.labelExpression);
  return {
    geojson: { type: 'FeatureCollection', features: located },
    ...restStyle(asObject(drawing?.renderer)),
    labelField: labelColumn(expression).labelField,
    attribution: asText(description.copyrightText),
  };
}
