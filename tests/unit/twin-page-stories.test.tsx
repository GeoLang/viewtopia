import { MantineProvider } from '@mantine/core';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/features/auth/store';
import { addEntryToMap } from '../../src/features/twinPage/addEntry';
import { EMPTY_TWIN_PAGE, type CatalogueEntry, type StoryStep, type TwinPageContent } from '../../src/features/twinPage/content';
import { describedLayers } from '../../src/features/twinPage/layerSources';
import { PublicPagePanel } from '../../src/features/twinPage/PublicPagePanel';
import { showStartView, showStep } from '../../src/features/twinPage/savedViews';
import { getSharedCamera } from '../../src/hooks/sharedCamera';
import { STORY_STEPS_STORAGE_KEY } from '../../src/lib/storyPresenter';
import { useProjectsStore } from '../../src/projects/projectsStore';
import { useAccessibilityStore } from '../../src/store/accessibility';
import { FRAMED_AT_START_GENERATION, useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { setActiveMapLibre } from '../../src/viewer/registry';
import { sessionToken } from './stubs/sessions';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
Element.prototype.scrollIntoView = vi.fn();
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const file = (number: number, name: string): CatalogueEntry => ({
  id: id(number),
  name,
  description: '',
  credit: '',
  licence: '',
  source: { kind: 'file', file_id: id(number + 100), format: 'csv' },
});
const [trees, roads, removed] = [file(1, 'Trees'), file(2, 'Roads'), file(3, 'Removed file')];
const camera = (lng: number) => ({ lng, lat: 50, height: 10000, heading: 0, pitch: -90, roll: 0 });
const step = (number: number, entries: CatalogueEntry[]): StoryStep => ({
  id: id(number),
  title: `Step ${number}`,
  text: '',
  notes: '',
  renderer: 'maplibre',
  camera: camera(number),
  entries: entries.map((entry) => entry.id),
});
const page: TwinPageContent = { ...EMPTY_TWIN_PAGE, catalogue: [trees, roads, removed] };

let stored: { value: TwinPageContent; updated_at: string } | null = null;
let release: Record<string, () => void> = {};
let heldFiles: string[] = [];
const flyTo = vi.fn();

async function answer(address: string, init?: RequestInit): Promise<Response> {
  const { pathname } = new URL(address, window.location.origin);
  if (pathname.endsWith('/state/twin')) {
    if (init?.method !== 'PUT') return stored ? Response.json(stored) : new Response('not set', { status: 404 });
    stored = { value: JSON.parse(String(init.body)), updated_at: new Date().toISOString() };
    return Response.json(stored);
  }
  const fileId = /\/(?:files|attachments)\/([^/]+)$/.exec(pathname)?.[1];
  if (!fileId) return new Response('', { status: 404 });
  if (heldFiles.includes(fileId)) await new Promise<void>((resolve) => Object.assign(release, { [fileId]: resolve }));
  return fileId === id(103) ? new Response('', { status: 404 }) : new Response('name,longitude,latitude\na,10,50\n');
}

const visibility = () => Object.fromEntries(describedLayers().map(({ name, isVisible }) => [name, isVisible]));
const visitorLayer = (name: string) => ({
  id: name,
  name,
  color: '#000000',
  geojson: { type: 'FeatureCollection' as const, features: [] },
});

beforeEach(() => {
  stored = null;
  release = {};
  heldFiles = [];
  flyTo.mockClear();
  localStorage.clear();
  window.history.pushState(null, '', '/twin/town');
  vi.stubGlobal('fetch', vi.fn(answer));
  useAccessibilityStore.setState({ reduceMotion: true });
  useAppStore.setState({ layers: [], renderer: 'maplibre', basemap: 'liberty' });
  useAgentLayerStore.setState({ layers: [], rasterLayers: [], generation: 3 });
  useOgcLayerStore.setState({ layers: [] });
  useTiles3dLayerStore.setState({ layers: [] });
  setActiveMapLibre({
    flyTo,
    jumpTo: vi.fn(),
    getCenter: () => ({ lng: 7, lat: 51 }),
    getZoom: () => 12,
    getBearing: () => 20,
    getPitch: () => 30,
    getBounds: () => ({ getWest: () => 6, getEast: () => 8, getSouth: () => 50.5, getNorth: () => 51.5 }),
  } as unknown as Parameters<typeof setActiveMapLibre>[0]);
});

afterEach(() => {
  cleanup();
  setActiveMapLibre(null);
  vi.unstubAllGlobals();
  window.history.pushState(null, '', '/');
  useAccessibilityStore.setState({ reduceMotion: false });
});

describe('a step on the map', () => {
  it('has its entries on and the others off, and leaves the layers of the visitor', async () => {
    useAgentLayerStore.setState({ layers: [visitorLayer('Mine'), { ...visitorLayer('Mine, hidden'), visible: false }] });
    expect(await showStep(page, step(10, [trees]))).toEqual([]);
    expect(await showStep(page, step(11, [roads]))).toEqual([]);
    expect(visibility()).toEqual({ Mine: true, 'Mine, hidden': false, Trees: false, Roads: true });
    await showStep(page, step(10, [trees]));
    expect(visibility()).toMatchObject({ Mine: true, Trees: true, Roads: false });
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
    expect(flyTo.mock.calls.map(([{ center }]) => center)).toEqual([[10, 50], [11, 50], [10, 50]]);
  });

  it('keeps its camera when a layer is added', async () => {
    await showStep(page, step(10, [trees]));
    expect(useAgentLayerStore.getState().generation).toBe(FRAMED_AT_START_GENERATION);
    await addEntryToMap(roads);
    expect(useAgentLayerStore.getState().generation).not.toBe(FRAMED_AT_START_GENERATION);
  });

  it('is drawn by the renderer it was made with, and a model on the globe', async () => {
    const model: CatalogueEntry = { ...file(4, 'Office'), source: { kind: 'asset', asset_id: id(104), form: 'tiles3d' } };
    useTiles3dLayerStore.setState({ layers: [{ id: id(104), name: 'Office', url: `/tiles/v1/assets/${id(104)}/tileset.json`, visible: true }] });
    const withModel = { ...page, catalogue: [trees, model] };
    const renderers: string[] = [];
    for (const next of [step(10, []), step(11, [model]), step(12, []), { ...step(13, []), renderer: 'cesium' as const }]) {
      await showStep(withModel, next);
      renderers.push(useAppStore.getState().renderer);
    }
    expect(renderers).toEqual(['maplibre', 'cesium', 'maplibre', 'cesium']);
    expect(visibility()).toEqual({ Office: false });
    expect(getSharedCamera()).toMatchObject({ longitude: 13, latitude: 50 });
  });

  it('names an entry that is not available and shows the others', async () => {
    const problems = await showStep(page, step(10, [removed, trees]));
    expect(problems).toEqual(['Removed file: The file could not be read (HTTP 404).']);
    expect(visibility()).toEqual({ Trees: true });
  });

  it('turns off a layer that arrives after the visitor went on, and adds it once', async () => {
    heldFiles = [id(101)];
    const first = showStep(page, step(10, [trees, roads]));
    await waitFor(() => expect(release).toHaveProperty(id(101)));
    await showStep(page, step(11, []));
    const again = addEntryToMap(trees);
    release[id(101)]();
    await Promise.all([first, again]);
    expect(visibility()).toEqual({ Trees: false });
  });

  it('is not replaced by a start view that is still loading, and can be left for it', async () => {
    heldFiles = [id(101)];
    const start = { renderer: 'maplibre' as const, basemap: 'dark' as const, camera: camera(1), entries: [trees.id, roads.id] };
    const starting = showStartView(page, start);
    await waitFor(() => expect(release).toHaveProperty(id(101)));
    await showStep(page, step(10, [roads]));
    release[id(101)]();
    await starting;
    expect(visibility()).toEqual({ Trees: false, Roads: true });
    expect(useAppStore.getState().basemap).toBe('liberty');

    await showStartView(page, start);
    expect(visibility()).toEqual({ Trees: true, Roads: true });
    expect(useAppStore.getState().basemap).toBe('dark');
  });
});

describe('the Stories tab', () => {
  async function openTab() {
    window.history.pushState(null, '', '/');
    useAuthStore.setState({ token: sessionToken('ada') });
    useProjectsStore.setState({
      items: [{ id: 'p-1', workspaceId: 'w-1', name: 'Town', createdAt: '', updatedAt: '', createdBy: 'ada', role: 'editor' }],
      activeProjectId: 'p-1',
    });
    stored = { value: page, updated_at: '2026-12-31T00:00:00Z' };
    await addEntryToMap(trees);
    render(
      <MantineProvider env="test">
        <PublicPagePanel onClose={() => {}} />
      </MantineProvider>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'Stories' }));
  }
  const savedSteps = () => stored?.value.stories[0]?.steps;
  const click = (name: string) => act(async () => fireEvent.click(screen.getByRole('button', { name })));

  it('makes a story from the views of the map', async () => {
    await openTab();
    await click('New story');
    await waitFor(() => expect(savedSteps()).toMatchObject([{ title: 'Step 1', entries: [trees.id], renderer: 'maplibre', camera: { lng: 7, lat: 51, heading: 20, pitch: -60 } }]));
    act(() => useAgentLayerStore.getState().setLayerVisible(describedLayers()[0].id, false));
    await click('Add a step with the current view');
    await waitFor(() => expect(savedSteps()).toMatchObject([{ entries: [trees.id] }, { title: 'Step 2', entries: [] }]));

    const form = within(await screen.findByTestId('step-form'));
    fireEvent.change(form.getByLabelText('Title'), { target: { value: 'The quay' } });
    fireEvent.change(form.getByLabelText('Speaker notes'), { target: { value: 'Greet the mayor' } });
    await act(async () => fireEvent.click(form.getByRole('button', { name: 'Save' })));
    await waitFor(() => expect(savedSteps()?.[1]).toMatchObject({ title: 'The quay', notes: 'Greet the mayor' }));
    fireEvent.click(form.getByRole('combobox', { name: 'Layers of the catalogue that are on' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Roads' }));
    await waitFor(() => expect(savedSteps()?.[1].entries).toEqual([roads.id]));

    await click('Move The quay up');
    await waitFor(() => expect(savedSteps()?.map(({ title }) => title)).toEqual(['The quay', 'Step 1']));
    await act(async () => fireEvent.click(form.getByRole('button', { name: 'Remove step' })));
    await waitFor(() => expect(savedSteps()?.map(({ title }) => title)).toEqual(['Step 1']));
    await click('1. Step 1');
    expect(screen.getByRole('button', { name: 'Remove step' })).toBeDisabled();
  });

  it('copies the steps of the Stories panel', async () => {
    localStorage.setItem(
      STORY_STEPS_STORAGE_KEY,
      JSON.stringify([{ id: 'a', title: 'Harbour', description: 'Ferries', notes: 'Wave', camera: camera(5) }, { id: 'b', title: 'Hill', description: '', camera: camera(6) }]),
    );
    await openTab();
    await click('Copy from the Stories panel');
    await waitFor(() =>
      expect(savedSteps()).toMatchObject([
        { title: 'Harbour', text: 'Ferries', notes: 'Wave', renderer: 'cesium', camera: camera(5), entries: [trees.id] },
        { title: 'Hill', text: '', notes: '', camera: camera(6), entries: [trees.id] },
      ]),
    );
  });
});
