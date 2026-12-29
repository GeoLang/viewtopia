import { ActionIcon, Box, Stack, Text } from '@mantine/core';
import { IconReportAnalytics } from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { isEmbedRequested } from '../../lib/embedMode';
import { useLiveStore, useViewOnlyLive } from '../../live/liveStore';
import { useAppStore } from '../../store/app';
import { saveDownloadedFile } from '../coordination/api';
import { DownloadButton, ReportDownloadButton } from './DownloadButtons';
import { openLayerReport, useLayerReports, useShownReportStore } from './layerReports';
import { ResultSummary } from './ResultSummary';

async function downloadFeatures(url: string, name: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The file could not be read (HTTP ${response.status}).`);
  saveDownloadedFile({ name: `${name}.geojson`, blob: await response.blob() });
}

export function LayerReportPanel({ onClose }: { onClose: () => void }) {
  const layerId = useShownReportStore((state) => state.layerId);
  const { reports, isReading } = useLayerReports();
  const shown = reports.find((report) => report.layerId === layerId);
  const featuresUrl = shown?.featuresUrl;
  return (
    <PanelCard width={340} maxHeight="calc(100vh - 120px)" testId="layer-report-panel">
      <PanelHeader icon={<IconReportAnalytics size={16} />} title="Report" onClose={onClose} />
      {shown ? (
        <Box flex={1} style={{ overflowY: 'auto' }}>
          <Stack gap={6}>
            <Text size="xs" fw={600} style={{ overflowWrap: 'anywhere' }}>
              {shown.name}
            </Text>
            <ResultSummary summary={shown.report} />
            {featuresUrl && (
              <DownloadButton label="Download GeoJSON" download={() => downloadFeatures(featuresUrl, shown.name)} />
            )}
            <ReportDownloadButton name={shown.name} report={shown.report} />
          </Stack>
        </Box>
      ) : (
        <Text size="xs" c="dimmed">
          {isReading ? 'Reading the report' : 'The layer of this report is no longer on the map.'}
        </Text>
      )}
    </PanelCard>
  );
}

export function LayerReportButton({ layerId, layerName }: { layerId: string; layerName: string }) {
  const { reports } = useLayerReports();
  if (!reports.some((report) => report.layerId === layerId)) return null;
  const label = `Report of ${layerName}`;
  return (
    <ActionIcon
      size="sm"
      variant="subtle"
      color="violet"
      title={label}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        openLayerReport(layerId);
      }}
    >
      <IconReportAnalytics size={14} />
    </ActionIcon>
  );
}

export function OpenOnlyReportForVisitors() {
  const viewOnly = useViewOnlyLive();
  const documentId = useLiveStore((state) => state.documentId);
  const { reports, isReading } = useLayerReports();
  const openedFor = useRef<string | null>(null);
  const onlyReport = !isReading && reports.length === 1 ? reports[0].layerId : null;
  useEffect(() => {
    if (!viewOnly || isEmbedRequested() || onlyReport === null || openedFor.current === documentId) return;
    openedFor.current = documentId;
    if (useAppStore.getState().activePanel === null) openLayerReport(onlyReport);
  }, [viewOnly, documentId, onlyReport]);
  return null;
}
