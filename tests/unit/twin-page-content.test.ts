import { describe, expect, it } from 'vitest';
import { changeItemTexts, EditConflict, moveItem, removeItem } from '../../src/features/twinPage/catalogueEdits';
import {
  EMPTY_TWIN_PAGE,
  parseTwinPage,
  type CatalogueEntry,
  type CatalogueFolder,
  type CatalogueItem,
  type EntrySource,
  type Story,
  type StoryStep,
  type TwinPageContent,
} from '../../src/features/twinPage/content';
import { serviceOfSource, sourceOfService } from '../../src/features/twinPage/layerSources';
import { changeStep, changeStory, moveStep, removeStep, removeStory } from '../../src/features/twinPage/storyEdits';

const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const WMS: EntrySource = { kind: 'service', type: 'wms', url: 'https://maps.example/wms?map=city', layer: 'trees' };
const CKAN: EntrySource = { kind: 'portal', type: 'ckan', url: 'https://data.example', query: '' };

const entry = (number: number, changes: object = {}): CatalogueEntry => ({
  id: id(number),
  name: `Entry ${number}`,
  description: '',
  credit: '',
  licence: '',
  source: WMS,
  ...changes,
});
const folder = (number: number, children: CatalogueItem[]): CatalogueFolder => ({
  id: id(number),
  name: `Folder ${number}`,
  description: '',
  children,
});
const page = (catalogue: CatalogueItem[], changes: object = {}): TwinPageContent => ({ ...EMPTY_TWIN_PAGE, catalogue, ...changes });
const withSource = (source: object) => page([entry(1, { source })]);
const start = (entries: string[]) => ({
  renderer: 'maplibre',
  basemap: 'liberty',
  camera: { lng: -79.4, lat: 43.6, height: 5000, heading: 0, pitch: -90, roll: 0 },
  entries,
});

const step = (number: number, entries: string[], changes: object = {}): StoryStep => ({
  id: id(number),
  title: `Step ${number}`,
  text: '**Built** in 1900',
  notes: 'Pause here',
  renderer: 'maplibre',
  camera: start([]).camera,
  entries,
  ...changes,
});
const story = (number: number, steps: StoryStep[]): Story => ({ id: id(number), title: `Story ${number}`, steps });
const withStep = (source: object, changes: object = {}) => ({ ...withSource(source), stories: [story(50, [step(51, [id(1)], changes)])] });

describe('the content of a twin page', () => {
  it('is read back as it was written, with every kind of source', () => {
    const style = {
      color: '#ff0000',
      style: { opacity: 0.4, lineWidth: 1, lineHeights: { from: 'depth', field: 'depth' } },
      symbology: { kind: 'categorized', field: 'zone', categories: [{ value: 'R', color: '#00ff00' }] },
      filter: [{ field: 'zone', op: '==', value: 'R' }],
    };
    const content = page(
      [
        folder(1, [
          entry(2, { source: { kind: 'dataset', dataset_id: id(90) }, style }),
          entry(3, { source: { kind: 'asset', asset_id: id(91), form: 'tiles3d' } }),
        ]),
        entry(4, { source: { kind: 'live_raster', layer: 'hillshade' } }),
        entry(5),
        ...(['ckan', 'socrata', 'csw', 'arcgis', 'map_service'] as const).map((type, index) =>
          entry(6 + index, { source: { kind: 'portal', type, url: 'https://data.example/csw?map=city', query: 'trees' } }),
        ),
        ...(['geojson', 'csv', 'pdf'] as const).map((format, index) => entry(11 + index, { source: { kind: 'file', file_id: id(93), format } })),
      ],
      { start: start([id(2)]), logo: id(92), stories: [story(50, [step(51, [id(2), id(11)]), step(52, [])])] },
    );
    expect(parseTwinPage(JSON.parse(JSON.stringify(content)))).toEqual(content);
  });

  it.each([
    ['an unknown field', page([], { visitors: [] }), 'visitors'],
    ['an unknown field deep in a folder', page([folder(1, [entry(2, { features: [] })])]), 'features'],
    ['an unknown source', withSource({ kind: 'result', file_id: id(9) }), 'source.kind'],
    ['a file of another format', withSource({ kind: 'file', file_id: id(9), format: 'html' }), 'source.format'],
    ['a file that is an address', withSource({ kind: 'file', file_id: 'https://a.example/trees.csv', format: 'csv' }), 'source.file_id'],
    ['an address beside an id', withSource({ kind: 'asset', asset_id: id(9), form: 'tiles3d', url: '/tiles' }), 'url'],
    ['an id that is an address', withSource({ kind: 'dataset', dataset_id: '/api/v1/datasets/1' }), 'dataset_id'],
    ['copied features in a style', page([entry(1, { style: { geojson: {} } })]), 'geojson'],
    ['the address of a result', page([entry(1, { style: { resultUrl: 'https://a.example' } })]), 'resultUrl'],
    ['an http address', withSource({ ...WMS, url: 'http://maps.example/wms' }), 'https'],
    ['a password', withSource({ ...WMS, url: 'https://ada:secret@maps.example/wms' }), 'password'],
    ['a key', withSource({ ...WMS, url: 'https://maps.example/wms?Access_Token=abc' }), 'access key'],
    ['a parameter named key', withSource({ ...WMS, url: 'https://maps.example/wms?key=abc' }), 'access key'],
    ['a parameter named apikey', withSource({ ...WMS, url: 'https://maps.example/wms?map=x;apiKey=abc' }), 'access key'],
    ['a percent-encoded key', withSource({ ...WMS, url: 'https://maps.example/wms?tile%5Fkey=abc' }), 'access key'],
    ['a signed address', withSource({ ...WMS, url: 'https://maps.example/wms?sv=2024&sig=abc' }), 'access key'],
    ['an address signed by amazon', withSource({ ...WMS, url: 'https://maps.example/wms?X-Amz-Signature=abc' }), 'access key'],
    ['a key in a style', page([entry(1, { style: { labelField: '?api_key=abc' } })]), 'access key'],
    ['an address of this server', withSource({ ...WMS, url: `${window.location.origin}/ogc/wms` }), 'address of this server'],
    ['another port of this server', withSource({ ...WMS, url: `https://${window.location.hostname}:8443/wms` }), 'address of this server'],
    ['a portal on http', withSource({ ...CKAN, url: 'http://data.example' }), 'https'],
    ['a portal with a password', withSource({ ...CKAN, url: 'https://ada:secret@data.example' }), 'password'],
    ['a portal with a key', withSource({ ...CKAN, url: 'https://data.example?token=abc' }), 'access key'],
    ['a key in the search words of a portal', withSource({ ...CKAN, query: '?apikey=abc' }), 'access key'],
    ['a portal on this server', withSource({ ...CKAN, url: `https://${window.location.hostname}/open-data/toronto` }), 'address of this server'],
    ['an unknown kind of portal', withSource({ ...CKAN, type: 'opendatasoft' }), 'source.type'],
    ['a logo that is an address', page([], { logo: 'https://a.example/logo.png' }), 'logo'],
    ['a key in a description', page([entry(1, { description: '[x](https://a.example/t?tile_key=abc)' })]), 'access key'],
    ['the same id twice', page([entry(1), folder(2, [entry(1)])]), 'same id'],
    ['an unknown entry in the start view', page([entry(1)], { start: start([id(7)]) }), 'start view'],
    ['an unknown entry in a step', withStep(WMS, { entries: [id(1), id(7)] }), 'Step 51: The step has an entry that is not a layer'],
    ['a portal in a step', withStep(CKAN), 'not a layer'],
    ['a PDF file in a step', withStep({ kind: 'file', file_id: id(9), format: 'pdf' }), 'not a layer'],
    ['a step without a title', withStep(WMS, { title: ' ' }), 'title is missing'],
    ['a key in the speaker notes', withStep(WMS, { notes: 'https://a.example/?token=abc' }), 'access key'],
    ['an unknown field in a step', withStep(WMS, { picture: 'a.png' }), 'picture'],
    ['a story without steps', page([], { stories: [story(50, [])] }), 'no steps'],
    ['two steps with the same id', page([], { stories: [story(50, [step(51, []), step(51, [])])] }), 'same id'],
    ['six levels of folders', page([folder(1, [folder(2, [folder(3, [folder(4, [folder(5, [folder(6, [])])])])])])]), '5 levels'],
    ['501 entries', page(Array.from({ length: 501 }, (_, index) => entry(index))), '500 entries'],
    ['more than a megabyte', page([entry(1, { description: 'é'.repeat(600_000) })]), '1 MB'],
  ])('is refused with %s', (_what, content, reason) => {
    expect(() => parseTwinPage(content)).toThrow(reason);
  });
});

describe('a published page', () => {
  it('has stories without speaker notes, or no stories', () => {
    const { notes: _leftOut, ...published } = step(51, []);
    expect(parseTwinPage(page([], { stories: [{ ...story(50, []), steps: [published] }] })).stories[0].steps[0]).toEqual({ ...published, notes: '' });
    expect(parseTwinPage({ organisation: '', title: '', introduction: '', catalogue: [] }).stories).toEqual([]);
  });
});

describe('the source of a service layer', () => {
  it.each([
    [{ type: 'wms', url: 'https://a.example/wms?map=x&LAYERS=roads&version=1.3.0' }, { layer: 'roads', url: 'https://a.example/wms?map=x&version=1.3.0' }],
    [{ type: 'wfs', url: 'https://a.example/wfs?typenames=ns%3Aroads&bbox=1%2C2%2C3%2C4' }, { layer: 'ns:roads', url: 'https://a.example/wfs' }],
    [{ type: 'xyz', url: 'https://a.example/{z}/{x}/{y}.png', tileZooms: { lowest: 3, highest: 9 } }, { tile_zooms: { lowest: 3, highest: 9 } }],
  ] as const)('of %o draws the same layer again', (layer, expected) => {
    const source = sourceOfService({ name: 'Roads', ...layer });
    expect(source).toMatchObject(expected);
    expect(sourceOfService(serviceOfSource(source, 'Other name'))).toEqual(source);
  });
});

describe('edits of the catalogue', () => {
  const content = page([folder(1, [entry(2), entry(3)]), entry(4)], { start: start([id(2), id(4)]) });
  const shape = (items: CatalogueItem[]): unknown[] =>
    items.map((item) => ('children' in item ? [item.name, shape(item.children)] : item.name));

  it('move an entry in, out of and inside a folder', () => {
    const moved = (number: number, folderId: string | null, beforeId: string | null) =>
      shape(moveItem(content, id(number), { folderId, beforeId }).catalogue);
    expect(moved(4, id(1), id(3))).toEqual([['Folder 1', ['Entry 2', 'Entry 4', 'Entry 3']]]);
    expect(moved(2, null, null)).toEqual([['Folder 1', ['Entry 3']], 'Entry 4', 'Entry 2']);
    expect(moved(3, id(1), id(2))).toEqual([['Folder 1', ['Entry 3', 'Entry 2']], 'Entry 4']);
  });

  it('do not move a folder into itself', () => {
    const nested = page([folder(1, [folder(2, [])])]);
    expect(() => moveItem(nested, id(1), { folderId: id(2), beforeId: null })).toThrow('into itself');
  });

  it('take the entries of a removed folder out of the start view and the stories', () => {
    const { catalogue, start: view, stories } = removeItem({ ...content, stories: [story(50, [step(51, [id(3), id(4)]), step(52, [id(2)])])] }, id(1));
    expect(stories[0].steps.map(({ entries }) => entries)).toEqual([[id(4)], []]);
    expect(shape(catalogue)).toEqual(['Entry 4']);
    expect(view?.entries).toEqual([id(4)]);
  });

  it('refuse to replace a text that somebody else changed', () => {
    const theirs = changeItemTexts(content, id(2), { before: { name: 'Entry 2' }, after: { name: 'Parcels' } });
    const mine = { before: { name: 'Entry 2' }, after: { name: 'Lots' } };
    expect(() => changeItemTexts(theirs, id(2), mine)).toThrow(EditConflict);
    const other = changeItemTexts(theirs, id(2), { before: { credit: '' }, after: { credit: 'City' } });
    expect(other.catalogue[0]).toMatchObject({ children: [{ name: 'Parcels', credit: 'City' }, {}] });
  });
});

describe('edits of a story', () => {
  const content = page([], { stories: [story(50, [step(51, []), step(52, []), step(53, [])]), story(60, [step(61, [])])] });
  const titles = ({ stories }: TwinPageContent) => stories.map(({ steps }) => steps.map(({ title }) => title));

  it('move and remove a step inside its story', () => {
    expect(titles(moveStep(content, id(53), -1))).toEqual([['Step 51', 'Step 53', 'Step 52'], ['Step 61']]);
    expect(titles(moveStep(content, id(51), -1))).toEqual(titles(content));
    expect(titles(removeStep(content, id(51)))).toEqual([['Step 52', 'Step 53'], ['Step 61']]);
    expect(titles(removeStory(content, id(50)))).toEqual([['Step 61']]);
  });

  it('refuse to remove the only step, or to change a removed one', () => {
    expect(() => removeStep(content, id(61))).toThrow(EditConflict);
    expect(() => changeStep(removeStep(content, id(51)), id(51), (changed) => changed)).toThrow(EditConflict);
    expect(() => changeStory(removeStory(content, id(50)), id(50), (changed) => changed)).toThrow(EditConflict);
  });
});
