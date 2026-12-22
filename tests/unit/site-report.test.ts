import { describe, expect, it } from 'vitest';
import type { CompSale } from '../../src/components/tools/CompsPanel';
import { scoreSitesMeasure, tradeAreaMeasure } from '../../src/features/siteRanking/siteMeasures';
import type { RankedSite, RecordedSources, SiteShortlist, TradeAreas } from '../../src/features/siteRanking/siteRanking';
import { type SiteReportInput, siteReport } from '../../src/plugins/real-estate/siteReport';
import { siteReportPdf } from '../../src/plugins/real-estate/siteReportPdf';

const ONE_PIXEL_JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';

const site = (rank: number, name: string, lng: number, total: number): RankedSite => ({
  row: rank - 1,
  rank,
  name,
  total,
  alsoListedAs: [],
  featureId: null,
  position: { lng, lat: 43.65 },
  drawnRank: rank,
  scores: { population: 100 - rank, competition: rank },
  figures: { population: 127473, competition: 37 },
});

const JUNCTION = { ...site(1, 'Junction', -79.47, 75), alsoListedAs: ['Dundas & Keele'] };
const KING_WEST = site(2, 'King West', -79.4, 25);

const GHSL_SOURCES: RecordedSources = {
  population: ['GHSL GHS-POP 2020 (zonal sum)'],
  competitors: { type: 'cafes', file: null },
  osmDate: null,
};

const SHORTLIST: SiteShortlist = {
  source: 'score_sites',
  travelTime: null,
  layerId: 'site_scores',
  layerName: 'Site scores',
  geojson: { type: 'FeatureCollection', features: [] },
  measures: ['population', 'competition'].map((criterion) => scoreSitesMeasure(criterion, null)),
  weights: { population: 1, competition: 3 },
  sites: [JUNCTION, KING_WEST],
  leftOut: ['99999 Yonge St'],
  sources: GHSL_SOURCES,
};

const TRADE_AREAS: TradeAreas = {
  measures: ['population', 'competitors', 'census_median_income_mean'].map(tradeAreaMeasure),
  leftOut: ['99999 Yonge St'],
  sources: GHSL_SOURCES,
  areas: [KING_WEST, JUNCTION].map((place) => ({
    name: place.name,
    position: place.position,
    minutes: 10,
    mode: 'driving',
    figures: { population: 242182, competitors: 311, census_median_income_mean: 90000.4 },
    geometry: { type: 'Polygon', coordinates: [] },
  })),
};

const COMP: CompSale = {
  address: '12 Dundas St W',
  saleDate: '2026-05-01',
  salePrice: 1250000,
  sqft: 2500,
  pricePerSqft: 500.4,
  bedrooms: 0,
  bathrooms: 0,
  yearBuilt: 1990,
  distance: 0.4567,
  lat: 43.65,
  lng: -79.38,
};

const INPUT: SiteReportInput = {
  title: 'Toronto cafe shortlist',
  clientName: 'Bean & Leaf',
  createdOn: 'December 22, 2026',
  shortlist: SHORTLIST,
  weights: SHORTLIST.weights,
  ranked: [JUNCTION, KING_WEST],
  unscoredNames: [],
  tradeAreas: TRADE_AREAS,
  comps: [],
  basemap: { name: 'OpenFreeMap basemap', credit: 'OpenFreeMap' },
};

const texts = (rows: { text: string }[][]) => rows.map((row) => row.map((cell) => cell.text));

describe('siteReport', () => {
  it('puts the real figure beside each score', () => {
    const { ranking, summary } = siteReport(INPUT);

    expect(ranking.columns.map((column) => column.header)).toEqual([
      'Rank',
      'Site',
      'Overall score',
      'Population within 2 km',
      'Competitors within 1 km',
    ]);
    expect(texts(ranking.rows)[0]).toEqual(['1', 'Junction', '75.0', '127,473', '37']);
    expect(ranking.rows[0][3].detail).toBe('score 99');
    expect(summary).toContain('Junction ranks first with 75.0 out of 100, ahead of King West with 25.0.');
  });

  it('lists each trade area by rank with its travel time', () => {
    const { tradeAreas, tradeAreaLabel } = siteReport(INPUT);

    expect(tradeAreaLabel).toBe('Trade area, 10 minute drive');
    expect(texts(tradeAreas?.rows ?? [])).toEqual([
      ['1', 'Junction', '10 minute drive', '242,182', '311', '90,000'],
      ['2', 'King West', '10 minute drive', '242,182', '311', '90,000'],
    ]);
  });

  it('says what each score counts and what it weighs', () => {
    const { measures } = siteReport(INPUT);

    expect(texts(measures.rows)).toEqual([
      ['Population within 2 km', expect.stringContaining('within 2 km'), 'The most', '25%'],
      ['Competitors within 1 km', expect.stringContaining('competing type'), 'The fewest', '75%'],
    ]);
  });

  it('names the merged and the left out sites once', () => {
    expect(siteReport(INPUT).siteNotes).toEqual([
      'Dundas & Keele is at the same place as Junction and is counted once.',
      'Left out, no location was found for: 99999 Yonge St.',
    ]);
  });

  it('dates and credits the sources, and states the traffic and median income limits', () => {
    const { sources, limits } = siteReport(INPUT);

    expect(texts(sources.rows).map(([name, , date]) => [name, date])).toEqual([
      ['GHS-POP population grid, about 1 km cells', '2020 estimate'],
      ['OpenStreetMap', 'Copy in use on December 22, 2026'],
      ['Census areas chosen in the request', 'As stated by their publisher'],
      ['OpenFreeMap basemap', 'Copy in use on December 22, 2026'],
    ]);
    expect(sources.rows[0][3].text).toContain('CC BY 4.0');
    expect(sources.rows[1][3].text).toContain('© OpenStreetMap contributors');
    expect(limits.join(' ')).toContain('without live or typical traffic');
    expect(limits.join(' ')).toContain('It is not the median of the trade area.');
  });

  const reportWithSources = (sources: Partial<RecordedSources>) => {
    const report = siteReport({
      ...INPUT,
      shortlist: { ...SHORTLIST, sources: { ...GHSL_SOURCES, ...sources } },
      tradeAreas: null,
    });
    return { rows: texts(report.sources.rows), limits: report.limits.join(' ') };
  };
  const CENSUS = 'Adapted from Statistics Canada, 2021 Census of Population.';
  const GHSL_NAME = 'GHS-POP population grid, about 1 km cells';
  const WORLDPOP_NAME = 'WorldPop population grid, 100 m cells';

  it.each([
    [['WorldPop wpgpas 2020 (age-sex pyramid sum)'], [WORLDPOP_NAME], false, true],
    [[CENSUS], ['Census population counts'], true, false],
    [
      [CENSUS, `${CENSUS}, and GHSL GHS-POP 2020 (zonal sum) for the 12% of the area outside it`],
      ['Census population counts', GHSL_NAME],
      true,
      true,
    ],
    [
      [`${CENSUS}, and WorldPop wpgpas 2020 (age-sex pyramid sum) for the 5% of the area outside it`],
      ['Census population counts', WORLDPOP_NAME],
      true,
      true,
    ],
    [['unavailable'], [], false, false],
    [[], ['Unknown population source'], false, false],
  ])('names the population source geolang recorded as %j', (population, names, hasCensusLimit, hasGridLimit) => {
    const { rows, limits } = reportWithSources({ population });
    const populationRows = rows.filter(([, usedFor]) => usedFor === 'Population');

    expect(populationRows.map(([name]) => name)).toEqual(names);
    expect(populationRows.some(([, , , credit]) => credit === CENSUS)).toBe(hasCensusLimit);
    expect(limits.includes('share of each census area')).toBe(hasCensusLimit);
    expect(limits.includes('estimate for 2020')).toBe(hasGridLimit);
  });

  it('dates the OpenStreetMap data and lists the competitor file of the request', () => {
    const { rows } = reportWithSources({
      osmDate: '2026-09-18',
      competitors: { type: null, file: 'rivals.gpkg' },
    });

    expect(rows.find(([name]) => name === 'OpenStreetMap')?.[2]).toBe('Data of September 18, 2026');
    expect(rows.map(([name]) => name)).toContain('Competitor list "rivals.gpkg"');
  });

  it('explains an average of medians once when the trade areas are what is ranked', () => {
    const measures = TRADE_AREAS.measures;
    const { limits } = siteReport({
      ...INPUT,
      shortlist: { ...SHORTLIST, source: 'trade_area', measures },
      weights: Object.fromEntries(measures.map((measure) => [measure.key, 1])),
      ranked: [
        {
          ...JUNCTION,
          scores: Object.fromEntries(measures.map((measure) => [measure.key, 50])),
          figures: TRADE_AREAS.areas[1].figures,
        },
      ],
    });

    expect(limits.filter((limit) => limit.includes('not the median'))).toHaveLength(1);
  });

  it('ranks a drive time score by its weights and states the traffic limit, not a distance', () => {
    const travelTime = { minutes: 10, mode: 'driving' };
    const measures = ['population', 'competition'].map((criterion) => scoreSitesMeasure(criterion, travelTime));
    const { ranking, limits } = siteReport({
      ...INPUT,
      shortlist: { ...SHORTLIST, travelTime, measures },
      tradeAreas: null,
    });

    expect(ranking.columns.at(-1)?.header).toBe('Competitors within a 10 minute drive');
    expect(limits.join(' ')).toContain('without live or typical traffic');
    expect(limits.join(' ')).not.toContain('straight lines');
  });

  it('leaves the trade areas and their traffic limit out when there are none', () => {
    const { tradeAreas, tradeAreaLabel, limits } = siteReport({ ...INPUT, tradeAreas: null });

    expect(tradeAreas).toBeNull();
    expect(tradeAreaLabel).toBeNull();
    expect(limits.join(' ')).not.toContain('traffic');
  });

  it('has the comparable sales the comps panel found, with their dates', () => {
    const { comps, sources } = siteReport({ ...INPUT, comps: [COMP] });

    expect(texts(comps?.rows ?? [])).toEqual([['12 Dundas St W', '$1,250,000', '$500', '2026-05-01', '0.46 mi']]);
    expect(texts(sources.rows).flat()).toContain('Sales from 2026-05-01 to 2026-05-01');
  });
});

describe('siteReportPdf', () => {
  it('writes the title, the client, the map and a page number', () => {
    const doc = siteReportPdf(siteReport(INPUT), ONE_PIXEL_JPEG);
    const content = doc.output();

    expect(content).toContain('(Toronto cafe shortlist)');
    expect(content).toContain('(Prepared for Bean & Leaf)');
    expect(content).toContain('/Subtype /Image');
    expect(content).toContain(`Page 1 of ${doc.getNumberOfPages()}`);
  });

  it('runs a long ranking onto more pages without losing a site', () => {
    const ranked = Array.from({ length: 60 }, (_, index) => site(index + 1, `Candidate ${index + 1}`, -79, 60 - index));
    const content = siteReportPdf(siteReport({ ...INPUT, ranked }), ONE_PIXEL_JPEG).output();

    for (const { name } of ranked) expect(content).toContain(`(${name})`);
  });

  it('starts a second block for the columns that do not fit the page', () => {
    const columns = Array.from({ length: 14 }, (_, index) => `anchor_category${index}`);
    const tradeAreas = {
      ...TRADE_AREAS,
      measures: columns.map(tradeAreaMeasure),
      areas: TRADE_AREAS.areas.map((area) => ({
        ...area,
        figures: Object.fromEntries(columns.map((column, index) => [column, 7000 + index])),
      })),
    };
    const report = siteReport({ ...INPUT, tradeAreas });
    const doc = siteReportPdf(report, ONE_PIXEL_JPEG);
    const content = doc.output();
    const pageWidthPoints = 595;

    for (let index = 0; index < columns.length; index++) {
      expect(content).toContain(`(Category${index})`);
      expect(content).toContain(`(7,0${String(index).padStart(2, '0')})`);
    }
    const textStarts = [...content.matchAll(/([\d.]+) [\d.]+ Td/g)].map((match) => Number(match[1]));
    expect(Math.max(...textStarts)).toBeLessThan(pageWidthPoints);
  });
});
