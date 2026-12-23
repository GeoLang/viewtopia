// fenestra OGC gateway: WMS GetMap renders a PNG server-side, WFS GetFeature
// returns GeoJSON. Their layer is a ptolemy dataset id.
//
// Both go through the viewtopia proxy at /ogc/, same origin as every other
// scenario. LOADTEST_FENESTRA_URL points them at the published :3003 instead.
//
// fenestra asks ptolemy for the features inside the requested bbox, 10,000 at a
// time, so its latency tracks how many features the bbox has. The budgets below
// are sized for the default layer, the smallest seeded chain. Point it at
// the id of loadtest-wide with LOADTEST_FENESTRA_LAYER to measure a large one.

import { API, DEPTHS, FENESTRA, get, probe, scenario, summaryTo, thresholds } from './lib.js';
import { CHAIN_BBOX, chainDataset } from '../geo.js';

const BBOX = CHAIN_BBOX.join(',');

const SPECS = [
  { op: 'getmap', target: 'wms', p95: 50 },
  { op: 'getfeature', target: 'wfs', p95: 50 },
];

export const options = {
  scenarios: scenario('fenestra'),
  thresholds: thresholds(SPECS),
};

export function setup() {
  if (__ENV.LOADTEST_FENESTRA_LAYER) return { layer: __ENV.LOADTEST_FENESTRA_LAYER };
  const res = probe(`${API}/datasets`);
  if (res.status !== 200) {
    console.warn(`GET /datasets -> ${res.status}: cannot resolve a fenestra layer, ops skipped`);
    return {};
  }
  const datasets = res.json();
  const shallowest = DEPTHS.map(Number)
    .sort((a, b) => a - b)
    .map((d) => chainDataset(d))
    .find((name) => datasets.some((d) => d.name === name));
  const dataset = datasets.find((d) => d.name === (shallowest || 'demo_parcels'));
  if (!dataset) {
    console.warn('no seeded layer for fenestra, ops skipped');
    return {};
  }
  return { layer: dataset.id };
}

export default function (data) {
  if (!data.layer) return;
  get(
    SPECS[0],
    `${FENESTRA}/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${data.layer}` +
      `&STYLES=&CRS=CRS:84&BBOX=${BBOX}&WIDTH=512&HEIGHT=512&FORMAT=image/png`,
  );
  get(
    SPECS[1],
    `${FENESTRA}/wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature` +
      `&TYPENAMES=${data.layer}&COUNT=100&BBOX=${BBOX}`,
  );
}

export const handleSummary = summaryTo(`${__ENV.LOADTEST_OUT || 'out'}/fenestra.json`);
