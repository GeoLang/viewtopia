import { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Box,
  Button,
  Center,
  Divider,
  FileButton,
  Group,
  Paper,
  Progress,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconDownload, IconFolderOpen, IconHome, IconMapPin, IconUpload, IconX } from '@tabler/icons-react';
import { Cesium3DTileStyle } from 'cesium';
import { saveDownloadedFile } from '../features/coordination/api';
import { BASEMAP_TILES } from '../hooks/basemapTiles';
import { useWindowFileDrop } from '../hooks/useWindowFileDrop';
import { ColorLegend } from './ColorLegend';
import { METRES_PER_FOOT, distanceBetween, unitName } from './lengths';
import { PlacePanel } from './PlacePanel';
import { DistanceDetails, PointDetails } from './Readout';
import { type ColorMode, colorStyle } from './scanColors';
import { type DrawnTileset, OutOfMemory, ScanReader, drawnTileset } from './scanReader';
import { type Background, type MapPlace, ScanViewer } from './scanViewer';
import { SlicePanel } from './SlicePanel';
import { tilesetZip } from './tilesetZip';
import type { Placement, PointReadout, ProjectionChoice, ScanAnswers, ScanSlice, ScanSummary } from './worker';

const SOURCE_URL = 'https://github.com/GeoLang/viewtopia';
const MAP_CREDIT_URLS = { osm: 'https://www.openstreetmap.org/copyright', satellite: 'https://www.esri.com' };
const MOST_POINTS = 100_000_000;
const MOST_POINTS_ON_A_PHONE = 20_000_000;
const FEWEST_POINTS_TRIED = 5_000_000;
const PHONE_SCREEN_PIXELS = 600;

const MOST_CHOICES = 5;
const FIRST_SLICE_WIDTH_METRES = 1;

type Tool = 'point' | 'distance' | 'slice';
const TOOL_HINTS: Record<Tool, string> = {
  point: 'Click a point of the scan.',
  distance: 'Click two points of the scan.',
  slice: 'Click two points of the scan to see the slice between them from the side.',
};

type AssumedUnit = 'm' | 'ft';

interface OpenScan {
  kind: 'open';
  name: string;
  reader: ScanReader;
  summary: ScanSummary;
  onEarth: boolean;
  content: ScanAnswers['place'];
  drawn: DrawnTileset;
}

type PageState =
  | { kind: 'start'; failure: string | null }
  | { kind: 'reading'; name: string; step: string; fractionRead: number | null }
  | OpenScan;

const failureText = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

const isPhone = navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < PHONE_SCREEN_PIXELS;

function thinningNote({ onePointIn, pointsInFiles, filesLeftOut, coordinateSystemProblem }: ScanSummary): string | null {
  const notes: string[] = [];
  if (onePointIn > 1) {
    const millions = Math.round(pointsInFiles / 1e6);
    notes.push(`This is 1 in every ${onePointIn} of the scan's ${millions} million points.`);
  }
  if (filesLeftOut.length > 0) {
    notes.push(`Left out, in another coordinate system than the first file: ${filesLeftOut.join(', ')}.`);
  }
  if (coordinateSystemProblem) {
    notes.push(`The scan's coordinate system cannot be read: ${coordinateSystemProblem}`);
  }
  return notes.length > 0 ? notes.join(' ') : null;
}

export function ScanPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<ScanViewer | null>(null);
  const readerRef = useRef<ScanReader | null>(null);
  const [state, setState] = useState<PageState>({ kind: 'start', failure: null });
  const [background, setBackground] = useState<Background>('osm');
  const [colorMode, setColorMode] = useState<ColorMode>('height');
  const [tool, setTool] = useState<Tool>('point');
  const [points, setPoints] = useState<PointReadout[]>([]);
  const [slice, setSlice] = useState<ScanSlice | null>(null);
  const [sliceWidth, setSliceWidth] = useState(FIRST_SLICE_WIDTH_METRES);
  const [assumedUnit, setAssumedUnit] = useState<AssumedUnit>('m');
  const [choosingPlace, setChoosingPlace] = useState(false);
  const [choices, setChoices] = useState<ProjectionChoice[] | null>(null);
  const [chosen, setChosen] = useState<ProjectionChoice | null>(null);
  const [clickedPlace, setClickedPlace] = useState<MapPlace | null>(null);
  const [placeFailure, setPlaceFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const openScan = state.kind === 'open' ? state : null;

  useEffect(() => {
    if (!containerRef.current) return;
    const viewer = new ScanViewer(containerRef.current);
    viewerRef.current = viewer;
    return () => {
      viewerRef.current = null;
      viewer.destroy();
    };
  }, []);
  const onEarth = openScan?.onEarth ?? false;
  useEffect(() => {
    const mapShown = onEarth || choosingPlace;
    viewerRef.current?.showBackground(mapShown ? (choosingPlace && background === 'none' ? 'osm' : background) : 'none');
  }, [onEarth, choosingPlace, background]);
  useEffect(() => {
    if (choosingPlace) viewerRef.current?.markPlaces([clickedPlace, chosen].filter((place) => place !== null));
    else viewerRef.current?.mark(points.map((point) => point.mapPosition));
  }, [points, choosingPlace, clickedPlace, chosen]);

  const requireViewer = () => {
    if (!viewerRef.current) throw new Error('The scene is not ready.');
    return viewerRef.current;
  };

  const forgetChoices = () => {
    setChoices(null);
    setChosen(null);
    setClickedPlace(null);
    setPlaceFailure(null);
  };

  const forgetOpenScan = () => {
    readerRef.current?.stop(new DOMException('The scan was closed.', 'AbortError'));
    readerRef.current = null;
    openScan?.drawn.release();
    viewerRef.current?.clear();
    setPoints([]);
    setChoosingPlace(false);
    forgetChoices();
    setNotice(null);
    setAssumedUnit('m');
  };

  const close = () => {
    forgetOpenScan();
    setState({ kind: 'start', failure: null });
  };

  const draw = async (
    scan: Pick<OpenScan, 'name' | 'reader' | 'summary'>,
    placement: Placement,
    mode: ColorMode,
  ) => {
    const content = await scan.reader.ask({ kind: 'place', placement });
    const drawn = drawnTileset(content.placed.tileset, content.contentByName);
    const style = new Cesium3DTileStyle(colorStyle(mode, scan.summary, content.placed));
    await requireViewer().showScan(drawn.url, style);
    scan.reader.releasePreviews();
    setPoints([]);
    setState({ kind: 'open', ...scan, onEarth: placement.on === 'earth', content, drawn });
  };

  const readWithin = async (files: File[], name: string, mostPoints: number): Promise<void> => {
    setState({ kind: 'reading', name, step: 'Step 1 of 2: reading points', fractionRead: 0 });
    const reader = new ScanReader({
      onProgress: (fractionRead) =>
        setState({ kind: 'reading', name, step: 'Step 1 of 2: reading points', fractionRead }),
      onPreview: (url) => {
        viewerRef.current
          ?.addPreview(url)
          .catch((failure: unknown) => setNotice(`The preview is not drawn: ${failureText(failure)}`));
      },
    });
    readerRef.current = reader;
    try {
      const summary = await reader.ask({ kind: 'open', files, mostPoints });
      setState({ kind: 'reading', name, step: 'Step 2 of 2: preparing the view', fractionRead: null });
      const mode = summary.hasColor ? 'own' : 'height';
      setColorMode(mode);
      const placement: Placement = summary.coordinateSystem
        ? { on: 'earth', epsgCode: null }
        : { on: 'empty background' };
      await draw({ name, reader, summary }, placement, mode);
    } catch (failure) {
      if (readerRef.current !== reader) return;
      const fewerPoints = mostPoints / 2;
      if (failure instanceof OutOfMemory && fewerPoints >= FEWEST_POINTS_TRIED) {
        reader.stop(failure);
        viewerRef.current?.clear();
        await readWithin(files, name, fewerPoints);
        return;
      }
      forgetOpenScan();
      const reason =
        failure instanceof OutOfMemory
          ? `${name} needs more memory than this browser tab has.`
          : failureText(failure);
      setState({ kind: 'start', failure: reason });
    }
  };

  const open = (files: File[]) => {
    if (files.length === 0) return;
    forgetOpenScan();
    const name = files.length === 1 ? files[0].name : `${files[0].name} and ${files.length - 1} more`;
    void readWithin(files, name, isPhone ? MOST_POINTS_ON_A_PHONE : MOST_POINTS);
  };
  const { dragging } = useWindowFileDrop(open);

  const colorBy = (mode: ColorMode) => {
    if (!openScan) return;
    setColorMode(mode);
    requireViewer().setStyle(new Cesium3DTileStyle(colorStyle(mode, openScan.summary, openScan.content.placed)));
  };

  const startPlacing = () => {
    const viewer = requireViewer();
    setPoints([]);
    forgetChoices();
    setChoosingPlace(true);
    viewer.setScanShown(false);
    viewer.lookAtWorld();
  };
  const cancelPlacing = () => {
    setChoosingPlace(false);
    requireViewer().setScanShown(true);
    requireViewer().resetView();
  };
  const placeBy = async (epsgCode: number) => {
    if (!openScan) return;
    setBusy(true);
    setPlaceFailure(null);
    const previous = openScan.drawn;
    try {
      await draw(openScan, { on: 'earth', epsgCode }, colorMode);
      previous.release();
      setChoosingPlace(false);
    } catch (failure) {
      setPlaceFailure(`EPSG:${epsgCode} cannot place this scan: ${failureText(failure)}`);
    } finally {
      setBusy(false);
    }
  };

  const unitIsAssumed = openScan !== null && !openScan.onEarth;
  const unit = openScan?.onEarth ? unitName(openScan.content.placed.metresPerHeightUnit) : assumedUnit;
  const scale = unitIsAssumed && assumedUnit === 'ft' ? METRES_PER_FOOT : 1;

  const cutSlice = async ([from, to]: PointReadout[], widthMetres: number) => {
    setSliceWidth(widthMetres);
    if (!openScan || !to) {
      setSlice(null);
      return;
    }
    const ends = { from: from.position, to: to.position };
    setSlice(await openScan.reader.ask({ kind: 'slice', ...ends, widthMetres: widthMetres / scale }));
  };

  const clicked = async (position: Parameters<ScanViewer['scanPositionAt']>[0]) => {
    if (!openScan) return;
    const viewer = requireViewer();
    if (choosingPlace) {
      const place = viewer.placeOnMapAt(position);
      if (!place) return;
      const found = (await openScan.reader.ask({ kind: 'projections', ...place })).slice(0, MOST_CHOICES);
      setClickedPlace(place);
      setChoices(found);
      setChosen(found[0] ?? null);
      return;
    }
    const mapPosition = viewer.scanPositionAt(position);
    if (!mapPosition) return;
    const point = await openScan.reader.ask({ kind: 'nearest', mapPosition });
    if (!point) return;
    const marked = tool !== 'point' && points.length === 1 ? [points[0], point] : [point];
    setPoints(marked);
    if (tool === 'slice') await cutSlice(marked, sliceWidth);
  };
  useEffect(() => {
    viewerRef.current?.onClick((position) => {
      clicked(position).catch((failure: unknown) => setNotice(failureText(failure)));
    });
  });

  const download = async () => {
    if (!openScan) return;
    setBusy(true);
    try {
      const blob = await tilesetZip(openScan.content);
      saveDownloadedFile({ name: `${openScan.name.replace(/\.(copc\.)?la[sz].*$/i, '')}-3dtiles.zip`, blob });
    } catch (failure) {
      setNotice(`The download failed: ${failureText(failure)}`);
    } finally {
      setBusy(false);
    }
  };

  const note = notice ?? (openScan && thinningNote(openScan.summary));
  const mapShown = (onEarth || choosingPlace) && background !== 'none';

  return (
    <Box pos="relative" h="100dvh" bg="dark.7" style={{ overflow: 'hidden' }}>
      <Box ref={containerRef} pos="absolute" inset={0} data-testid="scan-scene" />

      <Group pos="absolute" top={0} left={0} right={0} p="xs" gap="sm" bg="dark.8" style={{ zIndex: 400 }}>
        <Title order={1} size="h5">
          Lidar scan viewer
        </Title>
        <FileButton accept=".las,.laz" multiple onChange={open}>
          {(props) => (
            <Button {...props} size="xs" leftSection={<IconFolderOpen size={14} />}>
              Open a scan
            </Button>
          )}
        </FileButton>
        {openScan && (
          <>
            <Button
              size="xs"
              variant="light"
              leftSection={<IconHome size={14} />}
              disabled={choosingPlace}
              onClick={() => requireViewer().resetView()}
            >
              Reset view
            </Button>
            <Button
              size="xs"
              variant={choosingPlace ? 'filled' : 'light'}
              leftSection={<IconMapPin size={14} />}
              onClick={choosingPlace ? cancelPlacing : startPlacing}
            >
              Place on map
            </Button>
            <Button
              size="xs"
              variant="light"
              leftSection={<IconDownload size={14} />}
              loading={busy && !choosingPlace}
              onClick={() => void download()}
            >
              Download 3D Tiles
            </Button>
            <Text size="sm" c="dimmed" visibleFrom="sm" data-testid="scan-open-name">
              {openScan.name}, {openScan.summary.pointCount.toLocaleString()} points
            </Text>
            <Button size="xs" variant="subtle" color="gray" leftSection={<IconX size={14} />} onClick={close}>
              Close
            </Button>
          </>
        )}
        <Anchor href={SOURCE_URL} size="xs" ml="auto" visibleFrom="sm">
          Source code
        </Anchor>
      </Group>

      {openScan && (
        <Paper
          pos="absolute"
          bottom={40}
          left={16}
          w={280}
          maw="calc(100vw - 32px)"
          mah="60vh"
          p="sm"
          withBorder
          style={{ zIndex: 300, overflowY: 'auto' }}
        >
          {choosingPlace ? (
            <PlacePanel
              choices={choices}
              chosen={chosen}
              onChoose={setChosen}
              failure={placeFailure}
              busy={busy}
              onPlace={(code) => void placeBy(code)}
              onCancel={cancelPlacing}
            />
          ) : (
            <Stack gap="xs">
              <SegmentedControl
                size="xs"
                aria-label="Colour by"
                value={colorMode}
                onChange={(mode) => colorBy(mode as ColorMode)}
                data={[
                  ...(openScan.summary.hasColor ? [{ value: 'own', label: 'Colour' }] : []),
                  { value: 'height', label: 'Height' },
                  { value: 'class', label: 'Class' },
                  { value: 'intensity', label: 'Intensity' },
                ]}
              />
              <ColorLegend mode={colorMode} summary={openScan.summary} unit={unit} />
              <Divider />
              <SegmentedControl
                size="xs"
                aria-label="Click to"
                value={tool}
                onChange={(chosen) => {
                  setTool(chosen as Tool);
                  setPoints([]);
                  setSlice(null);
                }}
                data={[
                  { value: 'point', label: 'Read a point' },
                  { value: 'distance', label: 'Measure' },
                  ...(isPhone ? [] : [{ value: 'slice', label: 'Slice' }]),
                ]}
              />
              {points.length === 0 && (
                <Text size="xs" c="dimmed">
                  {TOOL_HINTS[tool]}
                </Text>
              )}
              {points.length === 1 && <PointDetails point={points[0]} unit={unit} />}
              {points.length === 2 && tool === 'distance' && <DistanceDetails from={points[0]} to={points[1]} scale={scale} />}
              {unitIsAssumed && (
                <>
                  <Divider />
                  <Text size="xs" c="dimmed">
                    The file does not say where it was scanned or in what unit. Its unit is taken to be:
                  </Text>
                  <SegmentedControl
                    size="xs"
                    aria-label="Unit of the scan"
                    value={assumedUnit}
                    onChange={(chosen) => setAssumedUnit(chosen as AssumedUnit)}
                    data={[
                      { value: 'm', label: 'Metres' },
                      { value: 'ft', label: 'Feet' },
                    ]}
                  />
                </>
              )}
              {onEarth && (
                <>
                  <Divider />
                  <SegmentedControl
                    size="xs"
                    aria-label="Map"
                    value={background}
                    onChange={(chosen) => setBackground(chosen as Background)}
                    data={[
                      { value: 'osm', label: 'Map' },
                      { value: 'satellite', label: 'Aerial' },
                      { value: 'none', label: 'No map' },
                    ]}
                  />
                  <Text size="xs" c="dimmed">
                    The scan is lowered onto a flat map. Heights are those in the file. The map's server can tell
                    roughly where the scan is from the map tiles this page asks for. "No map" asks for none.
                  </Text>
                </>
              )}
            </Stack>
          )}
        </Paper>
      )}

      {openScan && slice && !choosingPlace && points.length === 2 && (
        <SlicePanel
          slice={slice}
          length={distanceBetween(points[0].metres, points[1].metres).horizontal}
          widthMetres={sliceWidth}
          onChangeWidth={(widthMetres) => {
            cutSlice(points, widthMetres).catch((failure: unknown) => setNotice(failureText(failure)));
          }}
          mode={colorMode}
          summary={openScan.summary}
          placed={openScan.content.placed}
          unit={unit}
          scale={scale}
          onClose={() => {
            setSlice(null);
            setPoints([]);
          }}
        />
      )}

      {note && (
        <Paper pos="absolute" bottom={4} left={16} maw="calc(100vw - 180px)" px={6} py={2} style={{ zIndex: 200 }}>
          <Text size="xs" lineClamp={2} c={notice ? 'red' : 'yellow'} data-testid="scan-note">
            {note}
          </Text>
        </Paper>
      )}
      {mapShown && (
        <Paper pos="absolute" bottom={0} right={0} px={6} py={2} radius={0} style={{ zIndex: 200 }}>
          <Anchor href={MAP_CREDIT_URLS[background]} size="xs" data-testid="scan-map-credit">
            {BASEMAP_TILES[background].attr}
          </Anchor>
        </Paper>
      )}

      {state.kind === 'start' && (
        <Center pos="absolute" inset={0} style={{ zIndex: 300, pointerEvents: 'none' }}>
          <Paper withBorder p="xl" w={440} maw="90vw" style={{ pointerEvents: 'auto' }}>
            <Stack align="center" gap="sm" ta="center">
              <IconUpload size={40} color="var(--mantine-color-violet-4)" />
              <Text fw={600}>Drop a LAS or LAZ scan here</Text>
              <Text size="sm" c="dimmed">
                Several files open as one scan. They are read in this browser tab and are not uploaded.
              </Text>
              {state.failure && (
                <Text size="sm" c="red" data-testid="scan-failure">
                  {state.failure}
                </Text>
              )}
            </Stack>
          </Paper>
        </Center>
      )}
      {state.kind === 'reading' && (
        <Paper
          pos="absolute"
          bottom={40}
          left={16}
          w={320}
          maw="calc(100vw - 32px)"
          p="sm"
          withBorder
          style={{ zIndex: 300 }}
          data-testid="scan-reading"
        >
          <Stack gap="xs">
            <Text fw={600} truncate="end">
              {state.name}
            </Text>
            <Progress
              value={state.fractionRead === null ? 100 : state.fractionRead * 100}
              animated={state.fractionRead === null}
              aria-label={state.step}
            />
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                {state.step}
              </Text>
              <Button size="compact-xs" variant="subtle" color="gray" onClick={close}>
                Cancel
              </Button>
            </Group>
          </Stack>
        </Paper>
      )}

      {dragging && (
        <Box
          pos="absolute"
          inset={0}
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
