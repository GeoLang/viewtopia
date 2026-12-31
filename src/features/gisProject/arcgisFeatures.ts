import { asNumber, asObject, asObjects, asText, labelColumn, restStyle, type Json } from './esriRenderer';
import type { LayerStyle } from './gisProject';

export const MOST_FEATURES = 50_000;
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

export async function arcgisFeatures(url: string, where: string): Promise<ServiceLayer> {
  const description = await arcgisJson(`${url}?f=json`);
  const query = (parameters: Record<string, string>) =>
    arcgisJson(`${url}/query?${new URLSearchParams({ where, ...parameters })}`);
  const { count } = await query({ returnCountOnly: 'true', f: 'json' });
  if (typeof count === 'number' && count > MOST_FEATURES) {
    throw new Error(`It has ${count} features, and at most ${MOST_FEATURES} of a service are drawn.`);
  }
  const pageSize = asNumber(description.maxRecordCount) ?? DEFAULT_PAGE_SIZE;
  const features: GeoJSON.Feature[] = [];
  for (;;) {
    const page = await query({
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
