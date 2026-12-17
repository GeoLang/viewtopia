// fenestra OGC gateway: WMS GetMap renders a PNG server-side, WFS GetFeature
// returns GeoJSON. Both resolve their layer by name against ptolemy datasets.
//
// Both go through the viewtopia proxy at /ogc/, same origin as every other
// scenario. LOADTEST_FENESTRA_URL points them at the published :3003 instead.
//
// fenestra asks ptolemy for the features inside the requested bbox, 10,000 at a
// time, so its latency tracks how many features the bbox has. The budgets below
// are sized for the default layer, the smallest seeded chain. Point it at
// loadtest-wide with LOADTEST_FENESTRA_LAYER to measure a large one.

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
  const names = res.json().map((d) => d.name);
  const shallowest = DEPTHS.map(Number)
    .sort((a, b) => a - b)
    .map((d) => chainDataset(d))
    .find((name) => names.includes(name));
  const layer = shallowest || (names.includes('demo_parcels') ? 'demo_parcels' : null);
  if (!layer) console.warn('no seeded layer for fenestra, ops skipped');
  return { layer };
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
