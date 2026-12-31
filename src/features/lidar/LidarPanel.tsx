import {
  Box,
  Button,
  Checkbox,
  FileButton,
  MultiSelect,
  NumberInput,
  Progress,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconPlayerPlay, IconScan, IconUpload } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { PanelEmptyState, PanelSkeleton } from '../../components/PanelStates';
import { distanceLabel } from '../../components/tools/distanceLabel';
import { useGeoJsonSources } from '../../lib/geojsonSources';
import { listReadyAssets, type ReadyAsset } from '../../lib/tiletopiaAssets';
import { readAccount } from '../auth/accountApi';
import { useAccountDialogStore } from '../auth/accountDialog';
import { useAuthStore } from '../auth/store';
import { RunStatus } from '../rasterTools/RunStatus';
import { OutlineField } from '../rasterTools/InputFields';
import { hasPolygons } from '../rasterTools/layerShapes';
import { followRun, useRasterOpRunStore } from '../rasterTools/runStore';
import type { NumberText } from '../rasterTools/settings';
import {
  describeScan,
  listScans,
  startScanOp,
  uploadScan,
  type KeptSide,
  type ScanDescription,
  type ScanOpRequest,
  type StoredScan,
} from './scanOps';
import {
  CLASSES,
  FIRST_SETTINGS,
  KEPT_SIDES,
  productOf,
  RESULTS,
  settingsProblem,
  STATISTICS,
  usesGaps,
  usesGroundFilter,
  type ResultKind,
  type ScanSettings,
  type StatisticKind,
} from './scanSettings';

const UPLOAD_EXTENSIONS = '.las,.laz';
// tiletopia refuses longer names
const LONGEST_NAME = 200;

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

const RESULT_OPTIONS = Object.entries(RESULTS).map(([value, { label }]) => ({ value, label }));

function ScanFacts({ scan }: { scan: ScanDescription }) {
  const facts = [
    `${scan.points.toLocaleString('en')} points`,
    `${distanceLabel(scan.width_metres)} x ${distanceLabel(scan.depth_metres)}`,
    `about ${scan.spacing_metres.toLocaleString('en', { maximumSignificantDigits: 2 })} m apart`,
    scan.crs,
  ];
  return (
    <Text size="xs" c="dimmed" data-testid="lidar-scan-facts">
      {facts.filter(Boolean).join(', ')}
    </Text>
  );
}

interface SettingsProps {
  result: ResultKind;
  settings: ScanSettings;
  photos: ReadyAsset[];
  otherScans: StoredScan[];
  onChange: (changed: Partial<ScanSettings>) => void;
}

function CleaningSteps({ settings, photos, onChange }: Omit<SettingsProps, 'result' | 'otherScans'>) {
  return (
    <>
      <Checkbox
        size="xs"
        label="Remove stray points"
        checked={settings.removesStrayPoints}
        onChange={(event) => onChange({ removesStrayPoints: event.currentTarget.checked })}
      />
      {settings.removesStrayPoints && (
        <NumberInput
          size="xs"
          label="Stray beyond, standard deviations"
          description="Distance of a point to its 8 nearest points, compared with the whole scan. A lower number removes more points."
          clampBehavior="none"
          value={settings.strayDeviations}
          onChange={(strayDeviations) => onChange({ strayDeviations })}
        />
      )}
      <Checkbox
        size="xs"
        label="Find the ground and write its class"
        checked={settings.findsGround}
        onChange={(event) => onChange({ findsGround: event.currentTarget.checked })}
      />
      <MultiSelect
        size="xs"
        label="Keep only these classes"
        placeholder={settings.keptClasses.length === 0 ? 'All classes' : undefined}
        data={CLASSES}
        value={settings.keptClasses}
        onChange={(keptClasses) => onChange({ keptClasses })}
      />
      <NumberInput
        size="xs"
        label="Thin to one point every, m"
        placeholder="All points"
        clampBehavior="none"
        value={settings.spacing}
        onChange={(spacing) => onChange({ spacing })}
      />
      <Select
        size="xs"
        label="Colour from an aerial photo"
        placeholder={photos.length === 0 ? 'No images in your assets' : 'Keep the colours of the scan'}
        clearable
        searchable
        data={photos.map(({ id, name }) => ({ value: id, label: name }))}
        value={settings.photo}
        onChange={(photo) => onChange({ photo })}
      />
    </>
  );
}

// tiletopia joins no more than 50 scans
const MOST_OTHER_SCANS = 49;

function CuttingSettings({ settings, otherScans, onChange }: Omit<SettingsProps, 'result' | 'photos'>) {
  return (
    <>
      <MultiSelect
        size="xs"
        label="Join with"
        description="Points that are in two scans stay twice."
        placeholder={settings.joinedWith.length === 0 ? 'No other scan' : undefined}
        searchable
        maxValues={MOST_OTHER_SCANS}
        data={otherScans.map(({ id, name }) => ({ value: id, label: name }))}
        value={settings.joinedWith}
        onChange={(joinedWith) => onChange({ joinedWith })}
      />
      <OutlineField
        setting={{ title: 'Outline' }}
        isRequired={false}
        value={settings.outlineLayer}
        onChange={(outlineLayer) => onChange({ outlineLayer })}
      />
      {settings.outlineLayer && (
        <Select
          size="xs"
          label="Keep"
          allowDeselect={false}
          data={options(KEPT_SIDES)}
          value={settings.keep}
          onChange={(keep) => onChange({ keep: keep as KeptSide })}
        />
      )}
    </>
  );
}

function ResultSettings({ result, settings, photos, otherScans, onChange }: SettingsProps) {
  const hasStatistic = result === 'heights' || result === 'above_ground';
  return (
    <>
      {hasStatistic && (
        <Select
          size="xs"
          label="Statistic"
          allowDeselect={false}
          data={options(STATISTICS)}
          value={settings.statistic}
          onChange={(statistic) => onChange({ statistic: statistic as StatisticKind })}
        />
      )}
      {hasStatistic && settings.statistic === 'percentile' && (
        <NumberInput
          size="xs"
          label="Percentile"
          clampBehavior="none"
          value={settings.percentile}
          onChange={(percentile) => onChange({ percentile })}
        />
      )}
      {result === 'cleaned_scan' && <CleaningSteps settings={settings} photos={photos} onChange={onChange} />}
      {result === 'cut_scan' && <CuttingSettings settings={settings} otherScans={otherScans} onChange={onChange} />}
      {usesGroundFilter(result, settings) && (
        <>
          {result !== 'cleaned_scan' && (
            <Text size="xs" c="dimmed">
              The next two are used when the scan has no ground class.
            </Text>
          )}
          <NumberInput
            size="xs"
            label="Widest building, m"
            description="Wider ones can be taken for ground."
            clampBehavior="none"
            value={settings.widestObject}
            onChange={(widestObject) => onChange({ widestObject })}
          />
          <NumberInput
            size="xs"
            label="Steepest ground, %"
            description="Raise it for hills and mountains."
            clampBehavior="none"
            value={settings.steepestSlope}
            onChange={(steepestSlope) => onChange({ steepestSlope })}
          />
        </>
      )}
      {usesGaps(result) && (
        <NumberInput
          size="xs"
          label="Fill gaps up to, m"
          description="Wider gaps between points stay empty."
          clampBehavior="none"
          value={settings.largestGap}
          onChange={(largestGap) => onChange({ largestGap })}
        />
      )}
    </>
  );
}

function LidarForm({ isViewer }: { isViewer: boolean }) {
  const [scans, setScans] = useState<StoredScan[]>([]);
  const [photos, setPhotos] = useState<ReadyAsset[]>([]);
  const [input, setInput] = useState<StoredScan | null>(null);
  const [scan, setScan] = useState<ScanDescription | null>(null);
  const [uploadCrs, setUploadCrs] = useState('');
  const [uploadFraction, setUploadFraction] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<ResultKind>('terrain_model');
  const [enteredSettings, setSettings] = useState(FIRST_SETTINGS);
  const hasOutline = useGeoJsonSources().some((layer) => layer.id === enteredSettings.outlineLayer && hasPolygons(layer));
  const settings = hasOutline ? enteredSettings : { ...enteredSettings, outlineLayer: '' };
  const [cellSize, setCellSize] = useState<NumberText>('');
  const [name, setName] = useState('');
  const resetUpload = useRef<() => void>(null);
  const run = useRasterOpRunStore((state) => state.run);
  const isRunning = run?.phase === 'starting' || run?.phase === 'running';
  const isDone = run?.phase === 'done';

  const showProblem = useCallback((failure: Error) => setProblem(failure.message), []);
  const readScans = useCallback(async () => {
    setScans(await listScans());
    setPhotos((await listReadyAssets()).filter(({ assetType }) => assetType === 'imagery'));
  }, []);
  useEffect(() => {
    readScans().catch(showProblem);
  }, [readScans, showProblem]);
  useEffect(() => {
    if (isDone) readScans().catch(showProblem);
  }, [readScans, showProblem, isDone]);

  const inputId = input?.id;
  useEffect(() => {
    if (!inputId) return undefined;
    let isCurrent = true;
    describeScan(inputId)
      .then((described) => {
        if (isCurrent) setScan(described);
      })
      .catch((failure: Error) => {
        if (isCurrent) showProblem(failure);
      });
    return () => {
      isCurrent = false;
    };
  }, [inputId, showProblem]);

  const chooseScan = (chosen: StoredScan) => {
    if (chosen.id === inputId) return;
    setScan(null);
    setCellSize('');
    setProblem(null);
    setInput(chosen);
    setSettings((current) => ({ ...current, joinedWith: current.joinedWith.filter((id) => id !== chosen.id) }));
  };

  const upload = async (file: File | null) => {
    // browsers fire no change event when the file already in the input is picked again
    resetUpload.current?.();
    if (!file) return;
    setProblem(null);
    setUploadFraction(0);
    try {
      const id = await uploadScan(file, uploadCrs.trim(), setUploadFraction);
      await readScans();
      chooseScan({ id, name: file.name });
    } catch (failure) {
      showProblem(failure as Error);
    } finally {
      setUploadFraction(null);
    }
  };

  const isRaster = result !== 'cleaned_scan' && result !== 'cut_scan';
  const suggestedName = input ? `${RESULTS[result].label} of ${input.name}`.slice(0, LONGEST_NAME) : '';
  const missing = () => {
    if (isViewer) return null;
    if (!input) return 'Pick a scan.';
    if (!scan) return problem ? 'This scan cannot be used.' : 'Reading the scan.';
    if (isRaster && scan.no_rasters_because) return scan.no_rasters_because;
    if (isRaster && cellSize !== '' && !(Number(cellSize) > 0)) return 'The cell size has to be above 0.';
    return settingsProblem(result, settings);
  };
  const missingText = missing();

  const start = () => {
    if (!input) return;
    void followRun(async () => {
      const request: ScanOpRequest = {
        input: input.id,
        product: productOf(result, settings),
        ...(isRaster && cellSize !== '' ? { cell_size: Number(cellSize) } : {}),
        name: name.trim() || suggestedName,
      };
      return startScanOp(request);
    });
  };

  return (
    <Stack gap="xs">
      {isViewer && (
        <Text size="xs" c="yellow">
          Your account can only view. To upload scans and run tools it needs the editor role, which an admin of this
          server can give it.
        </Text>
      )}
      <Select
        size="xs"
        label="Scan"
        placeholder="Pick a scan"
        searchable
        allowDeselect={false}
        nothingFoundMessage="No scans yet. Upload one below."
        data={scans.map(({ id, name: label }) => ({ value: id, label }))}
        value={input?.id ?? null}
        onChange={(id) => {
          const chosen = scans.find((candidate) => candidate.id === id);
          if (chosen) chooseScan(chosen);
        }}
      />
      {scan && <ScanFacts scan={scan} />}
      <TextInput
        size="xs"
        label="Coordinate system of the upload"
        placeholder="EPSG:25832, only if the file has none"
        value={uploadCrs}
        onChange={(event) => setUploadCrs(event.currentTarget.value)}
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
            Upload a LAS or LAZ file
          </Button>
        )}
      </FileButton>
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
        label="Result"
        allowDeselect={false}
        data={RESULT_OPTIONS}
        value={result}
        onChange={(chosen) => setResult(chosen as ResultKind)}
      />
      <Text size="xs" c="dimmed">
        {RESULTS[result].text}
      </Text>
      <ResultSettings
        result={result}
        settings={settings}
        photos={photos}
        otherScans={scans.filter(({ id }) => id !== inputId)}
        onChange={(changed) => setSettings((current) => ({ ...current, ...changed }))}
      />
      {isRaster && (
        <NumberInput
          size="xs"
          label="Cell size, m"
          placeholder={scan ? String(scan.suggested_cell_size) : undefined}
          clampBehavior="none"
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
      {missingText && (
        <Text size="xs" c="dimmed" data-testid="lidar-missing">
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

export function LidarPanel({ onClose }: { onClose: () => void }) {
  const isSignedIn = useAuthStore((state) => state.token !== null);
  const [isViewer, setIsViewer] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => {
    setProblem(null);
    readAccount()
      .then((account) => setIsViewer(account.role === 'viewer'))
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
          message="Lidar tools need an account. The scans and results are stored in it."
          actionLabel="Sign in"
          onAction={signIn}
        />
      );
    }
    if (problem) return <PanelEmptyState message={problem} actionLabel="Try again" onAction={load} />;
    if (isViewer === null) return <PanelSkeleton />;
    return (
      <Box flex={1} style={{ overflowY: 'auto' }}>
        <LidarForm isViewer={isViewer} />
      </Box>
    );
  };

  return (
    <PanelCard width={340} maxHeight="calc(100vh - 120px)" testId="lidar-panel">
      <PanelHeader icon={<IconScan size={16} />} title="Lidar" onClose={onClose} />
      {content()}
    </PanelCard>
  );
}
