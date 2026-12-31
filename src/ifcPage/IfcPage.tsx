import { useEffect, useRef, useState } from 'react';
import type { BCFTopic } from '@ifc-lite/bcf';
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
import { saveDownloadedFile } from '../features/coordination/api';
import { useBimModeStore } from '../features/bim/store';
import { bimStoreys, findStorey, showFloorPlanOf, showStorey } from '../features/bim/storeys';
import { useElementStore } from '../features/elements/store';
import { ClippingBoxesOnGlobe } from '../features/scene/ClippingBoxes';
import { SectionCapsOnGlobe } from '../features/scene/SectionCaps';
import { TilesetSectionPanel } from '../features/scene/TilesetSectionPanel';
import { useWindowFileDrop } from '../hooks/useWindowFileDrop';
import { randomUuid } from '../lib/randomUuid';
import { useLayerLoadErrorStore } from '../store/layerLoadErrors';
import { useMeasureStore } from '../store/measure';
import { useTiles3dLayerStore } from '../store/tiles3dLayers';
import type { OlderModelState } from './CompareTab';
import { EditedIfc } from './editedIfc';
import { ElementDetails } from './ElementDetails';
import { modelElements } from './elementGroups';
import type { IfcElement } from './ifcElements';
import { ModelPanel } from './ModelPanel';
import { ReadingBar } from './ReadingBar';
import { keepRoomsHidden } from './rooms';
import { readIfc, readIfcFrom, type ReadIfc, type ReadingProgress } from './readIfc';
import {
  OLDER_SAMPLE_NAME,
  SAMPLE_GROUND_FLOOR,
  SAMPLE_IDS_NAME,
  SAMPLE_NAME,
  fetchSample,
  type GuidedStart,
} from './sampleModels';
import {
  READ_ANSWER_VERSION,
  loadIssues,
  loadSavedModel,
  saveEdits,
  saveIssues,
  savedKeyOf,
  saveModel,
  type SavedModel,
} from './savedModels';
import { StartCard } from './StartCard';
import { useIdsCheck } from './useIdsCheck';
import { resetModelView, useModelViewer } from './useModelViewer';
import type { PropertyEdit } from './worker';

const SOURCE_URL = 'https://github.com/GeoLang/viewtopia';

interface OpenModel {
  kind: 'open';
  name: string;
  layerId: string;
  model: ReadIfc;
  edited: EditedIfc;
  editCount: number;
  latestIfc: Promise<File>;
  idsFile: File | null;
  issues: BCFTopic[];
  guidedStart: GuidedStart | null;
  listed: IfcElement[];
  notice: string | null;
}

type PageState =
  | { kind: 'start'; failure: string | null }
  | { kind: 'reading'; name: string; progress: ReadingProgress | null }
  | OpenModel;

const NO_OLDER_MODEL: OlderModelState = { kind: 'none', failure: null };

type Panel = 'cut' | 'measure';

function failureText(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

function putModelLayer(name: string, model: ReadIfc) {
  const layer = { id: randomUuid(), name, url: model.tilesetUrl, visible: true };
  useTiles3dLayerStore.getState().putLayer(layer);
  return layer;
}

export function IfcPage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const readingRef = useRef<AbortController | null>(null);
  const [state, setState] = useState<PageState>({ kind: 'start', failure: null });
  const [older, setOlder] = useState<OlderModelState>(NO_OLDER_MODEL);
  const [modelPanelOpen, setModelPanelOpen] = useState(true);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [resetCount, setResetCount] = useState(0);
  const hiddenCount = useElementStore((store) => store.hidden.size);
  const isolated = useElementStore((store) => store.isolated !== null);
  const drawFailure = useLayerLoadErrorStore((store) =>
    state.kind === 'open' ? store.errors[state.layerId] : undefined,
  );
  useModelViewer(containerRef);
  const openModel = state.kind === 'open' ? state : null;
  const openElements = openModel?.model.elements;
  useEffect(() => (openElements ? keepRoomsHidden(openElements) : undefined), [openElements]);
  const idsCheck = useIdsCheck(openModel?.idsFile ?? null, openModel?.latestIfc ?? null);

  const changeOpenModel = (layerId: string, changes: Partial<OpenModel>) => {
    setState((current) => (current.kind === 'open' && current.layerId === layerId ? { ...current, ...changes } : current));
  };

  const closeOlder = () => {
    if (older.kind === 'open') {
      useTiles3dLayerStore.getState().removeLayer(older.older.layerId);
      older.older.model.release();
    }
    setOlder(NO_OLDER_MODEL);
  };

  const close = () => {
    readingRef.current?.abort();
    closeOlder();
    setPanel(null);
    useMeasureStore.getState().clearAll();
    if (state.kind === 'open') {
      useTiles3dLayerStore.getState().removeLayer(state.layerId);
      state.model.release();
    }
    setState({ kind: 'start', failure: null });
  };

  const startReading = (): AbortController => {
    readingRef.current?.abort();
    const reading = new AbortController();
    readingRef.current = reading;
    return reading;
  };

  const openOlder = async (
    name: string,
    fileOf: (signal: AbortSignal) => Promise<File>,
    centerOfOtherModel: number[],
  ) => {
    const reading = startReading();
    setOlder({ kind: 'reading', name, progress: null });
    try {
      const answer = await readIfc(await fileOf(reading.signal), {
        signal: reading.signal,
        onProgress: (progress) => setOlder({ kind: 'reading', name, progress }),
        centerOfOtherModel,
      });
      const model = readIfcFrom(answer);
      const layer = putModelLayer(name, model);
      setOlder({
        kind: 'open',
        older: { name, layerId: layer.id, model, listed: modelElements(model.elements.byId.values()) },
      });
    } catch (failure) {
      if (reading.signal.aborted) return;
      setOlder({ kind: 'none', failure: `${name}: ${failureText(failure)}` });
    }
  };
  const openOlderSample = (model: ReadIfc) =>
    openOlder(OLDER_SAMPLE_NAME, (signal) => fetchSample(OLDER_SAMPLE_NAME, signal), model.center);

  const openSampleIds = (layerId: string) => {
    fetchSample(SAMPLE_IDS_NAME)
      .then((idsFile) => changeOpenModel(layerId, { idsFile }))
      .catch((failure: unknown) => changeOpenModel(layerId, { notice: `${SAMPLE_IDS_NAME}: ${failureText(failure)}` }));
  };

  const groundFloorLayerId = openModel?.guidedStart === 'floor_plan' ? openModel.layerId : null;
  const session = useBimModeStore((store) => store.session);
  useEffect(() => {
    if (groundFloorLayerId === null || session?.model.layerId !== groundFloorLayerId) return;
    const showGroundFloor = async () => {
      const groundFloor = findStorey(await bimStoreys(), SAMPLE_GROUND_FLOOR);
      if (await showStorey(groundFloor, 'only')) showFloorPlanOf(groundFloor);
    };
    showGroundFloor().catch((failure: unknown) =>
      setState((current) => (current.kind === 'open' ? { ...current, notice: failureText(failure) } : current)),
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
      const file = await fileOf(reading.signal);
      const key = savedKeyOf(file);
      let storageFailure: string | null = null;
      const noteStorageFailure = (failure: unknown) => {
        storageFailure = `This model is not saved in this browser: ${failureText(failure)}`;
        return null;
      };
      const saved = await loadSavedModel(key).catch(noteStorageFailure);
      const savedEdits = saved?.edits ?? [];
      const issues = (await loadIssues(key).catch(noteStorageFailure)) ?? [];
      const savedAnswer = saved?.answerVersion === READ_ANSWER_VERSION ? saved.answer : null;
      const answer =
        savedAnswer ??
        (await readIfc(file, {
          signal: reading.signal,
          onProgress: (progress) => setState({ kind: 'reading', name, progress }),
        }));
      if (!savedAnswer && storageFailure === null) {
        await saveModel(file, answer, savedEdits).catch(noteStorageFailure);
      }
      reading.signal.throwIfAborted();
      const model = readIfcFrom(answer);
      const edited = new EditedIfc(file, model.elements, savedEdits);
      const layer = putModelLayer(name, model);
      useElementStore
        .getState()
        .openModel(layer, { elements: model.elements, readSectionCut: model.solidCuts.readSectionCut });
      setState({
        kind: 'open',
        name,
        layerId: layer.id,
        model,
        edited,
        editCount: savedEdits.length,
        latestIfc: edited.file(),
        idsFile: null,
        issues,
        guidedStart,
        listed: modelElements(model.elements.byId.values()),
        notice: storageFailure,
      });
      if (guidedStart === 'compare') await openOlderSample(model);
      if (guidedStart === 'ids') openSampleIds(layer.id);
    } catch (failure) {
      if (reading.signal.aborted) return;
      setState({ kind: 'start', failure: `${name}: ${failureText(failure)}` });
    }
  };

  const openSaved = (saved: SavedModel) =>
    void open(saved.name, async () => {
      const contents = await loadSavedModel(saved.key);
      if (!contents) throw new Error('The saved file is gone from this browser.');
      return contents.original;
    });

  const changeEdits = async ({ edited, layerId, model }: OpenModel, change: () => Promise<void>) => {
    await change();
    const { edits } = edited;
    changeOpenModel(layerId, {
      editCount: edits.length,
      latestIfc: edited.file(),
      listed: modelElements(model.elements.byId.values()),
    });
    await saveEdits(savedKeyOf(edited.original), edits).catch((failure: unknown) =>
      changeOpenModel(layerId, { notice: `This edit is not saved in this browser: ${failureText(failure)}` }),
    );
  };
  const applyEdit = async (edit: PropertyEdit) => {
    if (state.kind !== 'open') throw new Error('No IFC is open.');
    await changeEdits(state, () => state.edited.apply(edit));
  };

  const undoEdit = (model: OpenModel) => {
    changeEdits(model, () => model.edited.undo()).catch((failure: unknown) =>
      changeOpenModel(model.layerId, { notice: `The edit is not undone: ${failureText(failure)}` }),
    );
  };

  const changeIssues = ({ layerId, edited }: OpenModel, issues: BCFTopic[]) => {
    changeOpenModel(layerId, { issues });
    saveIssues(savedKeyOf(edited.original), issues).catch((failure: unknown) =>
      changeOpenModel(layerId, { notice: `The issues are not saved in this browser: ${failureText(failure)}` }),
    );
  };

  const reset = () => {
    resetModelView();
    setPanel(null);
    setModelPanelOpen(true);
    setResetCount(resetCount + 1);
    if (openModel) changeOpenModel(openModel.layerId, { guidedStart: null });
  };

  const openFile = (file: File | null | undefined) => {
    if (file) void open(file.name, async () => file);
  };
  const { dragging } = useWindowFileDrop(([file]) => openFile(file));
  const togglePanel = (chosen: Panel) => setPanel(panel === chosen ? null : chosen);
  const note = state.kind === 'open' ? (drawFailure ?? state.notice ?? state.model.missingGeometry) : null;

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
        {state.kind === 'open' && (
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
            {state.editCount > 0 && (
              <>
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconArrowBackUp size={14} />}
                  onClick={() => undoEdit(state)}
                >
                  Undo edit
                </Button>
                <Button
                  size="xs"
                  color="green"
                  leftSection={<IconDownload size={14} />}
                  onClick={async () => saveDownloadedFile({ name: state.name, blob: await state.edited.file() })}
                >
                  Download the changed IFC
                </Button>
              </>
            )}
            <Text size="sm" c="dimmed" data-testid="ifc-open-name">
              {state.name}, {state.model.elements.byId.size} elements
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
      {state.kind === 'open' && modelPanelOpen && (
        <ModelPanel
          key={`${state.layerId} ${resetCount}`}
          elements={state.model.elements}
          listed={state.listed}
          guidedStart={state.guidedStart}
          idsCheck={idsCheck}
          onOpenIds={(idsFile) => changeOpenModel(state.layerId, { idsFile })}
          onOpenSampleIds={state.name === SAMPLE_NAME ? () => openSampleIds(state.layerId) : null}
          modelName={state.name}
          center={state.model.center}
          issues={state.issues}
          onChangeIssues={(issues) => changeIssues(state, issues)}
          older={older}
          onOpenOlder={(file) => void openOlder(file.name, async () => file, state.model.center)}
          onOpenOlderSample={
            state.name === SAMPLE_NAME ? () => void openOlderSample(state.model) : null
          }
          onCloseOlder={closeOlder}
          onAddProperty={(chosen, key, value) =>
            applyEdit({ kind: 'add', expressIds: chosen.map((element) => element.expressId), key, value })
          }
          onClose={() => setModelPanelOpen(false)}
        />
      )}
      {state.kind === 'open' && (
        <ElementDetails
          elements={state.model.elements}
          older={older.kind === 'open' ? older.older : null}
          onChangeProperty={(element, key, value) =>
            applyEdit({ kind: 'change', expressIds: [element.expressId], key, value })
          }
        />
      )}
      {state.kind === 'open' && panel === 'cut' && <TilesetSectionPanel onClose={() => setPanel(null)} />}
      {state.kind === 'open' && panel === 'measure' && <MeasurementPanel onClose={() => setPanel(null)} />}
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
