import { useEffect, useRef, useState } from 'react';
import { Anchor, Box, Button, Center, FileButton, Group, Paper, Text, Title } from '@mantine/core';
import {
  IconArrowBackUp,
  IconDownload,
  IconFolderOpen,
  IconHierarchy2,
  IconHome,
  IconRuler,
  IconSlice,
  IconX,
} from '@tabler/icons-react';
import { setPanelDockElement } from '../components/PanelCard';
import { MeasurementPanel } from '../components/tools/MeasurementPanel';
import { useBimModeStore } from '../features/bim/store';
import { bimStoreys, findStorey, showFloorPlanOf, showStorey } from '../features/bim/storeys';
import { useElementStore } from '../features/elements/store';
import { ClippingBoxesOnGlobe } from '../features/scene/ClippingBoxes';
import { SectionCapsOnGlobe } from '../features/scene/SectionCaps';
import { TilesetSectionPanel } from '../features/scene/TilesetSectionPanel';
import { useWindowFileDrop } from '../hooks/useWindowFileDrop';
import { useLayerLoadErrorStore } from '../store/layerLoadErrors';
import { useMeasureStore } from '../store/measure';
import { useTiles3dLayerStore } from '../store/tiles3dLayers';
import { ElementDetails } from './ElementDetails';
import { ModelPanel } from './ModelPanel';
import {
  addPropertyTo,
  changeIssues,
  changeOpenIfc,
  changePropertyOf,
  closeOlderIfc,
  downloadChangedIfc,
  failureText,
  ifcLayerOf,
  openElementsOf,
  openIfcFile,
  openOlderIfc,
  undoEdit,
  useOpenIfcStore,
} from './openIfcModels';
import { ReadingBar } from './ReadingBar';
import { keepRoomsHidden } from './rooms';
import type { ReadingProgress } from './readIfc';
import {
  OLDER_SAMPLE_NAME,
  SAMPLE_GROUND_FLOOR,
  SAMPLE_IDS_NAME,
  SAMPLE_NAME,
  fetchSample,
  type GuidedStart,
} from './sampleModels';
import { loadSavedFile, type SavedModel } from './savedModels';
import { StartCard } from './StartCard';
import { useIdsCheck } from './useIdsCheck';
import { resetModelView, useModelViewer } from './useModelViewer';

const SOURCE_URL = 'https://github.com/GeoLang/viewtopia';

type PageState =
  | { kind: 'start'; failure: string | null }
  | { kind: 'reading'; name: string; progress: ReadingProgress | null }
  | { kind: 'open'; layerId: string; guidedStart: GuidedStart | null };

type Panel = 'cut' | 'measure';

export function IfcPage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const readingRef = useRef<AbortController | null>(null);
  const [state, setState] = useState<PageState>({ kind: 'start', failure: null });
  const [modelPanelOpen, setModelPanelOpen] = useState(true);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [resetCount, setResetCount] = useState(0);
  const hiddenCount = useElementStore((store) => store.hidden.size);
  const isolated = useElementStore((store) => store.isolated !== null);
  const openLayerId = state.kind === 'open' ? state.layerId : null;
  const guidedStart = state.kind === 'open' ? state.guidedStart : null;
  const openModel = useOpenIfcStore((store) => store.models.find(({ layerId }) => layerId === openLayerId) ?? null);
  const drawFailure = useLayerLoadErrorStore((store) => (openModel ? store.errors[openModel.layerId] : undefined));
  useModelViewer(containerRef);
  const openElements = openModel?.model.elements;
  useEffect(() => (openElements ? keepRoomsHidden(openElements) : undefined), [openElements]);
  const idsCheck = useIdsCheck(openModel?.idsFile ?? null, openModel?.latestIfc ?? null);

  const close = () => {
    readingRef.current?.abort();
    setPanel(null);
    useMeasureStore.getState().clearAll();
    if (openModel) useTiles3dLayerStore.getState().removeLayer(openModel.layerId);
    setState({ kind: 'start', failure: null });
  };

  const startReading = (): AbortController => {
    readingRef.current?.abort();
    const reading = new AbortController();
    readingRef.current = reading;
    return reading;
  };

  const openOlderSample = (layerId: string) =>
    openOlderIfc(layerId, OLDER_SAMPLE_NAME, (signal) => fetchSample(OLDER_SAMPLE_NAME, signal));

  const openSampleIds = (layerId: string) => {
    fetchSample(SAMPLE_IDS_NAME)
      .then((idsFile) => changeOpenIfc(layerId, { idsFile }))
      .catch((failure: unknown) => changeOpenIfc(layerId, { notice: `${SAMPLE_IDS_NAME}: ${failureText(failure)}` }));
  };

  const groundFloorLayerId = guidedStart === 'floor_plan' ? openLayerId : null;
  const session = useBimModeStore((store) => store.session);
  useEffect(() => {
    if (groundFloorLayerId === null || session?.model.layerId !== groundFloorLayerId) return;
    const showGroundFloor = async () => {
      const groundFloor = findStorey(await bimStoreys(), SAMPLE_GROUND_FLOOR);
      if (await showStorey(groundFloor, 'only')) showFloorPlanOf(groundFloor);
    };
    showGroundFloor().catch((failure: unknown) =>
      changeOpenIfc(groundFloorLayerId, { notice: failureText(failure) }),
    );
  }, [groundFloorLayerId, session]);

  const open = async (
    name: string,
    fileOf: (signal: AbortSignal) => Promise<File>,
    guidedStart: GuidedStart | null = null,
  ) => {
    close();
    const reading = startReading();
    setState({ kind: 'reading', name, progress: null });
    try {
      const opened = await openIfcFile(await fileOf(reading.signal), {
        signal: reading.signal,
        onProgress: (progress) => setState({ kind: 'reading', name, progress }),
      });
      const layer = ifcLayerOf(opened);
      useTiles3dLayerStore.getState().putLayer(layer);
      openElementsOf(opened, layer);
      setState({ kind: 'open', layerId: layer.id, guidedStart });
      if (guidedStart === 'compare') await openOlderSample(layer.id);
      if (guidedStart === 'ids') openSampleIds(layer.id);
    } catch (failure) {
      if (reading.signal.aborted) return;
      setState({ kind: 'start', failure: `${name}: ${failureText(failure)}` });
    }
  };

  const openSaved = (saved: SavedModel) => void open(saved.name, () => loadSavedFile(saved.key));

  const reset = () => {
    resetModelView();
    setPanel(null);
    setModelPanelOpen(true);
    setResetCount(resetCount + 1);
    if (openLayerId !== null) setState({ kind: 'open', layerId: openLayerId, guidedStart: null });
  };

  const openFile = (file: File | null | undefined) => {
    if (file) void open(file.name, async () => file);
  };
  const { dragging } = useWindowFileDrop(([file]) => openFile(file));
  const togglePanel = (chosen: Panel) => setPanel(panel === chosen ? null : chosen);
  const note = openModel && (drawFailure ?? openModel.notice ?? openModel.model.missingGeometry);

  return (
    <Box pos="relative" h="100vh" bg="dark.7" style={{ overflow: 'hidden' }}>
      <Box ref={containerRef} pos="absolute" inset={0} data-testid="ifc-scene" />
      <SectionCapsOnGlobe />
      <ClippingBoxesOnGlobe />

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
        {openModel && (
          <>
            <Button size="xs" variant="light" leftSection={<IconHome size={14} />} onClick={reset}>
              Reset
            </Button>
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
              variant={panel === 'cut' ? 'filled' : 'light'}
              leftSection={<IconSlice size={14} />}
              onClick={() => togglePanel('cut')}
            >
              Cut
            </Button>
            <Button
              size="xs"
              variant={panel === 'measure' ? 'filled' : 'light'}
              leftSection={<IconRuler size={14} />}
              onClick={() => togglePanel('measure')}
            >
              Measure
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
            {openModel.editCount > 0 && (
              <>
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconArrowBackUp size={14} />}
                  onClick={() => undoEdit(openModel.layerId)}
                >
                  Undo edit
                </Button>
                <Button
                  size="xs"
                  color="green"
                  leftSection={<IconDownload size={14} />}
                  onClick={() => void downloadChangedIfc(openModel)}
                >
                  Download the changed IFC
                </Button>
              </>
            )}
            <Text size="sm" c="dimmed" data-testid="ifc-open-name">
              {openModel.name}, {openModel.model.elements.byId.size} elements
            </Text>
            <Button size="xs" variant="subtle" color="gray" leftSection={<IconX size={14} />} onClick={close}>
              Close
            </Button>
          </>
        )}
        <Anchor href={SOURCE_URL} size="xs" ml="auto">
          Source code
        </Anchor>
      </Group>

      <div className="panel-dock" style={{ top: 60, right: 16 }} ref={setPanelDockElement} />
      {openModel && modelPanelOpen && (
        <ModelPanel
          key={`${openModel.layerId} ${resetCount}`}
          elements={openModel.model.elements}
          listed={openModel.listed}
          guidedStart={guidedStart}
          idsCheck={idsCheck}
          onOpenIds={(idsFile) => changeOpenIfc(openModel.layerId, { idsFile })}
          onOpenSampleIds={openModel.name === SAMPLE_NAME ? () => openSampleIds(openModel.layerId) : null}
          modelName={openModel.name}
          center={openModel.model.center}
          issues={openModel.issues}
          onChangeIssues={(issues) => changeIssues(openModel.layerId, issues)}
          older={openModel.older}
          onOpenOlder={(file) => void openOlderIfc(openModel.layerId, file.name, async () => file)}
          onOpenOlderSample={
            openModel.name === SAMPLE_NAME ? () => void openOlderSample(openModel.layerId) : null
          }
          onCloseOlder={() => closeOlderIfc(openModel.layerId)}
          onAddProperty={(chosen, key, value) => addPropertyTo(openModel.layerId, chosen, key, value)}
          onClose={() => setModelPanelOpen(false)}
        />
      )}
      {openModel && (
        <ElementDetails
          elements={openModel.model.elements}
          older={openModel.older}
          onChangeProperty={(element, key, value) => changePropertyOf(openModel.layerId, element, key, value)}
        />
      )}
      {openModel && panel === 'cut' && <TilesetSectionPanel onlyLayerId={openLayerId} onClose={() => setPanel(null)} />}
      {openModel && panel === 'measure' && <MeasurementPanel onClose={() => setPanel(null)} />}
      {note && (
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
          {note}
        </Text>
      )}

      {state.kind !== 'open' && (
        <Center pos="absolute" inset={0} style={{ zIndex: 300, pointerEvents: 'none' }}>
          <Paper withBorder p="xl" w={440} maw="90vw" mah="85vh" style={{ pointerEvents: 'auto', overflowY: 'auto' }}>
            {state.kind === 'reading' ? (
              <ReadingBar name={state.name} progress={state.progress} />
            ) : (
              <StartCard
                failure={state.failure}
                onOpenSample={(guidedStart) =>
                  void open(SAMPLE_NAME, (signal) => fetchSample(SAMPLE_NAME, signal), guidedStart)
                }
                onOpenSaved={openSaved}
              />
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
