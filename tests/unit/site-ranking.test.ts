import { afterEach, describe, expect, it } from 'vitest';
import type { AgentLayer } from '../../src/store/agentLayers';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import {
  dealSiteScores,
  rankSites,
  type SiteShortlist,
  siteLayer,
  siteShortlist,
  tradeAreaOf,
  tradeAreas,
  writeRankingToLayer,
} from '../../src/features/siteRanking/siteRanking';

function layer(
  id: string,
  rows: Array<Record<string, unknown>>,
  geometryOf: (row: Record<string, unknown>) => GeoJSON.Geometry,
): AgentLayer {
  return {
    id,
    name: `${id}.gpkg`,
    path: `outputs/${id}.gpkg`,
    geojson: {
      type: 'FeatureCollection',
      features: rows.map((properties) => ({
        type: 'Feature',
        geometry: geometryOf(properties),
        properties,
      })),
    },
  };
}

const pointOf = (row: Record<string, unknown>): GeoJSON.Geometry => ({
  type: 'Point',
  coordinates: [row.lon as number, row.lat as number],
});
const bandOf = (row: Record<string, unknown>): GeoJSON.Geometry => {
  const [west, south] = [row.lon as number, row.lat as number];
  return {
    type: 'Polygon',
    coordinates: [[[west, south], [west + 0.01, south], [west, south + 0.01], [west, south]]],
  };
};

// columns as score_sites writes them, ranked with weights population 3 and competition 1
const SCORE_SITES_ROWS = [
  { name: 'King West', lat: 43.6437, lon: -79.4012, total_score: 75, rank: 1, population_raw: 9000, population_score: 100, population_weight: 3, competition_raw: 5, competition_score: 0, competition_weight: 1 },
  { name: 'Leslieville', lat: 43.6601, lon: -79.3301, total_score: 50, rank: 2, population_raw: 6000, population_score: 50, population_weight: 3, competition_raw: 3, competition_score: 50, competition_weight: 1 },
  { name: 'Junction', lat: 43.6655, lon: -79.4701, total_score: 25, rank: 3, population_raw: 3000, population_score: 0, population_weight: 3, competition_raw: 1, competition_score: 100, competition_weight: 1 },
];

// columns as trade_area writes them
const TRADE_AREA_ROWS = [
  { site: 'King West', lat: 43.643749, lon: -79.401151, minutes: 10, mode: 'driving', area_km2: 12.5, population: 40000, population_source: 'GHSL GHS-POP 2020 (zonal sum)', competitors: 6, anchor_transit: 12, census_median_income_mean: 90000 },
  { site: 'Leslieville', lat: 43.660123, lon: -79.330123, minutes: 10, mode: 'driving', area_km2: 14, population: 30000, population_source: 'GHSL GHS-POP 2020 (zonal sum)', competitors: 2, anchor_transit: 12, census_median_income_mean: null },
  { site: 'Junction', lat: 43.665499, lon: -79.470099, minutes: 10, mode: 'driving', area_km2: 11, population: 20000, population_source: 'GHSL GHS-POP 2020 (zonal sum)', competitors: 4, anchor_transit: 12, census_median_income_mean: 70000 },
];

const KING_WEST_AGAIN = { ...SCORE_SITES_ROWS[0], name: 'King & Portland', rank: 2 };

const scoreLayer = (rows: Array<Record<string, unknown>> = SCORE_SITES_ROWS) =>
  layer('site_scores', rows, pointOf);
const tradeAreaLayer = (rows: Array<Record<string, unknown>> = TRADE_AREA_ROWS) =>
  layer('trade_areas', rows, bandOf);

function shortlistOf(...layers: AgentLayer[]): SiteShortlist {
  const shortlist = siteShortlist(layers);
  if (!shortlist) throw new Error('no shortlist in these layers');
  return shortlist;
}

afterEach(() => useAgentLayerStore.getState().clear());

describe('siteShortlist', () => {
  it('reads the scores, the real figures and the weights of a score_sites layer', () => {
    const shortlist = shortlistOf(scoreLayer());

    expect(shortlist.measures.map((measure) => measure.label)).toEqual([
      'Population within 2 km',
      'Competitors within 1 km',
    ]);
    expect(shortlist.weights).toEqual({ population: 3, competition: 1 });
    expect(shortlist.sites[1]).toMatchObject({
      name: 'Leslieville',
      scores: { population: 50, competition: 50 },
      figures: { population: 6000, competition: 3 },
    });
  });

  it('scales trade_area figures to 0 to 100, fewer competitors scoring higher', () => {
    const shortlist = shortlistOf(tradeAreaLayer());

    // the band size rates nothing, and median income is missing for one site
    expect(shortlist.measures.map((measure) => measure.key)).toEqual([
      'population',
      'competitors',
      'anchor_transit',
    ]);
    expect(shortlist.sites.map((site) => site.scores)).toEqual([
      { population: 100, competitors: 0, anchor_transit: 50 },
      { population: 50, competitors: 100, anchor_transit: 50 },
      { population: 0, competitors: 50, anchor_transit: 50 },
    ]);
  });

  it('prefers the scored sites, whose ranks are the numbers on the map', () => {
    const parcels = layer('parcels', [{ apn: '123', lat: 43.6, lon: -79.4 }], pointOf);

    expect(siteShortlist([tradeAreaLayer(), scoreLayer(), parcels])?.layerId).toBe('site_scores');
    expect(siteShortlist([scoreLayer(), tradeAreaLayer(), parcels])?.layerId).toBe('site_scores');
    expect(siteShortlist([parcels])).toBeNull();
  });

  it('keeps the score_sites ranking and weights when a newer trade area reply hid that layer', () => {
    const shortlist = shortlistOf({ ...scoreLayer(), visible: false }, tradeAreaLayer());

    expect(shortlist.source).toBe('score_sites');
    expect(shortlist.weights).toEqual({ population: 3, competition: 1 });
  });

  it('ranks new trade areas when the hidden scores are for other sites', () => {
    const elsewhere = TRADE_AREA_ROWS.map((row) => ({ ...row, lat: row.lat + 1 }));
    const layers = [{ ...scoreLayer(), visible: false }, tradeAreaLayer(elsewhere)];

    expect(siteShortlist(layers)?.source).toBe('trade_area');
  });

  it('labels the measures of a drive time score by the drive', () => {
    const rows = SCORE_SITES_ROWS.map((row) => ({ ...row, minutes: 10, mode: 'driving' }));
    const { measures, source } = shortlistOf(scoreLayer(rows));

    expect(source).toBe('score_sites');
    expect(measures.map((measure) => measure.label)).toEqual([
      'Population within a 10 minute drive',
      'Competitors within a 10 minute drive',
    ]);
    expect(measures.map((measure) => measure.meaning).join(' ')).not.toMatch(/ km|straight line/);
  });

  it('reads the sources and names the competitors geolang counted', () => {
    const recorded = {
      population_source: 'GHSL GHS-POP 2020 (zonal sum)',
      competition_type: 'cafes',
      osm_date: '2026-09-18',
    };
    const scored = shortlistOf(scoreLayer(SCORE_SITES_ROWS.map((row) => ({ ...row, ...recorded }))));
    const meaningOf = ({ measures }: Pick<SiteShortlist, 'measures'>, key: string) =>
      measures.find((measure) => measure.key === key)?.meaning;

    expect(scored.sources).toEqual({
      population: ['GHSL GHS-POP 2020 (zonal sum)'],
      competitors: { type: 'cafes', file: null },
      osmDate: '2026-09-18',
    });
    expect(meaningOf(scored, 'competition')).toBe(
      'Places tagged as "cafes" in OpenStreetMap, within 1 km of the site.',
    );

    const ownList = tradeAreaLayer(TRADE_AREA_ROWS.map((row) => ({ ...row, competitors_path: 'rivals.gpkg' })));
    const expected = 'Places in the competitor list "rivals.gpkg", in the trade area.';
    expect(meaningOf(shortlistOf(ownList), 'competitors')).toBe(expected);
    expect(meaningOf(tradeAreas([ownList]) ?? { measures: [] }, 'competitors')).toBe(expected);
  });

  it('lists the sites geolang left out', () => {
    const rows = SCORE_SITES_ROWS.map((row) => ({ ...row, sites_left_out: '["99999 Yonge St", "Plaza"]' }));

    expect(shortlistOf(scoreLayer(rows)).leftOut).toEqual(['99999 Yonge St', 'Plaza']);
  });
});

describe('siteLayer', () => {
  it('lists one place once, with the other name it was given', () => {
    const [king, leslieville, junction] = SCORE_SITES_ROWS;
    const numbered = siteLayer(scoreLayer([king, KING_WEST_AGAIN, leslieville, junction]));
    const { sites } = shortlistOf(numbered);

    expect(sites.map((site) => [site.drawnRank, site.name])).toEqual([
      [1, 'King West'],
      [2, 'Leslieville'],
      [3, 'Junction'],
    ]);
    expect(sites.map((site) => site.alsoListedAs)).toEqual([['King & Portland'], [], []]);
    expect(numbered.style).toMatchObject({ markerNumberField: 'rank', markerTitleField: 'name' });
  });

  it('keeps two sites a block apart', () => {
    const nextBlock = { ...KING_WEST_AGAIN, lat: 43.6447 };
    expect(siteLayer(scoreLayer([...SCORE_SITES_ROWS, nextBlock])).geojson.features).toHaveLength(4);
  });

  it('draws the trade area of a repeated site once', () => {
    const again = { ...TRADE_AREA_ROWS[0], site: 'King & Portland' };
    const { geojson } = siteLayer(tradeAreaLayer([...TRADE_AREA_ROWS, again]));

    expect(geojson.features.map((feature) => feature.properties?.site)).toEqual([
      'King West',
      'Leslieville',
      'Junction',
    ]);
  });

  it('leaves any other layer as it is', () => {
    const parcels = layer('parcels', [{ apn: '123', lat: 43.6, lon: -79.4 }], pointOf);
    expect(siteLayer(parcels)).toBe(parcels);
  });
});

describe('rankSites', () => {
  it('matches the total and rank score_sites wrote for the same weights', () => {
    const ranked = rankSites(shortlistOf(scoreLayer()).sites, { population: 3, competition: 1 });

    expect(ranked.map((site) => [site.name, site.total, site.rank])).toEqual(
      SCORE_SITES_ROWS.map((row) => [row.name, row.total_score, row.rank]),
    );
  });

  it('re-ranks when a weight moves', () => {
    const ranked = rankSites(shortlistOf(scoreLayer()).sites, { population: 1, competition: 3 });

    expect(ranked.map((site) => site.name)).toEqual(['Junction', 'Leslieville', 'King West']);
    expect(ranked[0]).toMatchObject({ rank: 1, total: 75 });
  });

  it('scores every site 0 when every weight is 0', () => {
    const ranked = rankSites(shortlistOf(scoreLayer()).sites, { population: 0, competition: 0 });

    expect(ranked.map((site) => site.total)).toEqual([0, 0, 0]);
  });
});

describe('writeRankingToLayer', () => {
  it('gives the layer the new ranks and weights, which is what a shared map reads', () => {
    useAgentLayerStore.getState().setLayers([siteLayer(scoreLayer())]);
    const before = shortlistOf(...useAgentLayerStore.getState().layers);
    const weights = { population: 1, competition: 3 };
    writeRankingToLayer(before, rankSites(before.sites, weights), weights);

    const after = shortlistOf(...useAgentLayerStore.getState().layers);
    expect(after.weights).toEqual(weights);
    expect(after.sites.map((site) => [site.name, site.drawnRank])).toEqual([
      ['King West', 3],
      ['Leslieville', 2],
      ['Junction', 1],
    ]);
  });

  it('takes the number off a site that is not ranked', () => {
    useAgentLayerStore.getState().setLayers([siteLayer(scoreLayer())]);
    const shortlist = shortlistOf(...useAgentLayerStore.getState().layers);
    const onlyJunction = rankSites([shortlist.sites[2]], shortlist.weights);
    writeRankingToLayer(shortlist, onlyJunction, shortlist.weights);

    expect(
      shortlistOf(...useAgentLayerStore.getState().layers).sites.map((site) => site.drawnRank),
    ).toEqual([null, null, 1]);
  });
});

describe('ranking a filtered layer', () => {
  const storedShortlist = () => shortlistOf(...useAgentLayerStore.getState().layers);
  const filterBy = (field: string, op: '>=' | '<=', value: string) =>
    useAgentLayerStore
      .getState()
      .setFeatureDisplay('site_scores', { filter: [{ field, op, value }] });

  it('ranks the sites the filter leaves and keeps the others in the layer', () => {
    useAgentLayerStore.getState().addLayer(scoreLayer());
    filterBy('competition_raw', '<=', '3');

    const shortlist = storedShortlist();
    const ranked = rankSites(shortlist.sites, shortlist.weights);
    expect(ranked.map(({ name, rank }) => [name, rank])).toEqual([
      ['Leslieville', 1],
      ['Junction', 2],
    ]);
    writeRankingToLayer(shortlist, ranked, shortlist.weights);

    const [layer] = useAgentLayerStore.getState().layers;
    const ranksOf = (features: GeoJSON.Feature[]) =>
      features.map(({ properties }) => [properties?.name, properties?.rank]);
    expect(ranksOf(layer.geojson.features)).toEqual([['Leslieville', 1], ['Junction', 2]]);
    expect(ranksOf(layer.sourceGeojson!.features)).toEqual([
      ['King West', null],
      ['Leslieville', 1],
      ['Junction', 2],
    ]);
  });

  it('ranks every site when the filter is on the total score, so new weights can bring one back', () => {
    useAgentLayerStore.getState().addLayer(scoreLayer());
    filterBy('total_score', '>=', '60');
    const shownNames = () =>
      useAgentLayerStore.getState().layers[0].geojson.features.map((f) => f.properties?.name);
    expect(shownNames()).toEqual(['King West']);

    const weights = { population: 0, competition: 1 };
    const shortlist = storedShortlist();
    writeRankingToLayer(shortlist, rankSites(shortlist.sites, weights), weights);
    expect(shownNames()).toEqual(['Junction']);
  });
});

describe('tradeAreas', () => {
  it('finds the trade area of a scored site, whose coordinates are rounded further', () => {
    const areas = tradeAreas([tradeAreaLayer()]);
    const { sites } = shortlistOf(scoreLayer());

    expect(sites.map((site) => tradeAreaOf(site, areas?.areas ?? [])?.name)).toEqual([
      'King West',
      'Leslieville',
      'Junction',
    ]);
    expect(areas?.measures.map((measure) => measure.label)).toEqual([
      'Population',
      'Competitors',
      'Transit stops',
      'Median income (average of census areas)',
      'Area',
    ]);
  });
});

describe('dealSiteScores', () => {
  it('keeps the deal sites whose label names a scored site and lists the rest as unscored', () => {
    const matched = dealSiteScores(shortlistOf(scoreLayer()).sites, [
      { featureId: 'parcel-1', label: ' junction ' },
      { featureId: 'parcel-2', label: 'Liberty Village' },
      { featureId: 'parcel-3', label: 'King West' },
    ]);

    expect(matched.sites.map((site) => site.name)).toEqual(['Junction', 'King West']);
    expect(matched.unscored).toEqual([{ featureId: 'parcel-2', label: 'Liberty Village' }]);
  });

  it('matches a site read from a ptolemy layer by its feature id, whatever its label says', () => {
    const rows = SCORE_SITES_ROWS.map((row, index) => ({ ...row, feature_id: `parcel-${index + 1}` }));
    const matched = dealSiteScores(shortlistOf(scoreLayer(rows)).sites, [
      { featureId: 'parcel-3', label: '12 Dundas St W' },
      { featureId: 'parcel-9', label: 'King West' },
    ]);

    expect(matched.sites.map((site) => site.name)).toEqual(['Junction']);
    expect(matched.unscored).toEqual([{ featureId: 'parcel-9', label: 'King West' }]);
  });

  it('counts a site once when the deal has both of its names', () => {
    const numbered = siteLayer(scoreLayer([...SCORE_SITES_ROWS, KING_WEST_AGAIN]));
    const matched = dealSiteScores(shortlistOf(numbered).sites, [
      { featureId: 'parcel-1', label: 'King & Portland' },
      { featureId: 'parcel-2', label: 'King West' },
    ]);

    expect(matched.sites.map((site) => site.name)).toEqual(['King West']);
    expect(matched.unscored).toEqual([]);
  });
});
