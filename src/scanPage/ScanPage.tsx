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
import { isPhone } from '../lib/isPhone';
import { ColorBy } from './ColorBy';
import { METRES_PER_FOOT, distanceBetween, unitName } from './lengths';
import { MOST_CHOICES, PlacePanel } from './PlacePanel';
import { DistanceDetails, POINT_HINT, PointDetails } from './Readout';
import { readScan, scanName, thinningNote, type ReadScan } from './readScan';
import { type ColorMode, colorStyle } from './scanColors';
import { type Reading, ScanReading } from './ScanReading';
import { type DrawnTileset, drawnTileset } from './scanReader';
import { type Background, type MapPlace, ScanViewer } from './scanViewer';
import { SlicePanel } from './SlicePanel';
import { tilesetZip } from './tilesetZip';
import type { Placement, PointReadout, ProjectionChoice, ScanAnswers, ScanSlice } from './worker';

const SOURCE_URL = 'https://github.com/GeoLang/viewtopia';
const MAP_CREDIT_URLS = { osm: 'https://www.openstreetmap.org/copyright', satellite: 'https://www.esri.com' };

const FIRST_SLICE_WIDTH_METRES = 1;

type Tool = 'point' | 'distance' | 'slice';
const TOOL_HINTS: Record<Tool, string> = {
  point: POINT_HINT,
  distance: 'Click two points of the scan.',
  slice: 'Click two points of the scan to see the slice between them from the side.',
};

type AssumedUnit = 'm' | 'ft';

interface OpenScan extends ReadScan {
  kind: 'open';
  onEarth: boolean;
  content: ScanAnswers['place'];
  drawn: DrawnTileset;
}

type PageState =
  | { kind: 'start'; failure: string | null }
  | ({ kind: 'reading' } & Reading)
  | OpenScan;

const failureText = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

export function ScanPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<ScanViewer | null>(null);
  const readingRef = useRef<AbortController | null>(null);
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
    const closed = new DOMException('The scan was closed.', 'AbortError');
    readingRef.current?.abort(closed);
    readingRef.current = null;
    openScan?.reader.stop(closed);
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
    scan: ReadScan,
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

  const read = async (files: File[]): Promise<void> => {
    const name = scanName(files);
    const reading = new AbortController();
    readingRef.current = reading;
    const showProgress = (fractionRead: number | null) => setState({ kind: 'reading', name, fractionRead });
    showProgress(0);
    const watcher = {
      signal: reading.signal,
      onProgress: showProgress,
      onPreview: (url: string) => {
        viewerRef.current
          ?.addPreview(url)
          .catch((failure: unknown) => setNotice(`The preview is not drawn: ${failureText(failure)}`));
      },
      onRestart: () => {
        viewerRef.current?.clear();
        showProgress(0);
      },
    };
    try {
      await readScan(files, watcher, (scan) => {
        showProgress(null);
        const mode = scan.summary.hasColor ? 'own' : 'height';
        setColorMode(mode);
        const placement: Placement = scan.summary.coordinateSystem
          ? { on: 'earth', epsgCode: null }
          : { on: 'empty background' };
        return draw(scan, placement, mode);
      });
    } catch (failure) {
      if (reading.signal.aborted) return;
      forgetOpenScan();
      setState({ kind: 'start', failure: failureText(failure) });
    }
  };

  const open = (files: File[]) => {
    if (files.length === 0) return;
    forgetOpenScan();
    void read(files);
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
              <ColorBy mode={colorMode} onChange={colorBy} summary={openScan.summary} unit={unit} />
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
        >
          <ScanReading {...state} onCancel={close} />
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
