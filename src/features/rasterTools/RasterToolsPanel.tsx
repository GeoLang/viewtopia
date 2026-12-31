import {
  Box,
  Button,
  FileButton,
  NumberInput,
  Progress,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  type ComboboxItem,
  type OptionsFilter,
} from '@mantine/core';
import { IconGrid4x4, IconPlayerPlay, IconUpload } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { PanelEmptyState, PanelSkeleton } from '../../components/PanelStates';
import { currentBbox } from '../../lib/bbox';
import { listReadyAssets, type ReadyAsset } from '../../lib/tiletopiaAssets';
import { readAccount } from '../auth/accountApi';
import { useAccountDialogStore } from '../auth/accountDialog';
import { useAuthStore } from '../auth/store';
import { EqualClassesFields } from './EqualClassesFields';
import type { ValueRange } from './equalClasses';
import { IndexFormula } from './IndexFormula';
import { TERRAIN, rasterOptions } from './InputFields';
import { useMapPointPickStore, type PickedPlace } from './mapPointPick';
import {
  listRasterOps,
  readRasterTileJson,
  startRasterOp,
  uploadRaster,
  type LonLat,
  type RasterOp,
  type RasterOpRequest,
} from './rasterOps';
import { RunStatus } from './RunStatus';
import { followRun, useRasterOpRunStore } from './runStore';
import { SettingField } from './SettingField';
import { firstProblem, firstValues, sentSettings, settingShape, type NumberText, type SettingValue, type SettingValues } from './settings';
import { flyToRaster } from './showOnMap';
import { WebAddressField } from './WebAddressField';

const RASTER_ASSET_TYPES = ['imagery', 'terrain'];
const UPLOAD_EXTENSIONS = '.tif,.tiff,.img,.jp2';
// tiletopia refuses longer names
const LONGEST_NAME = 200;

const INPUT_LABELS: Record<RasterOp['x-input'], string> = {
  elevation: 'From heights',
  cost: 'From the cost of a metre',
  raster: 'From any raster',
  classes: 'From classes',
};

const HEIGHT_UNITS = [
  { value: '0.3048', label: 'Feet' },
  { value: String(1200 / 3937), label: 'US survey feet' },
];

type Area = 'whole' | 'view';

interface Loaded {
  ops: RasterOp[];
  isViewer: boolean;
}

interface FirstChoices {
  // kind of the tool that is picked when the panel opens, on the terrain
  firstOp?: string;
  webAddress?: string;
}

function opOptions(ops: RasterOp[]) {
  return Object.entries(INPUT_LABELS).map(([input, group]) => ({
    group,
    items: ops.filter((op) => op['x-input'] === input).map(({ kind, title }) => ({ value: kind, label: title })),
  }));
}

function opFilter(ops: RasterOp[]): OptionsFilter {
  const searchedText = new Map(ops.map(({ kind, title, description }) => [kind, `${title} ${description}`.toLowerCase()]));
  return ({ options, search }) => {
    const words = search.toLowerCase().split(/\s+/);
    const matches = ({ value }: ComboboxItem) => words.every((word) => searchedText.get(value)?.includes(word));
    return options.flatMap((option) => {
      if (!('group' in option)) return [];
      const items = option.items.filter(matches);
      return items.length > 0 ? [{ ...option, items }] : [];
    });
  };
}

function pickedPlaces(op: RasterOp, values: SettingValues): PickedPlace[] {
  return Object.entries(op.properties).flatMap(([name, setting]) => {
    const shape = settingShape(setting);
    if (shape === 'point' && values[name]) return [{ title: setting.title, point: values[name] as LonLat }];
    if (shape !== 'points') return [];
    return (values[name] as LonLat[]).map((point) => ({ title: setting.title, point }));
  });
}

function RasterToolsForm({ ops, isViewer, firstOp, webAddress = '' }: Loaded & FirstChoices) {
  const [rasters, setRasters] = useState<ReadyAsset[]>([]);
  const [input, setInput] = useState<ReadyAsset | null>(firstOp ? TERRAIN : null);
  const [readRange, setReadRange] = useState<(ValueRange & { assetId: string }) | null>(null);
  const range = readRange?.assetId === input?.id ? readRange : null;
  const [uploadFraction, setUploadFraction] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [op, setOp] = useState(() => ops.find(({ kind }) => kind === firstOp));
  const [values, setValues] = useState<SettingValues>(() => (op ? firstValues(op) : {}));
  const [heightUnit, setHeightUnit] = useState<string | null>(null);
  const [assetArea, setAssetArea] = useState<Area>('whole');
  const [cellSize, setCellSize] = useState<NumberText>('');
  const [name, setName] = useState('');
  const resetUpload = useRef<() => void>(null);
  const run = useRasterOpRunStore((state) => state.run);
  const isRunning = run?.phase === 'starting' || run?.phase === 'running';
  const isDone = run?.phase === 'done';

  useEffect(() => {
    useMapPointPickStore.setState({ places: op ? pickedPlaces(op, values) : [] });
    return () => useMapPointPickStore.setState({ places: [] });
  }, [op, values]);

  const isTerrain = input === TERRAIN;
  const area = isTerrain ? 'view' : assetArea;
  const suggestedName = op && input ? `${op.title} of ${input.name}`.slice(0, LONGEST_NAME) : '';

  const showProblem = useCallback((failure: Error) => setProblem(failure.message), []);

  const readRasters = useCallback(async () => {
    const assets = await listReadyAssets();
    setRasters(assets.filter(({ assetType }) => RASTER_ASSET_TYPES.includes(assetType)));
  }, []);

  useEffect(() => {
    readRasters().catch(showProblem);
  }, [readRasters, showProblem]);
  useEffect(() => {
    if (isDone) readRasters().catch(showProblem);
  }, [readRasters, showProblem, isDone]);

  const chooseInput = (chosen: ReadyAsset) => {
    setInput(chosen);
    setCellSize('');
    setHeightUnit(null);
    setProblem(null);
    if (chosen.assetType !== 'imagery') return;
    readRasterTileJson(chosen.id)
      .then(({ bounds, summary }) => {
        flyToRaster(bounds);
        const values = summary?.kind === 'values' ? summary.bands[0] : null;
        setReadRange(values && { ...values, assetId: chosen.id });
      })
      .catch(showProblem);
  };

  const upload = async (file: File | null) => {
    // browsers fire no change event when the file already in the input is picked again
    resetUpload.current?.();
    if (!file) return;
    setProblem(null);
    setUploadFraction(0);
    try {
      const id = await uploadRaster(file, setUploadFraction);
      await readRasters();
      chooseInput({ id, name: file.name, assetType: 'imagery', isPublic: false });
    } catch (failure) {
      showProblem(failure as Error);
    } finally {
      setUploadFraction(null);
    }
  };

  const chooseOp = (kind: string | null) => {
    const chosen = ops.find((candidate) => candidate.kind === kind);
    setOp(chosen);
    setValues(chosen ? firstValues(chosen) : {});
    setName('');
  };

  const changeValue = (setting: string, value: SettingValue) =>
    setValues((current) => ({ ...current, [setting]: value }));

  const missing = () => {
    if (isViewer) return null;
    if (!input) return 'Pick a raster.';
    if (!op) return 'Pick a tool.';
    if (isTerrain && op['x-input'] === 'classes') {
      return 'This tool reads classes, and the terrain has heights. Pick one of your rasters.';
    }
    if (cellSize !== '' && !op['x-sets-cells'] && !(Number(cellSize) > 0)) return 'The cell size has to be above 0.';
    return firstProblem(op, values);
  };
  const missingText = missing();
  const takesHeightUnit = op?.['x-input'] === 'elevation' && !isTerrain;

  const start = () => {
    if (!op || !input) return;
    setProblem(null);
    let settings: Record<string, unknown>;
    try {
      settings = sentSettings(op, values);
    } catch (failure) {
      showProblem(failure as Error);
      return;
    }
    const request: RasterOpRequest = {
      input: isTerrain ? 'terrain' : { asset: input.id },
      op: { kind: op.kind, ...settings },
      ...(area === 'view' ? { region: currentBbox() } : {}),
      ...(cellSize === '' || op['x-sets-cells'] ? {} : { cell_size: Number(cellSize) }),
      ...(takesHeightUnit && heightUnit ? { metres_per_height_unit: Number(heightUnit) } : {}),
      name: name.trim() || suggestedName,
    };
    void followRun(() => startRasterOp(request));
  };

  return (
    <Stack gap="xs">
      {isViewer && (
        <Text size="xs" c="yellow" data-testid="raster-tools-viewer">
          Your account can only view. To upload rasters and run tools it needs the editor role, which an admin of this
          server can give it.
        </Text>
      )}
      <Select
        size="xs"
        label="Raster"
        placeholder="Pick a raster"
        searchable
        allowDeselect={false}
        data={rasterOptions(rasters, true)}
        value={input?.id ?? null}
        onChange={(id) => {
          const chosen = [TERRAIN, ...rasters].find((candidate) => candidate.id === id);
          if (chosen) chooseInput(chosen);
        }}
      />
      <FileButton resetRef={resetUpload} accept={UPLOAD_EXTENSIONS} onChange={(file) => void upload(file)}>
        {(props) => (
          <Button
            {...props}
            size="xs"
            variant="default"
            leftSection={<IconUpload size={14} />}
            disabled={isViewer || uploadFraction !== null}
          >
            Upload a GeoTIFF
          </Button>
        )}
      </FileButton>
      <WebAddressField
        firstAddress={webAddress}
        isDisabled={isViewer || uploadFraction !== null}
        onFile={upload}
        onProblem={showProblem}
      />
      {uploadFraction !== null && (
        <Progress size="sm" color="violet" value={uploadFraction * 100} aria-label="Upload" />
      )}
      {problem && (
        <Text size="xs" c="red" role="alert" style={{ overflowWrap: 'anywhere' }}>
          {problem}
        </Text>
      )}
      <Select
        size="xs"
        label="Tool"
        placeholder={`Search ${ops.length} tools`}
        searchable
        allowDeselect={false}
        nothingFoundMessage="No tool matches"
        maxDropdownHeight={320}
        data={opOptions(ops)}
        filter={opFilter(ops)}
        value={op?.kind ?? null}
        onChange={chooseOp}
      />
      {op && (
        <>
          <Text size="xs" c="dimmed">
            {op.description}
          </Text>
          {op.kind === 'bandmath' && <IndexFormula onFormula={(expr) => changeValue('expr', expr)} />}
          {op.kind === 'reclassify' && (
            <EqualClassesFields
              key={`${range?.lowest} ${range?.highest}`}
              range={range}
              onClasses={(classes) => changeValue('classes', classes)}
            />
          )}
          {Object.entries(op.properties).map(([setting, schema]) => (
            <SettingField
              key={`${op.kind} ${setting}`}
              setting={schema}
              isRequired={op.required.includes(setting)}
              value={values[setting]}
              rasters={rasters}
              onChange={(value) => changeValue(setting, value)}
            />
          ))}
          {takesHeightUnit && (
            <Select
              size="xs"
              label="Heights are in"
              placeholder="Metres, or the unit set at upload"
              clearable
              data={HEIGHT_UNITS}
              value={heightUnit}
              onChange={setHeightUnit}
            />
          )}
          <SegmentedControl
            size="xs"
            fullWidth
            aria-label="Area"
            data={[
              { value: 'whole', label: 'Whole raster', disabled: isTerrain },
              { value: 'view', label: 'Current view' },
            ]}
            value={area}
            onChange={(chosen) => setAssetArea(chosen as Area)}
          />
          {!op['x-sets-cells'] && (
            <NumberInput
              size="xs"
              label="Cell size, m"
              placeholder={isTerrain ? '30' : 'As in the raster'}
              clampBehavior="none"
              min={0}
              value={cellSize}
              onChange={setCellSize}
            />
          )}
          <TextInput
            size="xs"
            label="Name of the result"
            placeholder={suggestedName}
            maxLength={LONGEST_NAME}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </>
      )}
      {missingText && (
        <Text size="xs" c="dimmed" data-testid="raster-tools-missing">
          {missingText}
        </Text>
      )}
      <Button
        size="xs"
        color="violet"
        leftSection={<IconPlayerPlay size={14} />}
        disabled={isViewer || missingText !== null || isRunning}
        onClick={start}
      >
        Run
      </Button>
      <RunStatus onCellSize={setCellSize} />
    </Stack>
  );
}

export function RasterToolsPanel({ onClose, ...firstChoices }: FirstChoices & { onClose: () => void }) {
  const isSignedIn = useAuthStore((state) => state.token !== null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => {
    setProblem(null);
    Promise.all([listRasterOps(), readAccount()])
      .then(([ops, account]) => setLoaded({ ops, isViewer: account.role === 'viewer' }))
      .catch((failure: Error) => setProblem(failure.message));
  }, []);
  useEffect(() => {
    if (isSignedIn) load();
  }, [isSignedIn, load]);

  const signIn = () => useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login' });
  const content = () => {
    if (!isSignedIn) {
      return (
        <PanelEmptyState
          message="Raster tools need an account. The results are stored in it."
          actionLabel="Sign in"
          onAction={signIn}
        />
      );
    }
    if (problem) return <PanelEmptyState message={problem} actionLabel="Try again" onAction={load} />;
    return loaded ? (
      <Box flex={1} style={{ overflowY: 'auto' }}>
        <RasterToolsForm {...loaded} {...firstChoices} />
      </Box>
    ) : (
      <PanelSkeleton />
    );
  };

  return (
    <PanelCard width={340} maxHeight="calc(100vh - 120px)" testId="raster-tools-panel">
      <PanelHeader icon={<IconGrid4x4 size={16} />} title="Raster tools" onClose={onClose} />
      {content()}
    </PanelCard>
  );
}
