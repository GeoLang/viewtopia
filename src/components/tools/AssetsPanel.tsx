import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Accordion,
  Text,
  Stack,
  Group,
  ActionIcon,
  Button,
  ScrollArea,
  Badge,
  CopyButton,
  FileButton,
  Progress,
  SegmentedControl,
  Select,
  Textarea,
  TextInput,
} from '@mantine/core';
import {
  IconAlertTriangle,
  IconCheck,
  IconCopy,
  IconHierarchy2,
  IconKey,
  IconLock,
  IconLockOpen,
  IconReportAnalytics,
  IconLink,
  IconPackage,
  IconUpload,
  IconTrash,
  IconRefresh,
  IconWorldOff,
  IconWorldUpload,
  IconPhoto,
  IconPolygon,
  IconMountain,
  IconPlayerStop,
} from '@tabler/icons-react';
import {
  CzmlDataSource,
  GeoJsonDataSource,
  KmlDataSource,
  type DataSource,
  type Viewer,
} from 'cesium';
import { PanelCard, PanelHeader } from '../PanelCard';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { flyToTileset } from '../../viewer/flyToTileset';
import { getAuthToken } from '../../features/auth/store';
import { noticeRefusal } from '../../lib/apiAuth';
import { useAppStore } from '../../store/app';
import {
  isCancelledJob,
  jobErrorText,
  isUnfinishedJob,
  newestAssetJob,
  readTilingWarning,
  type AssetJob,
} from '../../features/elements/assetJobs';
import { isConvertedFrom, type ConvertedFrom } from '../../features/elements/elementService';
import { isIfcFileName, useElementStore } from '../../features/elements/store';
import { loadedTileset, useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { useAgentLayerStore } from '../../store/agentLayers';
import { useOgcLayerStore } from '../../store/ogcLayers';
import { useOpenDocumentAssetStore } from '../../store/openDocumentAssets';
import {
  removeTerrainBundle,
  setTerrainBundle,
  showsTerrainBundle,
} from '../../features/terrain/bundles';
import { addOutlineLayer, startOutline } from '../../features/modelCuts/outline';
import { withTileKey } from '../../lib/tiletopiaAssets';
import { STORAGE_FULL, readUserStorage, storageRefusal, storageSize, type UserStorage } from '../../lib/userStorage';

// nginx /api/ is ptolemy; /tiles/ rewrites to tiletopia /api/
const API = '/tiles/v1';
const POLL_MS = 3000;
const JOB_HAS_ENDED = 409;
const FORMAT_GROUPS = [
  { kind: 'Point clouds and splats', extensions: ['las', 'laz', 'e57', 'ply', 'spz'] },
  {
    kind: 'Models',
    extensions: ['ifc', 'ifczip', 'rvt', 'nwc', 'nwd', 'dgn', 'gltf', 'glb', 'obj', 'fbx', 'dae', 'dxf', 'dwg', 'gml', 'landxml', 'xml'],
  },
  {
    kind: 'Vector files',
    extensions: ['geojson', 'json', 'topojson', 'gpkg', 'kml', 'kmz', 'czml'],
  },
  {
    kind: 'Elevation and images',
    extensions: [
      'tif', 'tiff', 'img', 'asc', 'hgt', 'dt0', 'dt1', 'dt2', 'jpg', 'jpeg', 'png', 'jp2', 'j2k',
    ],
  },
  { kind: 'Voxel grids', extensions: ['nc', 'nc4'] },
];
const ACCEPT = [...FORMAT_GROUPS.flatMap(({ extensions }) => extensions), 'zip']
  .map((extension) => `.${extension}`)
  .join(',');

type AssetStatus = 'uploading' | 'tiling' | 'ready' | 'error';

interface Asset {
  id: string;
  name: string;
  assetType: string;
  status: AssetStatus;
  sizeBytes: number;
  convertedFrom: ConvertedFrom | null;
  public: boolean;
  tileKey: string;
  jobId?: string;
  isCancelling?: boolean;
  isCancelled?: boolean;
  /** How far its tiling job has got, 0..1. Unset until the job reports. */
  tilingProgress?: number;
  tilingError?: string;
  tilingWarning?: string;
  tilingReportRead?: boolean;
}

function authHeaders(base: Record<string, string> = {}): Record<string, string> {
  const token = getAuthToken();
  return token ? { ...base, Authorization: `Bearer ${token}` } : base;
}

function parseAsset(raw: unknown): Asset | null {
  const a = raw as Record<string, unknown> | null;
  if (!a || typeof a.id !== 'string' || typeof a.tile_key !== 'string') return null;
  const status = a.status;
  return {
    id: a.id,
    name: typeof a.name === 'string' && a.name ? a.name : a.id,
    assetType: typeof a.asset_type === 'string' ? a.asset_type : 'unknown',
    status:
      status === 'uploading' || status === 'tiling' || status === 'ready' || status === 'error'
        ? status
        : 'error',
    sizeBytes: typeof a.size_bytes === 'number' ? a.size_bytes : 0,
    convertedFrom: isConvertedFrom(a.converted_from) ? a.converted_from : null,
    public: a.public === true,
    tileKey: a.tile_key,
  };
}

function assetTileUrl(asset: Asset, path: string): string {
  return withTileKey(`${API}/assets/${asset.id}/${path}`, asset.tileKey);
}

const imageryTileTemplate = (asset: Asset) => assetTileUrl(asset, 'imagery/{z}/{x}/{y}.png');

/** The tiling job an upload queued, absent for a type that tiles on demand. */
function jobIdOf(raw: unknown): string | null {
  const id = (raw as Record<string, unknown> | null)?.job_id;
  return typeof id === 'string' ? id : null;
}

/**
 * The job behind an asset this session did not upload, so a tiling row survives
 * a reload. No job is the normal answer for a type that tiles on demand.
 */
async function newestJobId(assetId: string): Promise<string | null> {
  const job = await newestAssetJob(assetId).catch(() => null);
  const id = job?.id;
  return typeof id === 'string' ? id : null;
}

/** A tiling job's progress, 0..1, or null when the server sent no number. */
function parseJobProgress(raw: unknown): number | null {
  const progress = (raw as Record<string, unknown> | null)?.progress;
  return typeof progress === 'number' && Number.isFinite(progress) ? progress : null;
}

function parsePhotoSetPresetNames(raw: unknown): string[] {
  const presets = (raw as Record<string, unknown> | null)?.presets;
  if (!Array.isArray(presets)) return [];
  return presets.flatMap((preset) => (typeof preset?.name === 'string' ? [preset.name] : []));
}

const fileExtension = (name: string) => name.toLowerCase().split('.').pop() ?? '';

function formatSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(0)} kB`;
  return `${bytes} B`;
}

function assetLayer(asset: Asset): Tiles3dLayer {
  return {
    id: asset.id,
    name: asset.name,
    url: assetTileUrl(asset, 'tileset.json'),
    visible: true,
  };
}

// the panel adds a layer under /tiles/v1, chat under an absolute url, and tiletopia's WMTS template names /api/v1
const isUrlOfAsset = (url: string, assetId: string) => url.includes(`/v1/assets/${assetId}/`);

function layersOfAsset<Layer extends { url: string }>(layers: Layer[], assetId: string): Layer[] {
  return layers.filter(({ url }) => isUrlOfAsset(url, assetId));
}

const tilingPercent = ({ tilingProgress = 0 }: Asset) => Math.round(tilingProgress * 100);

const isTiling = ({ status }: Asset) => status === 'uploading' || status === 'tiling';

const TILED_TYPES_WITH_NOTES = ['model', 'pointcloud'];

const isBuildingModel = ({ name, convertedFrom }: Asset) => convertedFrom !== null || isIfcFileName(name);

const wasCancelled = ({ status, isCancelled }: Asset) => status === 'error' && isCancelled === true;

const STATUS_COLOR: Record<AssetStatus, string> = {
  uploading: 'yellow',
  tiling: 'yellow',
  ready: 'green',
  error: 'red',
};

type DocumentLoader = (asset: Asset, viewer: Viewer) => Promise<DataSource>;

const DOCUMENT_LOADERS = new Map<string, DocumentLoader>([
  [
    'czml',
    // CzmlDataSource.load names an unnamed data source after the url's last segment, "czml" here
    (asset) => new CzmlDataSource(asset.name).load(assetTileUrl(asset, 'czml')),
  ],
  [
    'kml',
    (asset, { scene }) =>
      new KmlDataSource({ camera: scene.camera, canvas: scene.canvas }).load(
        assetTileUrl(asset, `documents/doc.${fileExtension(asset.name)}`),
        { clampToGround: true },
      ),
  ],
  [
    'geojson',
    (asset) =>
      new GeoJsonDataSource(asset.name).load(assetTileUrl(asset, 'documents/doc.geojson'), {
        clampToGround: true,
      }),
  ],
]);

function ImageryServiceUrls({ asset }: { asset: Asset }) {
  const services = [
    { label: 'WMTS capabilities', path: 'wmts/1.0.0/WMTSCapabilities.xml' },
    { label: 'TMS tile map', path: 'tms/tilemapresource.xml' },
    { label: 'TMS tiles', path: 'tms/{z}/{x}/{y}.png' },
  ].map(({ label, path }) => ({
    label,
    url: `${window.location.origin}${assetTileUrl(asset, `imagery/${path}`)}`,
  }));
  return (
    <Stack gap={2}>
      {services.map(({ label, url }) => (
        <Group key={label} gap={4} wrap="nowrap" align="flex-end">
          <TextInput size="xs" flex={1} label={label} value={url} readOnly />
          <CopyButton value={url}>
            {({ copied, copy }) => (
              <ActionIcon
                size="sm"
                variant="subtle"
                color={copied ? 'green' : 'violet'}
                title={`Copy ${label} URL of ${asset.name}`} aria-label={`Copy ${label} URL of ${asset.name}`}
                onClick={copy}
              >
                {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
              </ActionIcon>
            )}
          </CopyButton>
        </Group>
      ))}
    </Stack>
  );
}

type StepKind = 'model' | 'navisworks' | 'image' | 'drawing' | 'raster' | 'grid' | 'document';

interface PlacementStep {
  kind: StepKind;
  required: boolean;
}

const MODEL_NEEDS_PLACEMENT: PlacementStep = { kind: 'model', required: true };
// tiletopia falls back to an IFC file's IFCSITE coordinates
const MODEL_MAY_NAME_ITS_SITE: PlacementStep = { kind: 'model', required: false };
const NAVISWORKS_MAY_NAME_ITS_SITE: PlacementStep = { kind: 'navisworks', required: false };
// tiletopia refuses a JPEG or PNG with no world_file or bounds
const IMAGE_NEEDS_PLACEMENT: PlacementStep = { kind: 'image', required: true };
// tiletopia falls back to a JPEG 2000 file's GeoJP2 and GMLJP2 boxes
const IMAGE_MAY_HOLD_PLACEMENT: PlacementStep = { kind: 'image', required: false };

const DRAWING_NEEDS_PLACEMENT: PlacementStep = { kind: 'drawing', required: true };
const LAND_XML_MAY_NAME_ITS_CRS: PlacementStep = { kind: 'drawing', required: false };
const RASTER_MAY_BE_ELEVATION: PlacementStep = { kind: 'raster', required: false };
const GRID_MAY_NAME_ITS_PLACE: PlacementStep = { kind: 'grid', required: false };
const DOCUMENT_MAY_BE_HOSTED: PlacementStep = { kind: 'document', required: false };

const PLACEMENT_STEP_BY_EXTENSION = new Map<string, PlacementStep>([
  ['rvt', MODEL_NEEDS_PLACEMENT],
  ['nwc', NAVISWORKS_MAY_NAME_ITS_SITE],
  ['nwd', NAVISWORKS_MAY_NAME_ITS_SITE],
  ['gltf', MODEL_NEEDS_PLACEMENT],
  ['glb', MODEL_NEEDS_PLACEMENT],
  ['obj', MODEL_NEEDS_PLACEMENT],
  ['fbx', MODEL_NEEDS_PLACEMENT],
  ['dae', MODEL_NEEDS_PLACEMENT],
  ['spz', MODEL_NEEDS_PLACEMENT],
  ['dxf', DRAWING_NEEDS_PLACEMENT],
  ['dwg', DRAWING_NEEDS_PLACEMENT],
  ['dgn', DRAWING_NEEDS_PLACEMENT],
  ['gml', DRAWING_NEEDS_PLACEMENT],
  ['landxml', LAND_XML_MAY_NAME_ITS_CRS],
  ['xml', LAND_XML_MAY_NAME_ITS_CRS],
  ['ifc', MODEL_MAY_NAME_ITS_SITE],
  ['ifczip', MODEL_MAY_NAME_ITS_SITE],
  ['jpg', IMAGE_NEEDS_PLACEMENT],
  ['jpeg', IMAGE_NEEDS_PLACEMENT],
  ['png', IMAGE_NEEDS_PLACEMENT],
  ['jp2', IMAGE_MAY_HOLD_PLACEMENT],
  ['j2k', IMAGE_MAY_HOLD_PLACEMENT],
  ['asc', RASTER_MAY_BE_ELEVATION],
  ['img', RASTER_MAY_BE_ELEVATION],
  ['nc', GRID_MAY_NAME_ITS_PLACE],
  ['nc4', GRID_MAY_NAME_ITS_PLACE],
  ['geojson', DOCUMENT_MAY_BE_HOSTED],
  ['json', DOCUMENT_MAY_BE_HOSTED],
  ['topojson', DOCUMENT_MAY_BE_HOSTED],
  ['kml', DOCUMENT_MAY_BE_HOSTED],
  ['kmz', DOCUMENT_MAY_BE_HOSTED],
]);

const PLACEMENT_HINT = new Map<PlacementStep, string>([
  [MODEL_NEEDS_PLACEMENT, 'This file has no placement. Give the longitude and latitude to put it at.'],
  [MODEL_MAY_NAME_ITS_SITE, 'Leave these blank if the IFC file names its site coordinates.'],
  [
    NAVISWORKS_MAY_NAME_ITS_SITE,
    'Leave these blank if the file names its site and unit. A .nwc made from an IFC has no unit.',
  ],
  [IMAGE_NEEDS_PLACEMENT, 'This image has no placement. Give bounds or a world file, with a CRS.'],
  [
    IMAGE_MAY_HOLD_PLACEMENT,
    'Leave these blank if the file holds its placement in GeoJP2 or GMLJP2 boxes.',
  ],
  [
    DRAWING_NEEDS_PLACEMENT,
    'Give the CRS its coordinates are in, or the longitude and latitude to put it at.',
  ],
  [
    LAND_XML_MAY_NAME_ITS_CRS,
    'Leave these blank if the LandXML names its CRS. A project schedule goes in the Schedule tab of Model Elements.',
  ],
  [RASTER_MAY_BE_ELEVATION, 'One band is read as elevation. The CRS is needed if the file has none.'],
  [
    GRID_MAY_NAME_ITS_PLACE,
    'Leave these blank for all variables at the first time step. A grid in metres that names no CRS needs a place.',
  ],
  [
    DOCUMENT_MAY_BE_HOSTED,
    '3D Tiles suit many features. A hosted file is drawn as it is, with the styles of a KML.',
  ],
]);

// the $INSUNITS names tiletopia takes, without the ones no site plan is drawn in
const DRAWING_UNITS = [
  'millimetres', 'centimetres', 'metres', 'kilometres', 'inches', 'feet', 'us-survey-feet', 'yards', 'miles',
];
const NAVISWORKS_UNITS = ['millimetres', 'centimetres', 'metres', 'inches', 'feet', 'yards'];
const UNITS_BY_EXTENSION = new Map([
  ['dxf', DRAWING_UNITS],
  ['dwg', DRAWING_UNITS],
  ['nwc', NAVISWORKS_UNITS],
  ['nwd', NAVISWORKS_UNITS],
]);
const RASTER_USES = [
  { value: 'terrain', label: 'Elevation' },
  { value: 'imagery', label: 'Image' },
];

interface PlacementText {
  longitude: string;
  latitude: string;
  bounds: string;
  worldFile: string;
  crs: string;
  units: string | null;
  rasterUse: string | null;
  isHosted: boolean;
  variables: string;
  timeStep: string;
}

const EMPTY_PLACEMENT: PlacementText = {
  longitude: '',
  latitude: '',
  bounds: '',
  worldFile: '',
  crs: '',
  units: null,
  rasterUse: null,
  isHosted: false,
  variables: '',
  timeStep: '',
};

class PlacementError extends Error {}

const DECIMAL_NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;

const readNumber = (text: string) => (DECIMAL_NUMBER.test(text) ? Number(text) : NaN);

function modelPlacementFields(text: PlacementText, required: boolean): Record<string, string> {
  const longitude = text.longitude.trim();
  const latitude = text.latitude.trim();
  if (!required && !longitude && !latitude) return {};
  if (!(Math.abs(readNumber(longitude)) <= 180)) {
    throw new PlacementError('Longitude must be a number from -180 to 180.');
  }
  if (!(Math.abs(readNumber(latitude)) <= 90)) {
    throw new PlacementError('Latitude must be a number from -90 to 90.');
  }
  return { longitude, latitude };
}

function checkBounds(bounds: string): void {
  const values = bounds.split(',').map((part) => readNumber(part.trim()));
  const [west, south, east, north] = values;
  if (values.length !== 4 || !(west < east) || !(south < north)) {
    throw new PlacementError(
      'Bounds must be west,south,east,north in CRS units, with west below east and south below north.',
    );
  }
}

function checkWorldFile(worldFile: string): void {
  const values = worldFile
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map(readNumber);
  const [xScale, yRotation, xRotation, yScale] = values;
  if (values.length !== 6 || !values.every(Number.isFinite)) {
    throw new PlacementError('A world file must be 6 lines, each a number.');
  }
  if (xRotation !== 0 || yRotation !== 0) {
    throw new PlacementError('A rotated world file is refused, north must be up.');
  }
  if (!(xScale > 0) || !(yScale < 0)) {
    throw new PlacementError('A world file needs a positive x pixel size and a negative y one.');
  }
}

function checkCrs(crs: string): void {
  if (!/^(EPSG:)?\d+(\+\d+)?$/i.test(crs)) {
    throw new PlacementError('CRS must be an EPSG code such as EPSG:32632, or EPSG:25832+7837 with a height system.');
  }
}

function optionalCrsField(text: PlacementText): Record<string, string> {
  const crs = text.crs.trim();
  if (!crs) return {};
  checkCrs(crs);
  return { crs };
}

const unitsField = ({ units }: PlacementText): Record<string, string> => (units ? { units } : {});

function drawingFields(text: PlacementText, required: boolean): Record<string, string> {
  const crsField = optionalCrsField(text);
  const pointFields = modelPlacementFields(text, required && !crsField.crs);
  if (crsField.crs && pointFields.longitude) {
    throw new PlacementError('A CRS and a longitude and latitude both place the file, give one of them.');
  }
  return { ...crsField, ...pointFields, ...unitsField(text) };
}

function gridFields(text: PlacementText): Record<string, string> {
  const variables = text.variables.trim();
  const timeStep = text.timeStep.trim();
  if (timeStep && !/^\d+$/.test(timeStep)) {
    throw new PlacementError('The time step must be a whole number, counted from 0.');
  }
  return {
    ...optionalCrsField(text),
    ...modelPlacementFields(text, false),
    ...(variables ? { voxel_variables: variables } : {}),
    ...(timeStep ? { time_step: timeStep } : {}),
  };
}

function imagePlacementFields(text: PlacementText, required: boolean): Record<string, string> {
  const bounds = text.bounds.trim();
  const worldFile = text.worldFile.trim();
  const crs = text.crs.trim();
  if (!required && !bounds && !worldFile && !crs) return {};
  if (bounds && worldFile) {
    throw new PlacementError('Bounds and a world file both place the image, give one of them.');
  }
  if (required && !bounds && !worldFile) {
    throw new PlacementError('This image needs bounds or a world file.');
  }
  checkCrs(crs);
  if (bounds) checkBounds(bounds);
  if (worldFile) checkWorldFile(worldFile);
  return {
    crs,
    ...(bounds ? { bounds } : {}),
    ...(worldFile ? { world_file: worldFile } : {}),
  };
}

const HOSTED_TYPE_BY_EXTENSION = new Map([
  ['kml', 'kml'],
  ['kmz', 'kml'],
  ['geojson', 'geojson'],
  ['json', 'geojson'],
  ['topojson', 'geojson'],
]);

function documentFields({ isHosted }: PlacementText, extension: string): Record<string, string> {
  const hostedType = HOSTED_TYPE_BY_EXTENSION.get(extension);
  return isHosted && hostedType ? { asset_type: hostedType } : {};
}

function readUploadFields(
  { kind, required }: PlacementStep,
  text: PlacementText,
  extension: string,
): Record<string, string> {
  switch (kind) {
    case 'model':
      return modelPlacementFields(text, required);
    case 'navisworks':
      return { ...modelPlacementFields(text, required), ...unitsField(text) };
    case 'image':
      return imagePlacementFields(text, required);
    case 'drawing':
      return drawingFields(text, required);
    case 'raster':
      return { ...optionalCrsField(text), ...(text.rasterUse ? { asset_type: text.rasterUse } : {}) };
    case 'grid':
      return gridFields(text);
    case 'document':
      return documentFields(text, extension);
  }
}

const TAKES_POINT: StepKind[] = ['model', 'navisworks', 'drawing', 'grid'];
const TAKES_CRS: StepKind[] = ['image', 'drawing', 'raster', 'grid'];

function PlacementForm({
  file,
  step,
  onUpload,
  onCancel,
}: {
  file: File;
  step: PlacementStep;
  onUpload: (fields: Record<string, string>, idsFile?: File | null) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(EMPTY_PLACEMENT);
  const [idsFile, setIdsFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const extension = fileExtension(file.name);
  const unitChoices = UNITS_BY_EXTENSION.get(extension);
  const inputProps = (name: 'longitude' | 'latitude' | 'bounds' | 'worldFile' | 'crs' | 'variables' | 'timeStep') => ({
    size: 'xs',
    value: text[name],
    onChange: (event: { currentTarget: { value: string } }) =>
      setText({ ...text, [name]: event.currentTarget.value }),
  });
  const submit = () => {
    try {
      onUpload(readUploadFields(step, text, extension), idsFile);
    } catch (failure) {
      if (!(failure instanceof PlacementError)) throw failure;
      setProblem(failure.message);
    }
  };
  return (
    <Stack gap={4} mb="xs" data-testid="assets-placement">
      <Text size="xs" c="dimmed">
        {file.name}: {PLACEMENT_HINT.get(step)}
      </Text>
      {step.kind === 'document' && (
        <SegmentedControl
          size="xs"
          aria-label="How the file is served"
          data={[
            { value: 'tiles', label: '3D Tiles' },
            { value: 'hosted', label: 'File as it is' },
          ]}
          value={text.isHosted ? 'hosted' : 'tiles'}
          onChange={(use) => setText({ ...text, isHosted: use === 'hosted' })}
        />
      )}
      {step.kind === 'raster' && (
        <Select
          size="xs"
          label="Use as"
          placeholder="Decided by its bands"
          clearable
          data={RASTER_USES}
          value={text.rasterUse}
          onChange={(rasterUse) => setText({ ...text, rasterUse })}
        />
      )}
      {step.kind === 'grid' && (
        <>
          <TextInput label="Variables" placeholder="temperature, salinity" {...inputProps('variables')} />
          <TextInput label="Time step" placeholder="0" {...inputProps('timeStep')} />
        </>
      )}
      {TAKES_POINT.includes(step.kind) && (
        <Group gap={4} wrap="nowrap" grow>
          <TextInput label="Longitude" placeholder="12.35" {...inputProps('longitude')} />
          <TextInput label="Latitude" placeholder="45.45" {...inputProps('latitude')} />
        </Group>
      )}
      {step.kind === 'image' && (
        <>
          <TextInput
            label="Bounds"
            placeholder="west,south,east,north"
            {...inputProps('bounds')}
          />
          <Textarea label="World file" rows={3} {...inputProps('worldFile')} />
        </>
      )}
      {TAKES_CRS.includes(step.kind) && (
        <TextInput label="CRS" placeholder="EPSG:32632" {...inputProps('crs')} />
      )}
      {unitChoices && (
        <Select
          size="xs"
          label="Units"
          placeholder="As the file says"
          clearable
          data={unitChoices}
          value={text.units}
          onChange={(units) => setText({ ...text, units })}
        />
      )}
      {isIfcFileName(file.name) && (
        <FileButton onChange={setIdsFile} accept=".ids">
          {(props) => (
            <Button {...props} size="compact-xs" variant="default" data-testid="assets-ids-file">
              {idsFile ? idsFile.name : 'IDS file'}
            </Button>
          )}
        </FileButton>
      )}
      {problem && (
        <Text size="xs" c="red" data-testid="assets-placement-error">
          {problem}
        </Text>
      )}
      <Group gap={4} wrap="nowrap">
        <Button size="compact-xs" color="violet" onClick={submit}>
          Upload file
        </Button>
        <Button size="compact-xs" variant="default" onClick={onCancel}>
          Cancel
        </Button>
      </Group>
    </Stack>
  );
}

const GLOBE_POLL_MS = 100;
const LONGEST_GLOBE_START_MS = 30_000;

async function showCesiumGlobe(): Promise<Viewer> {
  const { setRenderer, setActiveTab } = useAppStore.getState();
  setRenderer('cesium');
  setActiveTab('globe');
  for (let waited = 0; waited < LONGEST_GLOBE_START_MS; waited += GLOBE_POLL_MS) {
    const globe = getActiveCesiumViewer();
    if (globe) return globe;
    await new Promise((resolve) => setTimeout(resolve, GLOBE_POLL_MS));
  }
  throw new Error('The globe did not start. Pick Cesium under Basemap & renderer.');
}

export function AssetsPanel({ onClose }: { onClose: () => void }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [storage, setStorage] = useState<UserStorage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [replacingKeyId, setReplacingKeyId] = useState<string | null>(null);
  const [serviceUrlsAssetId, setServiceUrlsAssetId] = useState<string | null>(null);
  const [openingDocumentId, setOpeningDocumentId] = useState<string | null>(null);
  const [outlinedId, setOutlinedId] = useState<string | null>(null);
  const [pendingZip, setPendingZip] = useState<File | null>(null);
  const [zipHoldsPhotos, setZipHoldsPhotos] = useState(false);
  const [photoSetPresetNames, setPhotoSetPresetNames] = useState<string[]>([]);
  const [photoSetPresetName, setPhotoSetPresetName] = useState<string | null>(null);
  const [nodeOdmMissing, setNodeOdmMissing] = useState(false);
  const [pendingPlacement, setPendingPlacement] = useState<{
    file: File;
    step: PlacementStep;
  } | null>(null);
  const resetFileInput = useRef<() => void>(null);
  const added = useTiles3dLayerStore((s) => s.layers);
  const ogcLayers = useOgcLayerStore((s) => s.layers);
  const openDocumentAssets = useOpenDocumentAssetStore((s) => s.openAssets);

  const timers = useRef(new Map<string, ReturnType<typeof setInterval>>());
  const renderer = useAppStore((s) => s.renderer);
  const [viewer, setViewer] = useState<Viewer | null>(null);

  useEffect(() => {
    setViewer(getActiveCesiumViewer());
    if (renderer !== 'cesium') return;
    const timer = setInterval(() => {
      const v = getActiveCesiumViewer();
      if (v) {
        setViewer(v);
        clearInterval(timer);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [renderer]);

  const rereadStorage = useCallback(async () => setStorage(await readUserStorage()), []);

  const poll = useCallback(({ id, name }: Asset, uploadJobId: string | null = null) => {
    if (timers.current.has(id)) return;
    let jobId = uploadJobId;
    let jobLookedUp = uploadJobId !== null;
    const stop = () => {
      const t = timers.current.get(id);
      if (t) clearInterval(t);
      timers.current.delete(id);
      void rereadStorage();
    };
    // tiletopia answers another owner's asset or job with the 404 of a missing one
    const stopOnRefusal = (status: number) => {
      stop();
      setError(
        `${name} stopped updating: the asset service answered HTTP ${status}. A 404 means it was deleted or belongs to another user.`,
      );
    };
    const readJob = async (): Promise<AssetJob | null> => {
      const res = await fetch(`${API}/jobs/${jobId}`, { headers: authHeaders() }).catch(
        () => null,
      );
      if (res) noticeRefusal(res.status);
      if (res?.status === 404) stopOnRefusal(res.status);
      if (!res?.ok || !jobId) return null;
      const currentJobId = jobId;
      const job: AssetJob | null = await res.json().catch(() => null);
      const progress = parseJobProgress(job);
      const tilingError = jobErrorText(job);
      setAssets((prev) =>
        prev.map((a) =>
          a.id === id
            ? {
                ...a,
                tilingProgress: progress ?? a.tilingProgress,
                tilingError: tilingError ?? a.tilingError,
                jobId: currentJobId,
                isCancelled: isCancelledJob(job),
              }
            : a,
        ),
      );
      return job;
    };
    const tick = async () => {
      const res = await fetch(`${API}/assets/${id}`, { headers: authHeaders() }).catch(() => null);
      if (res) noticeRefusal(res.status);
      // photo set jobs run for hours and outlast network drops and nginx 502s
      if (!res || res.status >= 500) return;
      if (!res.ok) {
        stopOnRefusal(res.status);
        return;
      }
      const asset = parseAsset(await res.json().catch(() => null));
      if (!asset) {
        stop();
        return;
      }
      // spread over the previous row: the asset endpoint knows nothing of the
      // job, so a plain replace would drop the progress read from it
      setAssets((prev) => prev.map((a) => (a.id === asset.id ? { ...a, ...asset } : a)));
      const isUploadWithNotes = uploadJobId !== null && TILED_TYPES_WITH_NOTES.includes(asset.assetType);
      if (asset.status === 'ready' && !isUploadWithNotes) {
        stop();
        return;
      }
      if (!jobLookedUp) {
        jobLookedUp = true;
        jobId = await newestJobId(id);
      }
      const job = jobId ? await readJob() : null;
      const jobText = jobErrorText(job);
      // tiletopia marks the asset as error before it writes the job's error
      if (asset.status === 'error' && (!jobId || jobText)) stop();
      // tiletopia marks the asset as ready before it writes the job's notes
      if (asset.status === 'ready' && job && !isUnfinishedJob(job)) {
        stop();
        setAssets((prev) => prev.map((a) => (a.id === id ? { ...a, tilingWarning: jobText ?? undefined } : a)));
      }
    };
    timers.current.set(
      id,
      setInterval(() => void tick(), POLL_MS),
    );
  }, [rereadStorage]);

  const refresh = useCallback(async () => {
    // without a token every call can only answer 401, so we never send one
    if (!getAuthToken()) {
      setNeedsSignIn(true);
      setAssets([]);
      return;
    }
    setNeedsSignIn(false);
    setLoading(true);
    setError(null);
    const res = await fetch(`${API}/assets`, { headers: authHeaders() }).catch(() => null);
    setLoading(false);
    if (res) noticeRefusal(res.status);
    if (!res) {
      setError('The asset service is unreachable.');
      return;
    }
    if (res.status === 401) {
      setNeedsSignIn(true);
      return;
    }
    if (!res.ok) {
      setError(`Asset list failed with HTTP ${res.status}`);
      return;
    }
    const body = await res.json().catch(() => null);
    const list = (Array.isArray(body) ? body : []).flatMap((raw) => {
      const a = parseAsset(raw);
      return a ? [a] : [];
    });
    setAssets(list);
    void rereadStorage();
    for (const a of list) {
      if (a.status !== 'ready') poll(a);
    }
  }, [poll, rereadStorage]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const running = timers.current;
    return () => {
      for (const t of running.values()) clearInterval(t);
      running.clear();
    };
  }, []);

  const upload = (file: File, uploadFields: Record<string, string> = {}, idsFile?: File | null) => {
    setError(null);
    setUploadPct(0);
    const form = new FormData();
    form.append('name', file.name);
    for (const [name, value] of Object.entries(uploadFields)) form.append(name, value);
    if (idsFile) form.append('ids', idsFile);
    form.append('file', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API}/assets`);
    const token = getAuthToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setUploadPct(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      setUploadPct(null);
      noticeRefusal(xhr.status);
      if (xhr.status === 401) {
        setNeedsSignIn(true);
        return;
      }
      if ((xhr.status === 400 || xhr.status === STORAGE_FULL) && xhr.responseText) {
        setError(xhr.responseText);
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        setError(`Upload failed with HTTP ${xhr.status}`);
        return;
      }
      let asset: Asset | null = null;
      let jobId: string | null = null;
      try {
        const body: unknown = JSON.parse(xhr.responseText);
        asset = parseAsset(body);
        jobId = jobIdOf(body);
      } catch {
        asset = null;
      }
      if (!asset) {
        setError('The server returned an asset we could not read.');
        return;
      }
      const created = { ...asset, ...(jobId ? { jobId } : {}) };
      setAssets((prev) => [...prev.filter((a) => a.id !== created.id), created]);
      void rereadStorage();
      if (created.status !== 'ready' && created.status !== 'error') poll(created, jobId);
    };
    xhr.onerror = () => {
      setUploadPct(null);
      void storageRefusal(file.size).then((refusal) =>
        setError(refusal ?? 'Upload failed. The asset service is unreachable.'),
      );
    };
    xhr.send(form);
  };

  const loadPhotoSetPresetNames = async () => {
    const res = await fetch(`${API}/photogrammetry/presets`, { headers: authHeaders() }).catch(
      () => null,
    );
    if (res) noticeRefusal(res.status);
    if (!res?.ok) return;
    const body: unknown = await res.json().catch(() => null);
    setPhotoSetPresetNames(parsePhotoSetPresetNames(body));
    setNodeOdmMissing((body as Record<string, unknown> | null)?.configured === false);
  };

  const chooseFile = (file: File | null) => {
    // browsers fire no change event when the file already in the input is picked again
    resetFileInput.current?.();
    if (!file) return;
    setPendingZip(null);
    setPendingPlacement(null);
    if (file.name.toLowerCase().endsWith('.zip')) {
      setError(null);
      setPendingZip(file);
      setZipHoldsPhotos(false);
      void loadPhotoSetPresetNames();
      return;
    }
    const step = PLACEMENT_STEP_BY_EXTENSION.get(fileExtension(file.name));
    if (step) {
      setError(null);
      setPendingPlacement({ file, step });
      return;
    }
    upload(file);
  };

  const changeTileAccess = async (
    asset: Asset,
    path: string,
    request: RequestInit,
  ): Promise<Asset | null> => {
    setError(null);
    const res = await fetch(`${API}/assets/${asset.id}${path}`, {
      ...request,
      headers: authHeaders({ 'Content-Type': 'application/json' }),
    }).catch(() => null);
    if (res) noticeRefusal(res.status);
    if (!res?.ok) {
      setError(
        res
          ? `Changing who can read ${asset.name} failed with HTTP ${res.status}`
          : 'The asset service is unreachable.',
      );
      return null;
    }
    const changed = parseAsset(await res.json());
    if (!changed) throw new Error(`the asset service answered no asset for ${asset.name}`);
    setAssets((prev) => prev.map((a) => (a.id === changed.id ? { ...a, ...changed } : a)));
    return changed;
  };

  const cancelTiling = async (asset: Asset) => {
    const setCancelling = (isCancelling: boolean) =>
      setAssets((prev) => prev.map((a) => (a.id === asset.id ? { ...a, isCancelling } : a)));
    setError(null);
    setCancelling(true);
    const res = await fetch(`${API}/jobs/${asset.jobId}/cancel`, {
      method: 'POST',
      headers: authHeaders(),
    }).catch(() => null);
    if (res) noticeRefusal(res.status);
    // the next poll reads how a job that had already ended turned out
    if (res?.ok || res?.status === JOB_HAS_ENDED) return;
    setCancelling(false);
    setError(
      res
        ? `Cancelling ${asset.name} failed with HTTP ${res.status}`
        : 'The asset service is unreachable.',
    );
  };

  const setPublic = (asset: Asset, isPublic: boolean) =>
    changeTileAccess(asset, '', { method: 'PATCH', body: JSON.stringify({ public: isPublic }) });

  const replaceKey = async (asset: Asset) => {
    setReplacingKeyId(null);
    const changed = await changeTileAccess(asset, '/tile-key', { method: 'POST' });
    if (!changed) return;
    const services = useOgcLayerStore.getState();
    for (const layer of layersOfAsset(services.layers, asset.id)) {
      services.putLayer({ ...layer, url: withTileKey(layer.url, changed.tileKey) });
    }
    const results = useAgentLayerStore.getState();
    for (const { id, resultUrl: url } of results.layers) {
      if (url && isUrlOfAsset(url, asset.id)) results.setResultUrl(id, withTileKey(url, changed.tileKey));
    }
    const models = useTiles3dLayerStore.getState();
    for (const layer of layersOfAsset(models.layers, asset.id)) {
      models.putLayer({ ...layer, url: withTileKey(layer.url, changed.tileKey) });
    }
    if (viewer && showsTerrainBundle(viewer, asset.id)) await setTerrain(changed);
  };

  const remove = async (id: string) => {
    setConfirmId(null);
    setError(null);
    const res = await fetch(`${API}/assets/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    }).catch(() => null);
    if (res) noticeRefusal(res.status);
    if (!res?.ok) {
      setError(res ? `Delete failed with HTTP ${res.status}` : 'The asset service is unreachable.');
      return;
    }
    const t = timers.current.get(id);
    if (t) clearInterval(t);
    timers.current.delete(id);
    setAssets((prev) => prev.filter((a) => a.id !== id));
    void rereadStorage();
    useOpenDocumentAssetStore.getState().closeAsset(id);
    const services = useOgcLayerStore.getState();
    for (const layer of layersOfAsset(services.layers, id)) services.removeLayer(layer.id);
    const models = useTiles3dLayerStore.getState();
    for (const layer of layersOfAsset(models.layers, id)) models.removeLayer(layer.id);
    if (viewer) removeTerrainBundle(viewer, id);
  };

  // the layer is what draws the model, on this globe and on every member's of a
  // live map. the url carries the asset's key, so no token here
  const addToGlobe = async (asset: Asset) => {
    setError(null);
    useTiles3dLayerStore.getState().putLayer(assetLayer(asset));
    try {
      const globe = await showCesiumGlobe();
      const tileset = await loadedTileset(asset.id);
      if (!tileset) throw new Error(`${asset.name} failed to load. Its layer row says why.`);
      await flyToTileset(globe, tileset);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };

  const readTilingReport = async (asset: Asset) => {
    setError(null);
    try {
      const tilingWarning = (await readTilingWarning(asset.id)) ?? undefined;
      setAssets((prev) =>
        prev.map((a) => (a.id === asset.id ? { ...a, tilingWarning, tilingReportRead: true } : a)),
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };

  const openElements = (asset: Asset) => {
    if (!added.some((layer) => layer.id === asset.id)) void addToGlobe(asset);
    useElementStore.getState().openModel(assetLayer(asset));
    useAppStore.getState().setActivePanel('modelElements');
  };

  const setTerrain = async (asset: Asset) => {
    setError(null);
    try {
      // tiletopia writes a DEM upload's terrain bundle under the asset id
      await setTerrainBundle(await showCesiumGlobe(), asset.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };

  const addOutline = async (asset: Asset) => {
    setError(null);
    setOutlinedId(asset.id);
    try {
      const outlineNumber = await startOutline(asset.id);
      await refresh();
      await addOutlineLayer(outlineNumber, asset.name);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setOutlinedId(null);
    }
  };

  const openDocument = async (asset: Asset, load: DocumentLoader) => {
    setError(null);
    setOpeningDocumentId(asset.id);
    try {
      const globe = await showCesiumGlobe();
      const dataSource = await load(asset, globe);
      await globe.dataSources.add(dataSource);
      useOpenDocumentAssetStore.getState().putOpenAsset(asset.id, { viewer: globe, dataSource });
      await globe.flyTo(dataSource);
    } catch (failure) {
      // cesium's rejections carry the inner error on later lines, often as a bare "undefined"
      const message = (failure instanceof Error ? failure.message : String(failure)).split('\n')[0];
      setError(`${asset.name} did not load: ${message}`);
    } finally {
      setOpeningDocumentId(null);
    }
  };

  const addAction = (asset: Asset) => {
    const notReady = asset.status !== 'ready';
    const loadDocument = DOCUMENT_LOADERS.get(asset.assetType);
    if (loadDocument) {
      if (openDocumentAssets[asset.id]?.viewer === viewer) {
        return {
          label: `Remove ${asset.name} from globe`,
          icon: <IconWorldOff size={14} />,
          disabled: false,
          run: () => useOpenDocumentAssetStore.getState().closeAsset(asset.id),
        };
      }
      return {
        label: `Add ${asset.name} to globe`,
        icon: <IconWorldUpload size={14} />,
        disabled: notReady || openingDocumentId === asset.id,
        run: () => void openDocument(asset, loadDocument),
      };
    }
    if (asset.assetType === 'imagery') {
      const template = imageryTileTemplate(asset);
      return {
        label: `Add ${asset.name} as a map layer`,
        icon: <IconPhoto size={14} />,
        disabled: notReady || ogcLayers.some((layer) => layer.url === template),
        run: () => {
          useOgcLayerStore.getState().addXyzLayer(asset.name, template);
        },
      };
    }
    if (asset.assetType === 'terrain') {
      return {
        label: `Use ${asset.name} as globe terrain`,
        icon: <IconMountain size={14} />,
        disabled: notReady,
        run: () => void setTerrain(asset),
      };
    }
    return {
      label: `Add ${asset.name} to globe`,
      icon: <IconWorldUpload size={14} />,
      disabled: notReady || added.some((layer) => layer.id === asset.id),
      run: () => void addToGlobe(asset),
    };
  };

  const addButton = (asset: Asset) => {
    const action = addAction(asset);
    return (
      <ActionIcon
        size="sm"
        variant="subtle"
        color="violet"
        title={action.label} aria-label={action.label}
        disabled={action.disabled}
        onClick={action.run}
      >
        {action.icon}
      </ActionIcon>
    );
  };

  return (
    <PanelCard width={320} maxHeight="60vh">
      <PanelHeader
        icon={<IconPackage size={16} />}
        title="Assets"
        onClose={onClose}
        badge={
          <Badge size="xs" variant="light" color="violet">
            {assets.length}
          </Badge>
        }
        actions={
          <ActionIcon
            size="sm"
            variant="subtle"
            color="gray"
            title="Refresh assets" aria-label="Refresh assets"
            loading={loading}
            onClick={() => void refresh()}
          >
            <IconRefresh size={14} />
          </ActionIcon>
        }
      />

      {needsSignIn ? (
        <Text size="xs" c="dimmed" py="lg" ta="center" data-testid="assets-signin">
          Sign in to browse and upload assets.
        </Text>
      ) : (
        <>
          <FileButton onChange={chooseFile} accept={ACCEPT} resetRef={resetFileInput}>
            {(props) => (
              <Button
                size="xs"
                variant="subtle"
                color="violet"
                leftSection={<IconUpload size={14} />}
                mb="xs"
                fullWidth
                loading={uploadPct !== null}
                {...props}
              >
                Upload and tile
              </Button>
            )}
          </FileButton>
          <Accordion variant="default" mb="xs" styles={{ control: { padding: 0 }, content: { padding: 0 }, label: { padding: 4 }, chevron: { color: 'var(--mantine-color-dark-2)' } }}>
            <Accordion.Item value="formats" style={{ border: 0 }}>
              <Accordion.Control>
                <Text size="xs" c="dimmed">
                  File formats
                </Text>
              </Accordion.Control>
              <Accordion.Panel>
                {FORMAT_GROUPS.map(({ kind, extensions }) => (
                  <Text key={kind} size="xs" c="dimmed">
                    {kind}: {extensions.join(', ')}
                  </Text>
                ))}
                <Text size="xs" c="dimmed">
                  Zip: shapefiles, file geodatabases, a .flt with its .hdr, or photos
                </Text>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>

          {storage && (
            <Stack gap={2} mb="xs" data-testid="assets-storage">
              <Text size="xs" c="dimmed">
                {storageSize(storage.usedBytes)} of {storageSize(storage.limitBytes)} used
              </Text>
              <Progress
                size="xs"
                color={storage.usedBytes >= storage.limitBytes ? 'red' : 'violet'}
                value={Math.min(100, (storage.usedBytes / storage.limitBytes) * 100)}
                aria-label="Used storage"
              />
            </Stack>
          )}

          {pendingZip && (
            <Stack gap={4} mb="xs" data-testid="assets-zip">
              <SegmentedControl
                size="xs"
                aria-label="What the zip holds"
                data={[
                  { value: 'data', label: 'Map data' },
                  { value: 'photos', label: 'Photos' },
                ]}
                value={zipHoldsPhotos ? 'photos' : 'data'}
                onChange={(contents) => setZipHoldsPhotos(contents === 'photos')}
              />
              {zipHoldsPhotos ? (
                <Stack gap={4} data-testid="assets-photo-set">
                  <Text size="xs" c="dimmed">
                    {pendingZip.name} uploads as a photo set: a .zip of .jpg or .jpeg photos with
                    EXIF GPS. Its reconstruction can run for hours.
                  </Text>
                  {nodeOdmMissing && (
                    <Text size="xs" c="red" data-testid="assets-photo-set-refused">
                      This server cannot reconstruct a photo set: TILETOPIA_NODEODM_URL is not set on
                      tiletopia.
                    </Text>
                  )}
                  {photoSetPresetNames.length > 0 && !nodeOdmMissing && (
                    <Select
                      size="xs"
                      label="Preset"
                      placeholder="default"
                      data={photoSetPresetNames}
                      value={photoSetPresetName}
                      onChange={setPhotoSetPresetName}
                    />
                  )}
                </Stack>
              ) : (
                <Text size="xs" c="dimmed">
                  {pendingZip.name} holds shapefiles or file geodatabases, or one .asc, .flt or .img
                  raster, each with all of its files.
                </Text>
              )}
              <Group gap={4} wrap="nowrap">
                {!(zipHoldsPhotos && nodeOdmMissing) && (
                  <Button
                    size="compact-xs"
                    color="violet"
                    onClick={() => {
                      upload(
                        pendingZip,
                        zipHoldsPhotos && photoSetPresetName
                          ? { photogrammetry_preset: photoSetPresetName }
                          : {},
                      );
                      setPendingZip(null);
                    }}
                  >
                    {zipHoldsPhotos ? 'Upload photo set' : 'Upload zip'}
                  </Button>
                )}
                <Button size="compact-xs" variant="default" onClick={() => setPendingZip(null)}>
                  Cancel
                </Button>
              </Group>
            </Stack>
          )}

          {pendingPlacement && (
            <PlacementForm
              key={`${pendingPlacement.file.name}-${pendingPlacement.file.lastModified}`}
              file={pendingPlacement.file}
              step={pendingPlacement.step}
              onUpload={(fields, idsFile) => {
                upload(pendingPlacement.file, fields, idsFile);
                setPendingPlacement(null);
              }}
              onCancel={() => setPendingPlacement(null)}
            />
          )}

          {uploadPct !== null && (
            <Progress
              size="xs"
              mb="xs"
              color="violet"
              value={uploadPct}
              data-testid="assets-upload-progress"
            />
          )}

          {error && (
            <Text size="xs" c="red" mb="xs" data-testid="assets-error">
              {error}
            </Text>
          )}

          <ScrollArea flex={1}>
            <Stack gap={4}>
              {assets.length === 0 ? (
                <Text size="xs" c="dimmed" ta="center" py="xl">
                  No assets. Upload a file to get started.
                </Text>
              ) : (
                assets.map((asset) => (
                  <Group
                    key={asset.id}
                    justify="space-between"
                    wrap="nowrap"
                    p="xs"
                    data-testid={`assets-row-${asset.id}`}
                    style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }}
                  >
                    <Stack gap={2} flex={1} style={{ minWidth: 0 }}>
                      <Text size="xs" c="white" fw={500} truncate>
                        {asset.name}
                      </Text>
                      <Group gap={4}>
                        <Badge size="xs" variant="light">
                          {asset.assetType}
                        </Badge>
                        <Badge
                          size="xs"
                          variant="light"
                          color={wasCancelled(asset) ? 'gray' : STATUS_COLOR[asset.status]}
                        >
                          {wasCancelled(asset) ? 'cancelled' : asset.status}
                        </Badge>
                        {asset.public && (
                          <Badge size="xs" variant="light" color="orange">
                            public
                          </Badge>
                        )}
                        <Text size="xs" c="dimmed">
                          {formatSize(asset.sizeBytes)}
                        </Text>
                      </Group>
                      {isTiling(asset) && (asset.tilingProgress !== undefined || asset.isCancelling) && (
                        <Group gap={4} wrap="nowrap">
                          <Progress
                            size="xs"
                            flex={1}
                            color="violet"
                            value={tilingPercent(asset)}
                            aria-label={`Tiling ${asset.name}`}
                            data-testid={`assets-tiling-${asset.id}`}
                          />
                          <Text size="xs" c="dimmed">
                            {asset.isCancelling
                              ? 'Cancelling'
                              : `${tilingPercent(asset)}%`}
                          </Text>
                        </Group>
                      )}
                      {asset.status === 'error' && !asset.isCancelled && asset.tilingError && (
                        <Text
                          size="xs"
                          c="red"
                          lineClamp={4}
                          title={asset.tilingError}
                          data-testid={`assets-tiling-error-${asset.id}`}
                        >
                          {asset.tilingError}
                        </Text>
                      )}
                      {asset.status === 'ready' && asset.tilingWarning && (
                        <Group gap={4} wrap="nowrap" align="flex-start">
                          <IconAlertTriangle size={12} color="var(--mantine-color-yellow-5)" style={{ flexShrink: 0 }} />
                          <Text
                            size="xs"
                            c="yellow"
                            lineClamp={10}
                            title={asset.tilingWarning}
                            data-testid={`assets-tiling-warning-${asset.id}`}
                          >
                            {asset.tilingWarning}
                          </Text>
                        </Group>
                      )}
                      {asset.status === 'ready' && asset.tilingReportRead && !asset.tilingWarning && (
                        <Text size="xs" c="dimmed" data-testid={`assets-tiling-clean-${asset.id}`}>
                          Its tiling job reported nothing lost.
                        </Text>
                      )}
                      {serviceUrlsAssetId === asset.id && <ImageryServiceUrls asset={asset} />}
                      {replacingKeyId === asset.id && (
                        <Stack gap={4} data-testid={`assets-replace-key-${asset.id}`}>
                          <Text size="xs" c="yellow">
                            Every link to this asset stops working. Maps already shared or saved
                            with it no longer show it, until you add it to them again.
                          </Text>
                          <Group gap={4} wrap="nowrap">
                            <Button
                              size="compact-xs"
                              color="red"
                              onClick={() => void replaceKey(asset)}
                            >
                              Replace key
                            </Button>
                            <Button
                              size="compact-xs"
                              variant="default"
                              onClick={() => setReplacingKeyId(null)}
                            >
                              Cancel
                            </Button>
                          </Group>
                        </Stack>
                      )}
                    </Stack>
                    {confirmId === asset.id ? (
                      <Group gap={4} wrap="nowrap">
                        <Button
                          size="compact-xs"
                          color="red"
                          onClick={() => void remove(asset.id)}
                        >
                          Delete
                        </Button>
                        <Button
                          size="compact-xs"
                          variant="default"
                          onClick={() => setConfirmId(null)}
                        >
                          Cancel
                        </Button>
                      </Group>
                    ) : (
                      <Group gap={4} wrap="nowrap">
                        {asset.assetType === 'imagery' && asset.status === 'ready' && (
                          <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="violet"
                            title={`Service URLs of ${asset.name}`} aria-label={`Service URLs of ${asset.name}`}
                            aria-expanded={serviceUrlsAssetId === asset.id}
                            onClick={() =>
                              setServiceUrlsAssetId((shown) =>
                                shown === asset.id ? null : asset.id,
                              )
                            }
                          >
                            <IconLink size={14} />
                          </ActionIcon>
                        )}
                        {asset.status === 'ready' && TILED_TYPES_WITH_NOTES.includes(asset.assetType) && (
                          <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="violet"
                            title={`Tiling report of ${asset.name}`} aria-label={`Tiling report of ${asset.name}`}
                            onClick={() => void readTilingReport(asset)}
                          >
                            <IconReportAnalytics size={14} />
                          </ActionIcon>
                        )}
                        {asset.status === 'ready' && TILED_TYPES_WITH_NOTES.includes(asset.assetType) && (
                          <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="violet"
                            title={`Add the outline of ${asset.name} on the ground as a layer`} aria-label={`Add the outline of ${asset.name} on the ground as a layer`}
                            loading={outlinedId === asset.id}
                            disabled={outlinedId !== null}
                            onClick={() => void addOutline(asset)}
                          >
                            <IconPolygon size={14} />
                          </ActionIcon>
                        )}
                        {asset.status === 'ready' && isBuildingModel(asset) && (
                          <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="violet"
                            title={`Elements of ${asset.name}`} aria-label={`Elements of ${asset.name}`}
                            onClick={() => openElements(asset)}
                          >
                            <IconHierarchy2 size={14} />
                          </ActionIcon>
                        )}
                        {asset.jobId !== undefined && isTiling(asset) && (
                          <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="red"
                            title={`Cancel tiling ${asset.name}`} aria-label={`Cancel tiling ${asset.name}`}
                            disabled={asset.isCancelling}
                            onClick={() => void cancelTiling(asset)}
                          >
                            <IconPlayerStop size={14} />
                          </ActionIcon>
                        )}
                        {addButton(asset)}
                        <ActionIcon
                          size="sm"
                          variant="subtle"
                          color={asset.public ? 'orange' : 'gray'}
                          title={
                            asset.public
                              ? `Make ${asset.name} private: only you and people with its link can read it`
                              : `Make ${asset.name} public: anyone who knows its id can read it`
                          }
                          aria-label={`Make ${asset.name} ${asset.public ? 'private' : 'public'}`}
                          onClick={() => void setPublic(asset, !asset.public)}
                        >
                          {asset.public ? <IconLockOpen size={14} /> : <IconLock size={14} />}
                        </ActionIcon>
                        <ActionIcon
                          size="sm"
                          variant="subtle"
                          color="gray"
                          title={`Replace the key of ${asset.name}: breaks existing shared maps`}
                          aria-label={`Replace the key of ${asset.name}`}
                          onClick={() => setReplacingKeyId(asset.id)}
                        >
                          <IconKey size={14} />
                        </ActionIcon>
                        <ActionIcon
                          size="sm"
                          variant="subtle"
                          color="red"
                          title={`Delete ${asset.name}`} aria-label={`Delete ${asset.name}`}
                          onClick={() => setConfirmId(asset.id)}
                        >
                          <IconTrash size={14} />
                        </ActionIcon>
                      </Group>
                    )}
                  </Group>
                ))
              )}
            </Stack>
          </ScrollArea>
        </>
      )}
    </PanelCard>
  );
}
