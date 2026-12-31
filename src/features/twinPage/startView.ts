import { applyCamera, liveCamera } from '../project/projectFile';
import { FRAMED_AT_START_GENERATION, useAgentLayerStore } from '../../store/agentLayers';
import { useAppStore } from '../../store/app';
import { entriesIn, START_BASEMAPS, type StartView, type TwinPageContent } from './content';
import { addEntryToMap } from './addEntry';
import { describedLayers, layerWithSource } from './layerSources';

export function currentStartView({ catalogue }: TwinPageContent): StartView {
  const { renderer, basemap: current } = useAppStore.getState();
  const basemap = START_BASEMAPS.find((builtIn) => builtIn === current);
  if (!basemap) throw new Error('Choose a built-in basemap under Basemap & renderer first. Your own basemap is in this browser only.');
  const layers = describedLayers().filter(({ isVisible }) => isVisible);
  const entries = entriesIn(catalogue).filter(({ source }) => layerWithSource(layers, source));
  return { renderer, basemap, camera: liveCamera(renderer), entries: entries.map(({ id }) => id) };
}

export async function showStartView({ catalogue }: TwinPageContent, start: StartView): Promise<string[]> {
  const problems: string[] = [];
  for (const entry of entriesIn(catalogue).filter(({ id }) => start.entries.includes(id))) {
    try {
      await addEntryToMap(entry);
    } catch (failure) {
      problems.push(`${entry.name}: ${failure instanceof Error ? failure.message : String(failure)}`);
    }
  }
  const { setActiveTab, setRenderer, setBasemap } = useAppStore.getState();
  setActiveTab('globe');
  setRenderer(start.renderer);
  setBasemap(start.basemap);
  // the view goes to the saved camera, and not to the layers
  useAgentLayerStore.setState({ generation: FRAMED_AT_START_GENERATION });
  applyCamera(start.camera);
  return problems;
}
