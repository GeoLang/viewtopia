import { Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useClassRasters } from '../features/rasterTools/ClassRasterLegend';
import { useLocalRasterLegends } from '../features/localRasters/LocalRasterLegend';
import { LegendPanel } from '../features/symbology/LegendPanel';
import { useAgentLayerStore, visibleLayers } from '../store/agentLayers';
import { useTiles3dLayerStore } from '../store/tiles3dLayers';
import { MOBILE_QUERY } from '../theme';
import { PANEL_CARD_STYLE } from './PanelCard';

export function EmbedLegend() {
  const hasLayers = useAgentLayerStore((s) => visibleLayers(s.layers).length > 0);
  const hasVoxels = useTiles3dLayerStore((s) => Object.keys(s.loadedVoxels).length > 0);
  const hasClassRasters = useClassRasters().length > 0;
  const hasLocalRasters = useLocalRasterLegends().length > 0;
  const isMobile = useMediaQuery(MOBILE_QUERY, false, { getInitialValueInEffect: false });
  if (!hasLayers && !hasClassRasters && !hasLocalRasters && !hasVoxels) return null;

  return (
    <details className="embed-legend" data-testid="embed-legend" open={!isMobile} style={PANEL_CARD_STYLE}>
      <Text component="summary" size="xs" fw={600} c="white">
        Legend
      </Text>
      <LegendPanel />
    </details>
  );
}
