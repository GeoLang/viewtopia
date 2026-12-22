import { useMemo } from 'react';
import { Box, Stack, Text } from '@mantine/core';
import { IconListNumbers } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { useAgentLayerStore } from '../../store/agentLayers';
import { SCORES_EXPLAINED, SiteNotes, SiteRankingTable } from './SiteRankingTable';
import { rankSites, siteShortlist } from './siteRanking';

const NAME_AND_SCORE_WIDTH = 230;
const MEASURE_WIDTH = 80;
const PANEL_MARGIN = 16;

export function SiteRankingPanel({ onClose }: { onClose: () => void }) {
  const layers = useAgentLayerStore((s) => s.layers);
  const shortlist = useMemo(() => siteShortlist(layers), [layers]);
  // a deal shortlist leaves the other scored sites without a rank
  const shown = shortlist?.sites.filter(
    (site) => shortlist.source === 'trade_area' || site.drawnRank !== null,
  );

  const panelWidth = NAME_AND_SCORE_WIDTH + MEASURE_WIDTH * (shortlist?.measures.length ?? 0);

  return (
    <PanelCard
      anchor="left"
      width={Math.min(panelWidth, window.innerWidth - PANEL_MARGIN * 2)}
      maxHeight="calc(100% - 140px)"
      testId="site-ranking-panel"
    >
      <PanelHeader icon={<IconListNumbers size={16} />} title="Site ranking" onClose={onClose} />
      {shortlist && shown ? (
        <Box flex={1} style={{ minHeight: 0, overflow: 'auto' }}>
          <Stack gap="xs">
            <Text size="xs" c="dimmed">
              {SCORES_EXPLAINED} Weights:{' '}
              {shortlist.measures
                .map((measure) => `${measure.label} ${shortlist.weights[measure.key]}`)
                .join(', ')}
              .
            </Text>
            <SiteRankingTable ranked={rankSites(shown, shortlist.weights)} measures={shortlist.measures} />
            <SiteNotes sites={shown} leftOut={shortlist.leftOut} />
          </Stack>
        </Box>
      ) : (
        <Text size="xs" c="dimmed">
          This map has no ranked sites.
        </Text>
      )}
    </PanelCard>
  );
}
