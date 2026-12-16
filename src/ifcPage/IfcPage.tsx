import { useRef, useState } from 'react';
import { Anchor, Box, Button, Center, FileButton, Group, Paper, Progress, Stack, Text, Title } from '@mantine/core';
import { IconDownload, IconFolderOpen, IconHierarchy2, IconSlice, IconUpload } from '@tabler/icons-react';
import { setPanelDockElement } from '../components/PanelCard';
import { saveDownloadedFile } from '../features/coordination/api';
import { useElementStore } from '../features/elements/store';
import { TilesetSectionPanel } from '../features/scene/TilesetSectionPanel';
import { useWindowFileDrop } from '../hooks/useWindowFileDrop';
import { randomUuid } from '../lib/randomUuid';
import { useLayerLoadErrorStore } from '../store/layerLoadErrors';
import { useTiles3dLayerStore } from '../store/tiles3dLayers';
import { ElementDetails } from './ElementDetails';
import { modelElements } from './elementGroups';
import type { IfcElement, IfcElements } from './ifcElements';
import { ModelPanel } from './ModelPanel';
import { splitPropertyKey } from './propertySets';
import { editIfc, readIfc, type ReadIfc, type ReadingProgress } from './readIfc';
import { useModelViewer } from './useModelViewer';
import type { PropertyEdit } from './worker';

const SAMPLE_URL = 'samples/duplex.ifc';
const SOURCE_URL = 'https://github.com/GeoLang/viewtopia';

const STEP_LABELS: Record<ReadingProgress['step'], string> = {
  shapes: 'Step 1 of 3: reading shapes',
  properties: 'Step 2 of 3: reading properties',
  tiles: 'Step 3 of 3: preparing the model',
};

type PageState =
  | { kind: 'empty' }
  | { kind: 'reading'; name: string; progress: ReadingProgress | null }
  | {
      kind: 'open';
      name: string;
      layerId: string;
      model: ReadIfc;
      listed: IfcElement[];
      changedFile: File | null;
    }
  | { kind: 'failed'; name: string; reason: string };

function ReadingBar({ name, progress }: { name: string; progress: ReadingProgress | null }) {
  const fractionDone = progress?.fractionDone ?? null;
  const percent = fractionDone === null ? 100 : Math.round(fractionDone * 100);
  return (
    <Stack gap="xs" data-testid="ifc-reading">
      <Text fw={600} truncate="end">
        {name}
      </Text>
      <Progress
        value={percent}
        animated={fractionDone === null}
        size="lg"
        aria-label={progress ? STEP_LABELS[progress.step] : 'Starting the reader'}
      />
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {progress ? STEP_LABELS[progress.step] : 'Starting the reader'}
        </Text>
        {fractionDone !== null && <Text size="sm">{percent}%</Text>}
      </Group>
    </Stack>
  );
}

export function IfcPage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const readingRef = useRef<AbortController | null>(null);
  const [state, setState] = useState<PageState>({ kind: 'empty' });
  const latestFileRef = useRef<Promise<File> | null>(null);
  const [modelPanelOpen, setModelPanelOpen] = useState(true);
  const [sectionOpen, setSectionOpen] = useState(false);
  const hiddenCount = useElementStore((store) => store.hidden.size);
  const isolated = useElementStore((store) => store.isolated !== null);
  const drawFailure = useLayerLoadErrorStore((store) =>
    state.kind === 'open' ? store.errors[state.layerId] : undefined,
  );
  useModelViewer(containerRef);

  const open = async (name: string, fileOf: (signal: AbortSignal) => Promise<File>) => {
    readingRef.current?.abort();
    const reading = new AbortController();
    readingRef.current = reading;
    if (state.kind === 'open') {
      useTiles3dLayerStore.getState().removeLayer(state.layerId);
      state.model.release();
    }
    setState({ kind: 'reading', name, progress: null });
    try {
      const file = await fileOf(reading.signal);
      const model = await readIfc(file, {
        signal: reading.signal,
        onProgress: (progress) => setState({ kind: 'reading', name, progress }),
      });
      const layer = { id: randomUuid(), name, url: model.tilesetUrl, visible: true };
      useTiles3dLayerStore.getState().putLayer(layer);
      useElementStore.getState().openModel(layer, model.elements);
      latestFileRef.current = Promise.resolve(file);
      setState({
        kind: 'open',
        name,
        layerId: layer.id,
        model,
        listed: modelElements(model.elements.byId.values()),
        changedFile: null,
      });
    } catch (failure) {
      if (reading.signal.aborted) return;
      setState({ kind: 'failed', name, reason: failure instanceof Error ? failure.message : String(failure) });
    }
  };

  const editFile = async (edit: PropertyEdit, changeElements: (elements: IfcElements) => void) => {
    const previous = latestFileRef.current;
    if (!previous || state.kind !== 'open') throw new Error('No IFC is open.');
    const { layerId, model } = state;
    const edited = previous.then((file) => editIfc(file, edit));
    latestFileRef.current = edited.catch(() => previous);
    const changedFile = await edited;
    changeElements(model.elements);
    const listed = modelElements(model.elements.byId.values());
    setState((current) =>
      current.kind === 'open' && current.layerId === layerId ? { ...current, changedFile, listed } : current,
    );
  };
  const changeProperty = (element: IfcElement, key: string, value: string | number | boolean) =>
    editFile({ kind: 'change', expressId: element.expressId, key, value }, (elements) => {
      elements.setProperty([element.id], key, value);
    });
  const addProperty = (chosen: IfcElement[], key: string, value: string | number | boolean) => {
    const property = splitPropertyKey(key);
    if (!property) throw new Error(`${key} is not a set name, a dot and a property name.`);
    const expressIds = chosen.map((element) => element.expressId);
    return editFile({ kind: 'add', expressIds, ...property, value }, (elements) => {
      elements.setProperty(
        chosen.map((element) => element.id),
        key,
        value,
      );
    });
  };

  const openFile = (file: File | null | undefined) => {
    if (file) void open(file.name, async () => file);
  };
  const openSample = () =>
    open('duplex.ifc', async (signal) => {
      const response = await fetch(SAMPLE_URL, { signal });
      if (!response.ok) throw new Error(`The sample answered HTTP ${response.status}.`);
      return new File([await response.blob()], 'duplex.ifc');
    });
  const { dragging } = useWindowFileDrop(([file]) => openFile(file));

  return (
    <Box pos="relative" h="100vh" bg="dark.7" style={{ overflow: 'hidden' }}>
      <Box ref={containerRef} pos="absolute" inset={0} data-testid="ifc-scene" />

      <Group pos="absolute" top={0} left={0} right={0} p="xs" gap="sm" bg="dark.8" style={{ zIndex: 400 }}>
        <Title order={1} size="h5">
          IFC viewer
        </Title>
        <FileButton accept=".ifc" onChange={openFile}>
          {(props) => (
            <Button {...props} size="xs" leftSection={<IconFolderOpen size={14} />}>
              Open an IFC
            </Button>
          )}
        </FileButton>
        {state.kind === 'open' && (
          <>
            <Button
              size="xs"
              variant={modelPanelOpen ? 'filled' : 'light'}
              leftSection={<IconHierarchy2 size={14} />}
              onClick={() => setModelPanelOpen(!modelPanelOpen)}
            >
              Model
            </Button>
            <Button
              size="xs"
              variant={sectionOpen ? 'filled' : 'light'}
              leftSection={<IconSlice size={14} />}
              onClick={() => setSectionOpen(!sectionOpen)}
            >
              Cut
            </Button>
            {(hiddenCount > 0 || isolated) && (
              <Button
                size="xs"
                variant="light"
                onClick={() => {
                  useElementStore.getState().showHidden();
                  useElementStore.getState().endIsolation();
                }}
              >
                Show everything
              </Button>
            )}
            {state.changedFile && (
              <Button
                size="xs"
                color="green"
                leftSection={<IconDownload size={14} />}
                onClick={() => saveDownloadedFile({ name: state.name, blob: state.changedFile as File })}
              >
                Download the changed IFC
              </Button>
            )}
            <Text size="sm" c="dimmed" data-testid="ifc-open-name">
              {state.name}, {state.model.elements.byId.size} elements
            </Text>
          </>
        )}
        <Anchor href={SOURCE_URL} size="xs" ml="auto">
          Source code
        </Anchor>
      </Group>

      <div className="panel-dock" style={{ top: 60, right: 16 }} ref={setPanelDockElement} />
      {state.kind === 'open' && modelPanelOpen && (
        <ModelPanel
          key={state.layerId}
          elements={state.model.elements}
          listed={state.listed}
          onAddProperty={addProperty}
          onClose={() => setModelPanelOpen(false)}
        />
      )}
      {state.kind === 'open' && (
        <ElementDetails elements={state.model.elements} onChangeProperty={changeProperty} />
      )}
      {state.kind === 'open' && sectionOpen && <TilesetSectionPanel onClose={() => setSectionOpen(false)} />}
      {state.kind === 'open' && (drawFailure || state.model.missingGeometry) && (
        <Text
          pos="absolute"
          bottom={32}
          left={16}
          right={16}
          size="xs"
          c={drawFailure ? 'red' : 'dimmed'}
          lineClamp={2}
          data-testid="ifc-note"
        >
          {drawFailure ?? state.model.missingGeometry}
        </Text>
      )}

      {state.kind !== 'open' && (
        <Center pos="absolute" inset={0} style={{ zIndex: 300, pointerEvents: 'none' }}>
          <Paper withBorder p="xl" w={440} maw="90vw" style={{ pointerEvents: 'auto' }}>
            {state.kind === 'reading' ? (
              <ReadingBar name={state.name} progress={state.progress} />
            ) : (
              <Stack align="center" gap="sm" ta="center">
                <IconUpload size={40} color="var(--mantine-color-violet-4)" />
                <Text fw={600}>Drop an IFC file here</Text>
                <Text size="sm" c="dimmed">
                  The file is read in this browser tab and is not uploaded.
                </Text>
                {state.kind === 'failed' && (
                  <Text size="sm" c="red" data-testid="ifc-failure">
                    {state.name}: {state.reason}
                  </Text>
                )}
                <Button variant="light" onClick={() => void openSample()}>
                  Open a sample house
                </Button>
                <Text size="xs" c="dimmed">
                  Duplex Apartment,{' '}
                  <Anchor href="https://github.com/buildingsmart-community/Community-Sample-Test-Files" size="xs">
                    buildingSMART community samples
                  </Anchor>
                  , CC BY 4.0
                </Text>
              </Stack>
            )}
          </Paper>
        </Center>
      )}

      {dragging && (
        <Box
          pos="absolute"
          inset={0}
          data-testid="ifc-drop-overlay"
          style={{
            zIndex: 600,
            pointerEvents: 'none',
            background: 'rgba(13, 17, 23, 0.6)',
            border: '2px dashed var(--mantine-color-violet-4)',
          }}
        />
      )}
    </Box>
  );
}
