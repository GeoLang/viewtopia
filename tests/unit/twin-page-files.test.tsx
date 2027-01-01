import { MantineProvider } from '@mantine/core';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/features/auth/store';
import { serializeProject } from '../../src/features/project/projectFile';
import { addEntryToMap } from '../../src/features/twinPage/addEntry';
import { Catalogue } from '../../src/features/twinPage/Catalogue';
import { EMPTY_TWIN_PAGE, entriesIn, type CatalogueEntry, type FileFormat, type TwinPageContent } from '../../src/features/twinPage/content';
import { PublicPagePanel } from '../../src/features/twinPage/PublicPagePanel';
import { checkAsVisitor } from '../../src/features/twinPage/visitorCheck';
import { useProjectsStore } from '../../src/projects/projectsStore';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useDrawStore } from '../../src/store/draw';
import { sessionToken } from './stubs/sessions';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
Element.prototype.scrollIntoView = vi.fn();
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const CSV = 'name,longitude,latitude\noak,-79.4,43.6\nmaple,-79.5,43.7\n';
const PDF = '%PDF-1.7\n';
const ENTRY_ID = '11111111-1111-4111-8111-111111111111';
const fileId = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

const files = new Map<string, { name: string; text: string; metadata?: unknown }>();
const requests: { path: string; isSigned: boolean }[] = [];
let stored: { value: TwinPageContent; updated_at: string } | null = null;

function answer(path: string, init?: RequestInit): Response {
  if (path.startsWith('/api/v1/projects/p-1/state/twin')) {
    if (init?.method !== 'PUT') return stored ? Response.json(stored) : new Response('not set', { status: 404 });
    stored = { value: JSON.parse(String(init.body)), updated_at: new Date().toISOString() };
    return Response.json(stored);
  }
  if (path === '/api/v1/projects/p-1/attachments') {
    const { name, data, metadata } = JSON.parse(String(init?.body)) as { name: string; data: string; metadata: unknown };
    const id = fileId(files.size + 1);
    files.set(id, { name, metadata, text: new TextDecoder().decode(Uint8Array.from(atob(data), (character) => character.charCodeAt(0))) });
    return Response.json({ id });
  }
  const [, id] = /^\/api\/v1\/(?:projects\/p-1\/attachments|twin-pages\/town\/files)\/([^/]+)$/.exec(path) ?? [];
  const file = id && files.get(id);
  return file ? new Response(file.text) : new Response('not found', { status: 404 });
}

const savedEntries = () => entriesIn(stored?.value.catalogue ?? []);
const uploaded = (entry: CatalogueEntry) => {
  if (entry.source.kind !== 'file') throw new Error(`${entry.name} is not a file`);
  return files.get(entry.source.file_id);
};

function fileEntry(name: string, format: FileFormat, text: string, changes: Partial<CatalogueEntry> = {}): CatalogueEntry {
  const id = fileId(files.size + 1);
  files.set(id, { name: `${name}.${format}`, text });
  return { id: ENTRY_ID, name, description: '', credit: '', licence: '', source: { kind: 'file', file_id: id, format }, ...changes };
}

async function openCatalogueTab() {
  const rendered = render(
    <MantineProvider>
      <PublicPagePanel onClose={() => {}} />
    </MantineProvider>,
  );
  fireEvent.click(await screen.findByRole('tab', { name: 'Catalogue' }));
  return rendered;
}
const chooseFile = (container: Element, file: File) => {
  // the logo of the Page tab has an input too
  const input = [...container.querySelectorAll('input[type="file"]')].at(-1);
  if (!input) throw new Error('there is no file input');
  fireEvent.change(input, { target: { files: [file] } });
};

beforeEach(() => {
  files.clear();
  requests.length = 0;
  stored = null;
  useAuthStore.setState({ token: sessionToken('ada') });
  useAgentLayerStore.setState({ layers: [] });
  useDrawStore.setState({ features: [] });
  useProjectsStore.setState({
    items: [{ id: 'p-1', workspaceId: 'w-1', name: 'Town', createdAt: '', updatedAt: '', createdBy: 'ada', role: 'editor' }],
    activeProjectId: 'p-1',
  });
  vi.stubGlobal('fetch', vi.fn(async (address: string, init?: RequestInit) => {
    const { pathname } = new URL(address, window.location.origin);
    requests.push({ path: pathname, isSigned: new Headers(init?.headers).has('Authorization') });
    return answer(pathname, init);
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
  useAuthStore.setState({ token: null });
  useProjectsStore.setState({ items: [], activeProjectId: null });
});

describe('an editor', () => {
  it('adds files of this computer and is told why others are refused', async () => {
    const { container } = await openCatalogueTab();
    fireEvent.click(screen.getByRole('button', { name: 'Add entries' }));
    fireEvent.click(screen.getByRole('combobox', { name: 'Add from' }));
    fireEvent.click(await screen.findByText('File from this computer'));
    expect(screen.getByText('GeoJSON, CSV or PDF, up to 24 MB. A CSV needs a longitude and a latitude column.')).toBeInTheDocument();

    const refused: [File, string][] = [
      [new File(['<svg/>'], 'plan.svg'), 'Choose a GeoJSON, CSV or PDF file.'],
      [new File(['<html></html>'], 'plan.pdf'), 'plan.pdf is not a PDF file.'],
      [new File(['<html></html>'], 'trees.geojson'), 'not valid JSON'],
      [new File(['street,trees\nQueen,4\n'], 'streets.csv'), 'CSV needs a longitude and a latitude column'],
      [new File([new Uint8Array(24 * 1024 * 1024)], 'large.csv'), 'large.csv is too large. Files can have up to 24 MB.'],
    ];
    for (const [file, reason] of refused) {
      chooseFile(container, file);
      expect(await screen.findByText(reason)).toBeInTheDocument();
    }
    expect(files.size).toBe(0);

    for (const [file, name] of [[new File([CSV], 'Town trees.csv'), 'Town trees'], [new File([PDF], 'Plan.PDF'), 'Plan']] as const) {
      chooseFile(container, file);
      expect(await screen.findByText(`${name} is in the catalogue`)).toBeInTheDocument();
    }
    expect(savedEntries()).toMatchObject([
      { name: 'Town trees', source: { kind: 'file', file_id: fileId(1), format: 'csv' } },
      { name: 'Plan', source: { kind: 'file', file_id: fileId(2), format: 'pdf' } },
    ]);
    expect(files.get(fileId(1))).toEqual({ name: 'Town trees.csv', text: CSV, metadata: { twin_page: true } });
  });

  it('adds drawings and results as files with every feature and column, after a warning', async () => {
    const tree = (kind: string): GeoJSON.Feature => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { kind } });
    const result: AgentLayer = {
      id: 'result',
      name: 'Oaks',
      color: '#00ff00',
      attribution: 'Parks office',
      geojson: { type: 'FeatureCollection', features: [tree('oak')] },
      sourceGeojson: { type: 'FeatureCollection', features: [tree('oak'), tree('maple')] },
      filter: [{ field: 'kind', op: '==', value: 'oak' }],
    };
    useAgentLayerStore.setState({ layers: [result] });
    useDrawStore.setState({
      features: [
        { id: 'a', type: 'Polygon', coords: [[1, 1], [2, 1], [2, 2]], color: '#ff0000', lineWidth: 3, properties: { use: 'park' } },
        { id: 'b', type: 'Circle', coords: [[1, 1]], radius: 100, color: '#ff0000', lineWidth: 3 },
      ],
    });
    await openCatalogueTab();
    fireEvent.click(screen.getByRole('button', { name: 'Add entries' }));
    expect(screen.getAllByText('Everyone can download all features and columns of this layer.')).toHaveLength(2);
    for (const name of ['Drawn features', 'Oaks']) {
      fireEvent.click(screen.getByRole('button', { name: `Add ${name}` }));
      expect(await screen.findByRole('button', { name: `Edit ${name}` })).toBeInTheDocument();
    }

    const [drawing, oaks] = savedEntries();
    expect(drawing.style).toEqual({ color: '#ff0000', style: { lineWidth: 3 } });
    expect(uploaded(drawing)?.metadata).toEqual({ twin_page: true });
    const drawn = JSON.parse(uploaded(drawing)?.text ?? '') as GeoJSON.FeatureCollection;
    expect(drawn.features.map(({ geometry, properties }) => [geometry.type, properties?.use])).toEqual([['Polygon', 'park'], ['Polygon', undefined]]);
    expect(oaks).toMatchObject({ credit: 'Parks office', style: { color: '#00ff00', filter: result.filter } });
    expect(JSON.parse(uploaded(oaks)?.text ?? '')).toEqual(result.sourceGeojson);
  });

  it('replaces the file of an entry with one of the same format', async () => {
    const entry = fileEntry('Trees', 'csv', CSV, { description: 'Every tree' });
    stored = { value: { ...EMPTY_TWIN_PAGE, catalogue: [entry] }, updated_at: '2026-12-31T00:00:00Z' };
    await openCatalogueTab();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Trees' }));
    const form = screen.getByTestId('item-form');
    expect(within(form).getByRole('button', { name: 'Replace file' })).toBeInTheDocument();
    chooseFile(form, new File([PDF], 'plan.pdf'));
    expect(await screen.findByText('Choose a CSV file.')).toBeInTheDocument();
    chooseFile(form, new File([CSV], 'trees-2027.csv'));
    expect(await screen.findByText('The file is trees-2027.csv now.')).toBeInTheDocument();
    expect(savedEntries()).toEqual([{ ...entry, source: { ...entry.source, file_id: fileId(2) } }]);
  });
});

describe('a file of the catalogue', () => {
  it('is read as a visitor on the public page and as a member elsewhere', async () => {
    window.history.replaceState(null, '', '/twin/town');
    const trees = fileEntry('Trees', 'csv', CSV, { credit: 'Parks office', style: { color: '#00ff00' } });
    expect(await addEntryToMap(trees)).toContain('2 features');
    expect(requests).toEqual([{ path: `/api/v1/twin-pages/town/files/${fileId(1)}`, isSigned: false }]);
    expect(useAgentLayerStore.getState().layers).toMatchObject([{ name: 'Trees', attribution: 'Parks office', color: '#00ff00' }]);
    expect(await addEntryToMap(trees)).toBe('Trees is on the map already.');

    window.history.replaceState(null, '', '/');
    requests.length = 0;
    const roads = JSON.stringify({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[1, 2], [3, 4]] }, properties: {} });
    await addEntryToMap(fileEntry('Roads', 'geojson', roads));
    expect(requests[0]).toEqual({ path: `/api/v1/projects/p-1/attachments/${fileId(2)}`, isSigned: true });

    const { agentLayers } = JSON.parse(JSON.stringify(serializeProject(''))) as ReturnType<typeof serializeProject>;
    useAgentLayerStore.getState().setLayers(agentLayers);
    expect(await addEntryToMap(trees)).toBe('Trees is on the map already.');
  });

  it('that is a PDF is downloaded, and says when it is gone', async () => {
    window.history.replaceState(null, '', '/twin/town');
    const plan = fileEntry('Harbour/plan', 'pdf', PDF);
    const saved: string[] = [];
    URL.createObjectURL = vi.fn(() => 'blob:plan');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    render(
      <MantineProvider>
        <Catalogue content={{ ...EMPTY_TWIN_PAGE, catalogue: [plan] }} emptyText="" />
      </MantineProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Harbour/plan' }));
    expect(screen.queryByRole('button', { name: 'Add to map' })).toBeNull();
    expect(requests).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(saved).toEqual(['Harbour_plan.pdf']));

    files.clear();
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(await screen.findByText('This file is not available at the moment. The file could not be read (HTTP 404).')).toBeInTheDocument();
    expect(saved).toHaveLength(1);
    click.mockRestore();
  });

  it('is not requested as a visitor before it is published', async () => {
    const [{ problem }] = await checkAsVisitor([fileEntry('Trees', 'csv', CSV)]);
    expect(problem).toBeNull();
    expect(requests).toEqual([]);
  });
});
