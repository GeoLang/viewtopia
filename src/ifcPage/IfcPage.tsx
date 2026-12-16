import { useRef, useState } from 'react';
import { Anchor, Box, Button, Center, FileButton, Group, Paper, Progress, Stack, Text, Title } from '@mantine/core';
import { IconFolderOpen, IconSlice, IconUpload } from '@tabler/icons-react';
import { useElementStore } from '../features/elements/store';
import { TilesetSectionPanel } from '../features/scene/TilesetSectionPanel';
import { useWindowFileDrop } from '../hooks/useWindowFileDrop';
import { randomUuid } from '../lib/randomUuid';
import { useLayerLoadErrorStore } from '../store/layerLoadErrors';
import { useTiles3dLayerStore } from '../store/tiles3dLayers';
import { ElementDetails } from './ElementDetails';
import { readIfc, type ReadIfc, type ReadingProgress } from './readIfc';
import { useModelViewer } from './useModelViewer';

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
  | { kind: 'open'; name: string; layerId: string; model: ReadIfc }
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
      const model = await readIfc(await fileOf(reading.signal), {
        signal: reading.signal,
        onProgress: (progress) => setState({ kind: 'reading', name, progress }),
      });
      const layer = { id: randomUuid(), name, url: model.tilesetUrl, visible: true };
      useTiles3dLayerStore.getState().putLayer(layer);
      useElementStore.getState().openModel(layer);
      setState({ kind: 'open', name, layerId: layer.id, model });
    } catch (failure) {
      if (reading.signal.aborted) return;
      setState({ kind: 'failed', name, reason: failure instanceof Error ? failure.message : String(failure) });
    }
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

      <Group pos="absolute" top={0} left={0} right={0} p="xs" gap="sm" style={{ zIndex: 400 }}>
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
            <Text size="sm" c="dimmed" data-testid="ifc-open-name">
              {state.name}, {state.model.elements.size} elements
            </Text>
          </>
        )}
        <Anchor href={SOURCE_URL} size="xs" ml="auto">
          Source code
        </Anchor>
      </Group>

      {state.kind === 'open' && <ElementDetails elements={state.model.elements} />}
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
