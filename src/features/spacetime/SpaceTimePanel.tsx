import { useState, useRef, useCallback } from 'react';
import {
  Tabs,
  Text,
  Group,
  Stack,
  Button,
  ScrollArea,
  Badge,
  Box,
  ActionIcon,
  Tooltip,
} from '@mantine/core';
import {
  IconClock,
  IconUsers,
  IconLink,
  IconChartBar,
  IconUpload,
  IconFileTypeCsv,
  IconCube,
} from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { useSpaceTimeStore } from './store';
import { downsampleTracks } from './cube';
import { requestAnalysis } from './analysis/engine';
import type { AnalysisKind } from './analysis/run';
import { EntityList } from './components/EntityList';
import { TrackPlayer } from './components/TrackPlayer';
import { CreateLinkDialog } from './components/CreateLinkDialog';
import type { Entity, Track } from './types';
import { csvNumber, csvReadingNote, parseCsv, skippedRowsNote, type CsvTable } from '../../lib/csv';
import { randomUuid } from '../../lib/randomUuid';

const ANALYSIS_BUTTONS: { kind: AnalysisKind; label: string }[] = [
  { kind: 'colocation', label: 'Colocation Detection' },
  { kind: 'cotravel', label: 'Co-Travel Detection' },
  { kind: 'geofence', label: 'Geofence Crossings' },
  { kind: 'pattern', label: 'Pattern-of-Life' },
  { kind: 'network', label: 'Network Metrics' },
  { kind: 'clustering', label: 'Behavioral Clustering' },
  { kind: 'prediction', label: 'Predictive Location' },
  { kind: 'quality', label: 'Data Quality Check' },
];

export function SpaceTimePanel() {
  const { panelOpen, togglePanel, entities, tracks, links, addEntity, addTrack, setTimeRange, flyTo } =
    useSpaceTimeStore();
  const importStatus = useSpaceTimeStore((s) => s.importStatus);
  const setImportStatus = useSpaceTimeStore((s) => s.setImportStatus);
  const setCurrentTime = useSpaceTimeStore((s) => s.setCurrentTime);
  const cubeView = useSpaceTimeStore((s) => s.cubeView);
  const toggleCubeView = useSpaceTimeStore((s) => s.toggleCubeView);
  const analysisResult = useSpaceTimeStore((s) => s.analysisResult);
  const analysisRunning = useSpaceTimeStore((s) => s.analysisRunning);
  const analysisError = useSpaceTimeStore((s) => s.analysisError);
  const startAnalysis = useSpaceTimeStore((s) => s.startAnalysis);
  const finishAnalysis = useSpaceTimeStore((s) => s.finishAnalysis);
  const failAnalysis = useSpaceTimeStore((s) => s.failAnalysis);
  const clearAnalysis = useSpaceTimeStore((s) => s.clearAnalysis);

  const runAnalysisKind = useCallback(
    async (kind: AnalysisKind) => {
      startAnalysis(kind);
      const state = useSpaceTimeStore.getState();
      try {
        finishAnalysis(
          await requestAnalysis(kind, {
            tracks: state.tracks,
            links: state.links,
            entities: [...state.entities.values()].map((e) => ({ id: e.id, name: e.name })),
            geofences: state.geofences,
            timeRange: state.timeRange,
          }),
        );
      } catch (error) {
        failAnalysis((error as Error).message);
      }
    },
    [startAnalysis, finishAnalysis, failAnalysis],
  );
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCsvFile = useCallback((file: File) => {
    setImportStatus(null);
    // the old result points at entity ids this import replaces
    clearAnalysis();
    if (!file.name.endsWith('.csv')) {
      setImportStatus('Only CSV files are supported');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (!text) return;
      let table: CsvTable;
      try {
        table = parseCsv(text);
      } catch (error) {
        setImportStatus((error as Error).message);
        return;
      }
      const headers = table.columns.map((h) => h.toLowerCase());
      const nameIdx = headers.findIndex((h) => h === 'name' || h === 'entity');
      const kindIdx = headers.findIndex((h) => h === 'kind' || h === 'type');
      const latIdx = headers.findIndex((h) => h === 'lat' || h === 'latitude');
      const lngIdx = headers.findIndex((h) => h === 'lng' || h === 'lon' || h === 'longitude');
      const timeIdx = headers.findIndex((h) => h === 'timestamp' || h === 'time' || h === 'datetime' || h === 'date');

      if (nameIdx === -1) {
        setImportStatus('CSV must have a "name" column');
        return;
      }

      // Group rows by entity name for track building
      interface EntityRow {
        kind: string;
        position: { lat: number; lng: number; timestamp: number } | null;
      }
      const entityRows: Map<string, EntityRow[]> = new Map();
      let minTime = Infinity;
      let maxTime = -Infinity;
      const allLats: number[] = [];
      const allLngs: number[] = [];

      // a CSV with no coordinate columns lists entities only
      const hasPositions = latIdx >= 0 && lngIdx >= 0;
      let skippedRowCount = table.misalignedRowCount;

      for (const cols of table.rows) {
        const name = cols[nameIdx];
        if (!name) {
          skippedRowCount++;
          continue;
        }
        const kind = kindIdx >= 0 ? cols[kindIdx] : 'person';
        const lat = csvNumber(cols[latIdx]);
        const lng = csvNumber(cols[lngIdx]);
        let timestamp: number | null = 0;
        if (timeIdx >= 0) {
          const raw = cols[timeIdx];
          const parsed = Date.parse(raw);
          timestamp = isNaN(parsed) ? csvNumber(raw) : parsed;
        }
        const position =
          lat === null || lng === null || timestamp === null ? null : { lat, lng, timestamp };
        if (hasPositions && !position) skippedRowCount++;

        if (!entityRows.has(name)) entityRows.set(name, []);
        entityRows.get(name)!.push({ kind, position });

        if (position) {
          allLats.push(position.lat);
          allLngs.push(position.lng);
        }
        if (timestamp !== null && timestamp > 0) {
          minTime = Math.min(minTime, timestamp);
          maxTime = Math.max(maxTime, timestamp);
        }
      }

      // Create entities and tracks
      let entityCount = 0;
      const builtTracks: Track[] = [];
      for (const [name, rows] of entityRows) {
        const entityId = randomUuid();
        const kind = (rows[0].kind || 'person') as Entity['kind'];
        addEntity({
          id: entityId,
          name,
          kind,
          aliases: [],
          color: '#a78bfa',
          properties: {},
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        entityCount++;

        const events = rows
          .flatMap((row) => (row.position ? [row.position] : []))
          .sort((a, b) => a.timestamp - b.timestamp)
          .map((position) => ({ id: randomUuid(), entityId, ...position }));

        if (events.length > 0) {
          builtTracks.push({ id: randomUuid(), entityId, events });
        }
      }

      const { tracks: importedTracks, kept, dropped } = downsampleTracks(builtTracks);
      for (const track of importedTracks) addTrack(track);

      // Set time range if we have temporal data
      if (minTime < Infinity && maxTime > -Infinity) {
        setTimeRange({ min: minTime, max: maxTime });
        // a trail window ending at the default 0 would show nothing
        setCurrentTime(minTime);
      }

      // Fly to bounding box center
      if (allLats.length > 0 && allLngs.length > 0) {
        const centerLat = (Math.min(...allLats) + Math.max(...allLats)) / 2;
        const centerLng = (Math.min(...allLngs) + Math.max(...allLngs)) / 2;
        const latSpan = Math.max(...allLats) - Math.min(...allLats);
        const lngSpan = Math.max(...allLngs) - Math.min(...allLngs);
        const span = Math.max(latSpan, lngSpan);
        // Rough zoom estimation from span
        const zoom = span > 90 ? 2 : span > 30 ? 4 : span > 10 ? 6 : span > 1 ? 8 : span > 0.1 ? 11 : 13;
        flyTo(centerLng, centerLat, zoom);
      }

      const downsampled = dropped > 0 ? ` (downsampled, ${dropped} dropped)` : '';
      setImportStatus(
        `Imported ${entityCount} entities, ${kept} positions${downsampled}${skippedRowsNote(skippedRowCount)}${csvReadingNote(table)}`,
      );
    };
    reader.readAsText(file);
  }, [addEntity, addTrack, setTimeRange, setCurrentTime, flyTo, setImportStatus, clearAnalysis]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleCsvFile(file);
  }, [handleCsvFile]);

  const handleBrowse = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleCsvFile(file);
    e.target.value = '';
  }, [handleCsvFile]);

  if (!panelOpen) return null;

  return (
    <PanelCard width={380} anchor="left" maxHeight="calc(100vh - var(--app-shell-header-height) - 72px)">
      <PanelHeader
        icon={<IconClock size={16} />}
        title="Space-Time Intelligence"
        onClose={togglePanel}
        badge={
          <Group gap={4} wrap="nowrap">
            <Badge size="xs" variant="light" color="violet">
              {entities.size} entities
            </Badge>
            <Badge size="xs" variant="light" color="blue">
              {tracks.length} tracks
            </Badge>
          </Group>
        }
        actions={
          <Tooltip label={cubeView ? 'Leave cube view' : 'Cube view'} withArrow>
            <ActionIcon
              size="sm"
              variant={cubeView ? 'filled' : 'subtle'}
              color="violet"
              aria-label="Toggle cube view"
              data-active={cubeView ? '' : undefined}
              onClick={toggleCubeView}
            >
              <IconCube size={14} />
            </ActionIcon>
          </Tooltip>
        }
      />

      <Tabs defaultValue="entities" variant="pills" radius="sm">
        <Tabs.List px="xs" pt="xs">
          <Tabs.Tab value="entities" leftSection={<IconUsers size={12} />} size="xs">
            Entities
          </Tabs.Tab>
          <Tabs.Tab value="timeline" leftSection={<IconClock size={12} />} size="xs">
            Timeline
          </Tabs.Tab>
          <Tabs.Tab value="links" leftSection={<IconLink size={12} />} size="xs">
            Links
          </Tabs.Tab>
          <Tabs.Tab value="analysis" leftSection={<IconChartBar size={12} />} size="xs">
            Analysis
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="entities" p="xs">
          <Stack gap="xs">
            <Box
              onDragOver={(e: React.DragEvent) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={handleBrowse}
              style={{
                border: `2px dashed ${dragging ? 'var(--mantine-color-violet-4)' : 'var(--mantine-color-dark-5)'}`,
                borderRadius: 8,
                padding: '12px 16px',
                textAlign: 'center',
                cursor: 'pointer',
                background: dragging ? 'rgba(167, 139, 250, 0.05)' : 'transparent',
                transition: 'all 0.15s ease',
              }}
            >
              <Group justify="center" gap="xs">
                <IconFileTypeCsv
                  size={18}
                  style={{
                    color: dragging
                      ? 'var(--mantine-color-violet-4)'
                      : 'var(--mantine-color-dark-2)',
                  }}
                />
                <Text size="xs" c={dragging ? 'violet' : 'dimmed'}>
                  Drop CSV here or click to browse
                </Text>
                <IconUpload
                  size={14}
                  style={{
                    color: dragging
                      ? 'var(--mantine-color-violet-4)'
                      : 'var(--mantine-color-dark-2)',
                  }}
                />
              </Group>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                style={{ display: 'none' }}
                onChange={handleFileInput}
              />
            </Box>
            {importStatus && (
              <Text size="xs" c="violet" ta="center" data-testid="spacetime-import-status">
                {importStatus}
              </Text>
            )}
            <EntityList />
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="timeline" p="xs">
          <TrackPlayer />
        </Tabs.Panel>

        <Tabs.Panel value="links" p="xs">
          <Stack gap="xs">
            <Text size="xs" c="dimmed">
              {links.length} links between entities
            </Text>
            <CreateLinkDialog />
            <ScrollArea mah={300}>
              {links.map((link) => (
                <Group
                  key={link.id}
                  p="xs"
                  mb={4}
                  style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }}
                  justify="space-between"
                >
                  <Text size="xs" c="white">
                    {entities.get(link.sourceId)?.name ?? link.sourceId} →{' '}
                    {entities.get(link.targetId)?.name ?? link.targetId}
                  </Text>
                  <Badge size="xs" variant="light" color="violet">
                    {link.kind}
                  </Badge>
                </Group>
              ))}
            </ScrollArea>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="analysis" p="xs">
          <Stack gap="xs">
            {tracks.length === 0 && (
              <Text size="xs" c="dimmed" ta="center">
                Import track data to run an analysis
              </Text>
            )}
            {ANALYSIS_BUTTONS.map(({ kind, label }) => (
              <Button
                key={kind}
                size="xs"
                variant="light"
                color="violet"
                fullWidth
                disabled={tracks.length === 0 || analysisRunning !== null}
                loading={analysisRunning === kind}
                onClick={() => runAnalysisKind(kind)}
              >
                {label}
              </Button>
            ))}

            {analysisError && (
              <Text size="xs" c="red" data-testid="spacetime-analysis-error">
                {analysisError}
              </Text>
            )}

            {analysisResult && (
              <Stack gap={4} data-testid="spacetime-analysis-results">
                <Group justify="space-between" wrap="nowrap">
                  <Text size="xs" c="violet">
                    {analysisResult.title}
                  </Text>
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    color="gray"
                    onClick={clearAnalysis}
                  >
                    Clear
                  </Button>
                </Group>
                <ScrollArea mah={240}>
                  {analysisResult.rows.map((row) => (
                    <Box
                      key={row.id}
                      p={6}
                      mb={4}
                      data-testid="spacetime-analysis-row"
                      style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }}
                    >
                      <Text size="xs" c="white">
                        {row.label}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {row.detail}
                      </Text>
                    </Box>
                  ))}
                </ScrollArea>
              </Stack>
            )}
          </Stack>
        </Tabs.Panel>
      </Tabs>
    </PanelCard>
  );
}
