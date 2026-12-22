import type { CompSale } from '../../components/tools/CompsPanel';
import { leftOutNote, repeatedSiteNotes } from '../../features/siteRanking/SiteRankingTable';
import { figureText, isAverageOfMedians, type SiteMeasure, type TravelTime, travelTimeText } from '../../features/siteRanking/siteMeasures';
import {
  type RankedSite,
  type SiteShortlist,
  type TradeAreas,
  tradeAreaOf,
} from '../../features/siteRanking/siteRanking';

export interface ReportCell {
  text: string;
  detail?: string;
}

export interface ReportColumn {
  header: string;
  isNumber: boolean;
}

export interface ReportTable {
  title: string;
  note: string;
  columns: ReportColumn[];
  rows: ReportCell[][];
  // repeated when the table is too wide for one page and goes on in a second block
  keyColumnCount: number;
}

export interface SiteReport {
  title: string;
  clientName: string;
  createdOn: string;
  summary: string;
  tradeAreaLabel: string | null;
  sites: { rank: number; name: string; total: string }[];
  ranking: ReportTable;
  tradeAreas: ReportTable | null;
  comps: ReportTable | null;
  scoreText: string;
  measures: ReportTable;
  siteNotes: string[];
  sources: ReportTable;
  limits: string[];
}

export interface SiteReportInput {
  title: string;
  clientName: string;
  createdOn: string;
  shortlist: SiteShortlist;
  weights: Record<string, number>;
  ranked: RankedSite[];
  unscoredNames: string[];
  tradeAreas: TradeAreas | null;
  comps: CompSale[];
  basemap: { name: string; credit: string };
}

const TOTAL_DECIMALS = 1;

const text = (header: string): ReportColumn => ({ header, isNumber: false });
const number = (header: string): ReportColumn => ({ header, isNumber: true });
const cells = (...texts: string[]): ReportCell[] => texts.map((value) => ({ text: value }));

function sentenceList(words: string[]): string {
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

function lowerFirst(words: string): string {
  return words.charAt(0).toLowerCase() + words.slice(1);
}

function summaryText(ranked: RankedSite[], measures: SiteMeasure[]): string {
  const compared = `${ranked.length} candidate ${ranked.length === 1 ? 'site' : 'sites'} compared on ${sentenceList(
    measures.map((measure) => lowerFirst(measure.label)),
  )}.`;
  if (ranked.length === 0) return compared;
  const [first, second] = ranked;
  const firstTotal = first.total.toFixed(TOTAL_DECIMALS);
  const leader = `${first.name} ranks first with ${firstTotal} out of 100`;
  if (!second) return `${compared} ${leader}.`;
  const secondTotal = second.total.toFixed(TOTAL_DECIMALS);
  return firstTotal === secondTotal
    ? `${compared} ${leader}, by less than 0.1 over ${second.name}.`
    : `${compared} ${leader}, ahead of ${second.name} with ${secondTotal}.`;
}

function rankingTable(ranked: RankedSite[], measures: SiteMeasure[]): ReportTable {
  return {
    title: 'Ranking',
    note: 'Each measure shows the real figure, with its score out of 100 below it.',
    columns: [
      number('Rank'),
      text('Site'),
      number('Overall score'),
      ...measures.map((measure) => number(measure.label)),
    ],
    rows: ranked.map((site) => [
      ...cells(String(site.rank), site.name, site.total.toFixed(TOTAL_DECIMALS)),
      ...measures.map((measure) => ({
        text: figureText(site.figures[measure.key], measure),
        detail: `score ${site.scores[measure.key].toFixed(0)}`,
      })),
    ]),
    keyColumnCount: 2,
  };
}

function tradeAreasTable(
  ranked: RankedSite[],
  { areas, measures }: TradeAreas,
): ReportTable {
  return {
    title: 'Trade areas',
    note: 'What is inside the area reached from each site in the travel time shown. Areas overlap, so the same people and businesses can count for several sites.',
    columns: [
      number('Rank'),
      text('Site'),
      text('Travel time'),
      ...measures.map((measure) => number(measure.label)),
    ],
    rows: ranked.map((site) => {
      const area = tradeAreaOf(site, areas);
      return [
        ...cells(String(site.rank), site.name, area ? travelTimeText(area) : 'none'),
        ...measures.map((measure) => ({
          text: figureText(area ? area.figures[measure.key] : null, measure),
        })),
      ];
    }),
    keyColumnCount: 2,
  };
}

function compsTable(comps: CompSale[]): ReportTable {
  return {
    title: 'Comparable sales',
    note: 'Sales found near the parcel searched last, not near every site.',
    columns: [text('Address'), number('Price'), number('Price per sq ft'), text('Date'), number('Distance')],
    rows: comps.map((comp) =>
      cells(
        comp.address,
        `$${comp.salePrice.toLocaleString('en-US')}`,
        `$${comp.pricePerSqft.toFixed(0)}`,
        comp.saleDate,
        `${comp.distance.toFixed(2)} mi`,
      ),
    ),
    keyColumnCount: 1,
  };
}

function measuresTable(measures: SiteMeasure[], weights: Record<string, number>): ReportTable {
  const totalWeight = measures.reduce((sum, measure) => sum + weights[measure.key], 0);
  return {
    title: 'How the scores work',
    note: '',
    columns: [text('Measure'), text('What it counts'), text('Highest score goes to'), number('Weight')],
    rows: measures.map((measure) => {
      const share = totalWeight > 0 ? Math.round((weights[measure.key] / totalWeight) * 100) : 0;
      return [
        ...cells(measure.label, measure.meaning, measure.fewerIsBetter ? 'The fewest' : 'The most'),
        { text: `${share}%`, detail: `weight ${weights[measure.key]}` },
      ];
    }),
    keyColumnCount: 1,
  };
}

interface DataSource {
  name: string;
  usedFor: string;
  date: string;
  credit: string;
}

const GHSL: Omit<DataSource, 'usedFor'> = {
  name: 'GHS-POP population grid, about 1 km cells',
  date: '2020 estimate',
  credit: 'European Commission, Joint Research Centre, GHSL. CC BY 4.0',
};
const WORLDPOP: Omit<DataSource, 'usedFor'> = {
  name: 'WorldPop population grid, 100 m cells',
  date: '2020 estimate',
  credit: 'WorldPop, University of Southampton. CC BY 4.0',
};

// geolang writes this where the census areas cover part of the area it measured
const CENSUS_AND_GRID = /^(.*), and ((?:GHSL|WorldPop) .*) for the \d+% of the area outside it$/;
const NO_POPULATION_SOURCE = 'unavailable';

interface PopulationSources {
  censuses: string[];
  usesGhsl: boolean;
  usesWorldPop: boolean;
  isUnknown: boolean;
}

function populationSources({ shortlist, tradeAreas }: SiteReportInput): PopulationSources {
  const recorded = [...shortlist.sources.population, ...(tradeAreas?.sources.population ?? [])]
    .flatMap((source) => CENSUS_AND_GRID.exec(source)?.slice(1) ?? source)
    .filter((source) => source !== NO_POPULATION_SOURCE);
  const isGhsl = (source: string) => source.startsWith('GHSL ');
  const isWorldPop = (source: string) => source.startsWith('WorldPop ');
  return {
    censuses: [...new Set(recorded.filter((source) => !isGhsl(source) && !isWorldPop(source)))],
    usesGhsl: recorded.some(isGhsl),
    usesWorldPop: recorded.some(isWorldPop),
    isUnknown:
      shortlist.measures.some((measure) => measure.key === 'population') &&
      shortlist.sources.population.length === 0,
  };
}

function populationRows({ censuses, usesGhsl, usesWorldPop, isUnknown }: PopulationSources): DataSource[] {
  const usedFor = 'Population';
  return [
    ...censuses.map((credit) => ({
      name: 'Census population counts',
      usedFor,
      date: 'As stated in the credit',
      credit,
    })),
    ...(usesGhsl ? [{ ...GHSL, usedFor }] : []),
    ...(usesWorldPop ? [{ ...WORLDPOP, usedFor }] : []),
    ...(isUnknown
      ? [
          {
            name: 'Unknown population source',
            usedFor,
            date: 'Unknown',
            credit: 'The scored sites do not name their population source',
          },
        ]
      : []),
  ];
}

function longDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-CA', { dateStyle: 'long', timeZone: 'UTC' });
}

function osmDateText({ shortlist, tradeAreas, createdOn }: SiteReportInput): string {
  const dates = [shortlist.sources.osmDate, tradeAreas?.sources.osmDate].flatMap((date) => date ?? []);
  if (dates.length === 0) return `Copy in use on ${createdOn}`;
  return `Data of ${sentenceList([...new Set(dates)].sort().map(longDate))}`;
}

function competitorFiles({ shortlist, tradeAreas }: SiteReportInput): string[] {
  const files = [shortlist, tradeAreas].flatMap((layer) => layer?.sources.competitors.file ?? []);
  return [...new Set(files)];
}

function sourcesTable(input: SiteReportInput): ReportTable {
  const { shortlist, comps, basemap, createdOn } = input;
  const measureKeys = shortlist.measures.map((measure) => measure.key);
  const tradeAreaKeys = input.tradeAreas?.measures.map((measure) => measure.key) ?? [];
  const saleDates = comps.map((comp) => comp.saleDate).sort();
  const files = competitorFiles(input);
  const sources: DataSource[] = [
    ...populationRows(populationSources(input)),
    {
      name: 'OpenStreetMap',
      usedFor: `Roads and travel times, transit stops, businesses${files.length > 0 ? ' other than the listed competitors' : ''}`,
      date: osmDateText(input),
      credit: '© OpenStreetMap contributors. ODbL 1.0',
    },
    ...files.map((file) => ({
      name: `Competitor list "${file}"`,
      usedFor: 'Competitors',
      date: 'As stated by its publisher',
      credit: 'As stated by its publisher',
    })),
    ...(measureKeys.includes('flood_risk')
      ? [{ name: 'SRTM elevation, 90 m', usedFor: 'Ground elevation', date: '2000', credit: 'NASA, through OpenTopoData' }]
      : []),
    ...([...measureKeys, ...tradeAreaKeys].some((key) => key.startsWith('census_'))
      ? [
          {
            name: 'Census areas chosen in the request',
            usedFor: 'Census figures',
            date: 'As stated by their publisher',
            credit: 'As stated by their publisher',
          },
        ]
      : []),
    ...(comps.length > 0
      ? [
          {
            name: 'Sales records loaded in this workspace',
            usedFor: 'Comparable sales',
            date: `Sales from ${saleDates[0]} to ${saleDates.at(-1)}`,
            credit: 'As stated by their publisher',
          },
        ]
      : []),
    { name: basemap.name, usedFor: 'Map background', date: `Copy in use on ${createdOn}`, credit: basemap.credit },
  ];
  return {
    title: 'Data sources',
    note: '',
    columns: [text('Source'), text('Used for'), text('Date'), text('Credit and licence')],
    rows: sources.map((source) => cells(source.name, source.usedFor, source.date, source.credit)),
    keyColumnCount: 1,
  };
}

function limitTexts(
  shortlist: SiteShortlist,
  population: PopulationSources,
  measures: SiteMeasure[],
  travelTimes: TravelTime[],
): string[] {
  // a ranking made from the trade areas lists the same measures again
  const medians = new Map(
    measures.filter((measure) => isAverageOfMedians(measure.key)).map((measure) => [measure.key, measure]),
  );
  return [
    ...(travelTimes.some((travelTime) => travelTime.mode === 'driving')
      ? [
          'Travel times come from road types and speed limits, without live or typical traffic. At busy hours a trip takes longer and the area reached is smaller.',
        ]
      : []),
    ...(travelTimes.some((travelTime) => travelTime.mode !== 'driving')
      ? ['Walking and cycling times use one speed for each road type, without hills or waits at crossings.']
      : []),
    ...(shortlist.source === 'score_sites' && !shortlist.travelTime ? ['Distances of 1 km and 2 km are straight lines, not routes.'] : []),
    ...(population.censuses.length > 0
      ? [
          'Census population is counted by the share of each census area that is inside, as if people lived evenly across it.',
        ]
      : []),
    ...(population.usesGhsl || population.usesWorldPop
      ? [
          'Population from a grid is a modelled estimate for 2020 on coarse cells, not a count of current residents. Sites close together and small trade areas can show the same number.',
        ]
      : []),
    'OpenStreetMap is kept by volunteers. A business can be missing, closed or listed twice, so check competitor counts on the ground.',
    ...[...medians.values()].map((measure) => `${measure.label}: ${lowerFirst(measure.meaning)}`),
    'The ranking covers only the measures listed here, and nothing else about a site, such as rent, zoning and lease terms.',
  ];
}

export function siteReport(input: SiteReportInput): SiteReport {
  const { shortlist, weights, ranked, comps } = input;
  const { measures } = shortlist;
  const areas = input.tradeAreas?.areas ?? [];
  const drawnAreas = ranked.flatMap((site) => tradeAreaOf(site, areas) ?? []);
  const travelTimes = [...new Set(drawnAreas.map(travelTimeText))];
  const hasTradeAreas = drawnAreas.length > 0;
  const missing = leftOutNote([...new Set([...shortlist.leftOut, ...(input.tradeAreas?.leftOut ?? [])])]);
  return {
    title: input.title,
    clientName: input.clientName,
    createdOn: input.createdOn,
    summary: summaryText(ranked, measures),
    tradeAreaLabel: hasTradeAreas ? `Trade area, ${sentenceList(travelTimes)}` : null,
    sites: ranked.map(({ rank, name, total }) => ({ rank, name, total: total.toFixed(TOTAL_DECIMALS) })),
    ranking: rankingTable(ranked, measures),
    tradeAreas: hasTradeAreas && input.tradeAreas ? tradeAreasTable(ranked, input.tradeAreas) : null,
    comps: comps.length > 0 ? compsTable(comps) : null,
    scoreText: `Each measure is scaled across the ${shortlist.sites.length} sites that were scored. The best site gets 100, the weakest gets 0 and the others fall between. A score of 0 means last of these sites, not a bad site. The overall score is the average of the measures by weight.`,
    measures: measuresTable(measures, weights),
    siteNotes: [
      ...repeatedSiteNotes(ranked),
      ...(missing ? [missing] : []),
      ...(input.unscoredNames.length > 0
        ? [`In the shortlist without a score: ${input.unscoredNames.join(', ')}.`]
        : []),
    ],
    sources: sourcesTable(input),
    limits: limitTexts(
      shortlist,
      populationSources(input),
      hasTradeAreas && input.tradeAreas ? [...measures, ...input.tradeAreas.measures] : measures,
      shortlist.travelTime ? [shortlist.travelTime, ...drawnAreas] : drawnAreas,
    ),
  };
}
