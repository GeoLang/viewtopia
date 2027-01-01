import { withHeldView } from '../../lib/heldView';
import { reduceMotionEnabled } from '../../store/accessibility';
import { FRAMED_AT_START_GENERATION, useAgentLayerStore } from '../../store/agentLayers';
import { useAppStore } from '../../store/app';
import { CAMERA_FLIGHT_SECONDS } from '../../store/cameraViews';
import { setLayerVisible } from '../../store/layerControls';
import { applyCamera, flyToCamera, liveCamera } from '../project/projectFile';
import { addEntryToMap } from './addEntry';
import { entriesIn, START_BASEMAPS, type CatalogueEntry, type CatalogueView, type StartView, type StoryStep, type TwinPageContent } from './content';
import { describedLayers, layerWithSource } from './layerSources';
import { NO_ANSWER } from './notAvailableText';

export function currentView({ catalogue }: TwinPageContent): CatalogueView {
  const { renderer } = useAppStore.getState();
  const layers = describedLayers().filter(({ isVisible }) => isVisible);
  const entries = entriesIn(catalogue).filter(({ source }) => layerWithSource(layers, source));
  return { renderer, camera: liveCamera(renderer), entries: entries.map(({ id }) => id) };
}

export function currentStartView(content: TwinPageContent): StartView {
  const { basemap: current } = useAppStore.getState();
  const basemap = START_BASEMAPS.find((builtIn) => builtIn === current);
  if (!basemap) throw new Error('Choose a built-in basemap under Basemap & renderer first. Your own basemap is in this browser only.');
  return { basemap, ...currentView(content) };
}

function layerIdsOf(entries: CatalogueEntry[]): string[] {
  const layers = describedLayers();
  return entries.flatMap(({ source }) => layerWithSource(layers, source)?.id ?? []);
}

const isOnMap = (entry: CatalogueEntry) => layerIdsOf([entry]).length > 0;

function showOnly(catalogueEntries: CatalogueEntry[], { entries }: StoryStep): void {
  const shownIds = layerIdsOf(catalogueEntries.filter(({ id }) => entries.includes(id)));
  for (const id of layerIdsOf(catalogueEntries)) setLayerVisible(id, shownIds.includes(id));
}

async function addEntries(entries: CatalogueEntry[], isWanted: () => boolean): Promise<string[]> {
  const problems: string[] = [];
  for (const entry of entries) {
    if (!isWanted()) break;
    try {
      await addEntryToMap(entry);
    } catch (failure) {
      // fetch throws a TypeError when a server does not answer
      if (failure instanceof TypeError) problems.push(`${entry.name}: ${NO_ANSWER}`);
      else problems.push(`${entry.name}: ${failure instanceof Error ? failure.message : String(failure)}`);
    }
  }
  return problems;
}

let newestStep: StoryStep | null = null;

export async function showStartView({ catalogue }: TwinPageContent, start: StartView): Promise<string[]> {
  newestStep = null;
  const isWanted = () => newestStep === null;
  const catalogueEntries = entriesIn(catalogue);
  const entries = catalogueEntries.filter(({ id }) => start.entries.includes(id));
  const problems = await addEntries(entries, isWanted);
  if (newestStep) {
    showOnly(catalogueEntries, newestStep);
    return problems;
  }
  for (const id of layerIdsOf(entries)) setLayerVisible(id, true);
  const { setActiveTab, setRenderer, setBasemap } = useAppStore.getState();
  setActiveTab('globe');
  setRenderer(start.renderer);
  setBasemap(start.basemap);
  // the view goes to the saved camera, and not to the layers
  useAgentLayerStore.setState({ generation: FRAMED_AT_START_GENERATION });
  applyCamera(start.camera);
  return problems;
}

const endOfFlight = () => new Promise((resolve) => setTimeout(resolve, reduceMotionEnabled() ? 0 : CAMERA_FLIGHT_SECONDS * 1000));

export async function showStep({ catalogue }: TwinPageContent, step: StoryStep): Promise<string[]> {
  newestStep = step;
  const isWanted = () => newestStep === step;
  const catalogueEntries = entriesIn(catalogue);
  const stepEntries = catalogueEntries.filter(({ id }) => step.entries.includes(id));
  const hasModel = stepEntries.some(({ source }) => source.kind === 'asset' && source.form === 'tiles3d');
  const renderer = hasModel ? 'cesium' : step.renderer;
  const { renderer: drawnRenderer, activeTab, setActiveTab, setRenderer } = useAppStore.getState();
  useAgentLayerStore.setState({ generation: FRAMED_AT_START_GENERATION });
  showOnly(catalogueEntries, step);
  setActiveTab('globe');
  setRenderer(renderer);
  if (activeTab === 'globe' && renderer === drawnRenderer) flyToCamera(step.camera);
  else applyCamera(step.camera);
  const missing = stepEntries.filter((entry) => !isOnMap(entry));
  if (missing.length === 0) return [];
  // WFS and ArcGIS layers with many features are read for the part of the map on screen
  await endOfFlight();
  const problems = await withHeldView(() => addEntries(missing, isWanted));
  if (newestStep && newestStep !== step) showOnly(catalogueEntries, newestStep);
  return problems;
}
