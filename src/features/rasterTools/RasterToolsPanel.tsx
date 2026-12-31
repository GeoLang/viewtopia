import {
  Anchor,
  Box,
  Button,
  FileButton,
  Group,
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
import { IconFolderOpen, IconGrid4x4, IconPlayerPlay, IconUpload } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { PanelEmptyState, PanelSkeleton } from '../../components/PanelStates';
import { currentBbox } from '../../lib/bbox';
import { listReadyAssets, type ReadyAsset } from '../../lib/tiletopiaAssets';
import { readAccount } from '../auth/accountApi';
import { useAccountDialogStore } from '../auth/accountDialog';
import { useAuthStore } from '../auth/store';
import { HAS_SERVER } from '../../lib/deployment';
import { EqualClassesFields } from './EqualClassesFields';
import type { ValueRange } from './equalClasses';
import { IndexFormula } from './IndexFormula';
import { showLocalRaster } from '../localRasters/drawLocalRaster';
import { localRaster, openLocalRaster } from '../localRasters/localRasters';
import { BROWSER_OPS, followBrowserRun } from './browser/browserRun';
import { browserProblem, OR_ON_THE_SERVER } from './browser/toolJob';
import { LOCAL_RASTER, TERRAIN, rasterOptions, useLocalRasters } from './InputFields';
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
  isSignedIn: boolean;
}

const WITHOUT_ACCOUNT: Loaded = { ops: BROWSER_OPS, isViewer: false, isSignedIn: false };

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

function signIn(): void {
  useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login' });
}

function RasterToolsForm({ ops, isViewer, isSignedIn, firstOp, webAddress = '' }: Loaded & FirstChoices) {
  const [storedRasters, setStoredRasters] = useState<ReadyAsset[]>([]);
  const localRasters = useLocalRasters();
  const [picked, setInput] = useState<ReadyAsset | null>(firstOp && isSignedIn ? TERRAIN : null);
  const isLocal = picked?.assetType === LOCAL_RASTER;
  // the layer of a local raster can be removed while the panel is open
  const input = isLocal && !localRasters.some(({ id }) => id === picked.id) ? null : picked;
  const [readRange, setReadRange] = useState<(ValueRange & { assetId: string }) | null>(null);
  const range = readRange?.assetId === input?.id ? readRange : null;
  const [uploadFraction, setUploadFraction] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [opKind, setOpKind] = useState(() => ops.find(({ kind }) => kind === firstOp)?.kind ?? null);
  const browserOp = BROWSER_OPS.find(({ kind }) => kind === opKind);
  const op = (isLocal && browserOp) || ops.find(({ kind }) => kind === opKind);
  const [values, setValues] = useState<SettingValues>(() => (op ? firstValues(op) : {}));
  const [heightUnit, setHeightUnit] = useState<string | null>(null);
  const [assetArea, setAssetArea] = useState<Area>('whole');
  const [cellSize, setCellSize] = useState<NumberText>('');
  const [name, setName] = useState('');
  const resetUpload = useRef<() => void>(null);
  const resetOpen = useRef<() => void>(null);
  const run = useRasterOpRunStore((state) => state.run);
  const isRunning = run !== null && ['starting', 'running', 'computing'].includes(run.phase);
  const isDone = run?.phase === 'done';

  useEffect(() => {
    useMapPointPickStore.setState({ places: op ? pickedPlaces(op, values) : [] });
    return () => useMapPointPickStore.setState({ places: [] });
  }, [op, values]);

  const rasters = [...storedRasters, ...localRasters];
  const isTerrain = input === TERRAIN;
  const area = isTerrain ? 'view' : assetArea;
  const suggestedName = op && input ? `${op.title} of ${input.name}`.slice(0, LONGEST_NAME) : '';

  const showProblem = useCallback((failure: Error) => setProblem(failure.message), []);

  const readRasters = useCallback(async () => {
    if (!isSignedIn) return;
    const assets = await listReadyAssets();
    setStoredRasters(assets.filter(({ assetType }) => RASTER_ASSET_TYPES.includes(assetType)));
  }, [isSignedIn]);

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
    if (chosen.assetType === LOCAL_RASTER) flyToRaster(localRaster(chosen.id).bounds);
    if (chosen.assetType !== 'imagery') return;
    readRasterTileJson(chosen.id)
      .then(({ bounds, summary }) => {
        flyToRaster(bounds);
        const values = summary?.kind === 'values' ? summary.bands[0] : null;
        setReadRange(values && { ...values, assetId: chosen.id });
      })
      .catch(showProblem);
  };

  const openFile = async (file: File | null) => {
    resetOpen.current?.();
    if (!file) return;
    setProblem(null);
    try {
      const raster = await openLocalRaster({ name: file.name.replace(/\.tiff?$/i, ''), data: { path: file.name, file }, files: [] });
      showLocalRaster(raster);
      chooseInput({ id: raster.id, name: raster.name, assetType: LOCAL_RASTER, isPublic: false });
    } catch (failure) {
      showProblem(failure as Error);
    }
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
    setOpKind(kind);
    setValues(chosen ? firstValues(chosen) : {});
    setName('');
  };

  const changeValue = (setting: string, value: SettingValue) =>
    setValues((current) => ({ ...current, [setting]: value }));

  const missing = () => {
    if (isViewer && !isLocal) return null;
    if (!input) return isSignedIn ? 'Pick a raster.' : 'Open a GeoTIFF, or drop one on the map.';
    if (!op) return 'Pick a tool.';
    if (isLocal) {
      if (!browserOp) return 'This tool runs on the server. Upload the raster to use it.';
      const reason = browserProblem(op, localRaster(input.id));
      if (reason) return reason + OR_ON_THE_SERVER;
    }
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
    if (isLocal) {
      const { classes } = settings;
      void followBrowserRun({
        op,
        settings,
        input: localRaster(input.id),
        region: area === 'view' ? currentBbox() : null,
        metresPerHeightUnit: heightUnit ? Number(heightUnit) : 1,
        classes: typeof classes === 'string' ? localRaster(classes) : null,
        name: name.trim() || suggestedName,
      });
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
      {!isSignedIn && (
        <Text size="xs" c="dimmed" data-testid="raster-tools-without-account">
          {firstOp && !op ? 'The tool you opened runs on the server and needs an account. ' : ''}
          These tools compute in the browser, on GeoTIFF files that stay on this computer.
          {HAS_SERVER && (
            <>
              {" The server's terrain and the other tools need an account. "}
              <Anchor component="button" size="xs" onClick={signIn}>
                Sign in
              </Anchor>
            </>
          )}
        </Text>
      )}
      <Select
        size="xs"
        label="Raster"
        placeholder="Pick a raster"
        searchable
        allowDeselect={false}
        data={rasterOptions(rasters, isSignedIn)}
        value={input?.id ?? null}
        onChange={(id) => {
          const chosen = [TERRAIN, ...rasters].find((candidate) => candidate.id === id);
          if (chosen) chooseInput(chosen);
        }}
      />
      <Group gap="xs" grow>
        <FileButton resetRef={resetOpen} accept=".tif,.tiff" onChange={(file) => void openFile(file)}>
          {(props) => (
            <Button {...props} size="xs" variant="default" leftSection={<IconFolderOpen size={14} />}>
              Open a GeoTIFF
            </Button>
          )}
        </FileButton>
        {isSignedIn && (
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
        )}
      </Group>
      <WebAddressField
        firstAddress={webAddress}
        isDisabled={isViewer || uploadFraction !== null}
        onFile={isSignedIn ? upload : openFile}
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
              rasters={isLocal ? localRasters : storedRasters}
              onChange={(value) => changeValue(setting, value)}
            />
          ))}
          {takesHeightUnit && (
            <Select
              size="xs"
              label="Heights are in"
              placeholder={isLocal ? 'Metres' : 'Metres, or the unit set at upload'}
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
          {!op['x-sets-cells'] && !isLocal && (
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
        disabled={(isViewer && !isLocal) || missingText !== null || isRunning}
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
      .then(([ops, account]) => setLoaded({ ops, isViewer: account.role === 'viewer', isSignedIn: true }))
      .catch((failure: Error) => setProblem(failure.message));
  }, []);
  useEffect(() => {
    if (isSignedIn) load();
  }, [isSignedIn, load]);

  const content = () => {
    if (isSignedIn && problem) return <PanelEmptyState message={problem} actionLabel="Try again" onAction={load} />;
    const shown = isSignedIn ? loaded : WITHOUT_ACCOUNT;
    return shown ? (
      <Box flex={1} style={{ overflowY: 'auto' }}>
        <RasterToolsForm key={String(isSignedIn)} {...shown} {...firstChoices} />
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
