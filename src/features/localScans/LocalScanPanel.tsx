import { Divider, Select, Stack, Text } from '@mantine/core';
import { IconScan } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { ColorBy } from '../../scanPage/ColorBy';
import { unitName } from '../../scanPage/lengths';
import { POINT_HINT, PointDetails } from '../../scanPage/Readout';
import { thinningNote } from '../../scanPage/readScan';
import { changeLocalScan, selectedLocalScan, selectLocalScan, useLocalScanStore } from './localScans';

export function LocalScanPanel({ onClose }: { onClose: () => void }) {
  const scans = useLocalScanStore((state) => state.scans);
  const selected = useLocalScanStore(selectedLocalScan);
  if (!selected) return null;
  const { layerId, summary, placed, colorMode, point } = selected;
  const unit = unitName(placed.metresPerHeightUnit);
  const note = thinningNote(summary);
  return (
    <PanelCard width={300} maxHeight="80vh" testId="local-scan-panel">
      <PanelHeader icon={<IconScan size={16} />} title="Scan" onClose={onClose} />
      <Stack gap="xs">
        <Select
          size="xs"
          aria-label="Scan"
          allowDeselect={false}
          data={scans.map((scan) => ({ value: scan.layerId, label: scan.name }))}
          value={layerId}
          onChange={(chosen) => chosen && selectLocalScan(chosen)}
        />
        <Text size="xs" c="dimmed">
          {summary.pointCount.toLocaleString()} points
        </Text>
        {note && (
          <Text size="xs" c="yellow" data-testid="scan-note">
            {note}
          </Text>
        )}
        <ColorBy
          mode={colorMode}
          onChange={(mode) => changeLocalScan(layerId, { colorMode: mode })}
          summary={summary}
          unit={unit}
        />
        <Divider />
        {point ? (
          <PointDetails point={point} unit={unit} />
        ) : (
          <Text size="xs" c="dimmed">
            {POINT_HINT}
          </Text>
        )}
        <Divider />
        <Text size="xs" c="dimmed">
          The scan stands on the ground of the globe, and heights here are those in the file. It is gone after a
          reload, and projects and live maps leave it out.
        </Text>
      </Stack>
    </PanelCard>
  );
}
