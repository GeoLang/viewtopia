import { useEffect, useMemo, useState } from 'react';
import { Box, Button, Group, Paper, Slider, Stack, Text, TextInput } from '@mantine/core';
import { IconFileTypePdf } from '@tabler/icons-react';
import type { CompSale } from '../../components/tools/CompsPanel';
import { useDealStore } from '../../features/deals/store';
import { SCORES_EXPLAINED, SiteNotes, SiteRankingTable } from '../../features/siteRanking/SiteRankingTable';
import {
  dealSiteScores,
  rankSites,
  type ScoredSite,
  type SiteShortlist,
  siteShortlist,
  tradeAreaOf,
  tradeAreas,
  writeRankingToLayer,
} from '../../features/siteRanking/siteRanking';
import { isLiveDocumentActive } from '../../live/liveStore';
import { lightPrintBasemap } from '../../hooks/basemapTiles';
import { useAgentLayerStore } from '../../store/agentLayers';
import { useAppStore } from '../../store/app';
import { reportMapImage } from './reportMap';
import { siteReport } from './siteReport';
import { siteReportPdf } from './siteReportPdf';

const MAXIMUM_WEIGHT = 10;
const WEIGHT_STEP = 1;
const SHORTLIST_MAXIMUM_HEIGHT_PX = 300;
const DEFAULT_REPORT_TITLE = 'Site selection report';

function reportFileName(title: string): string {
  const words = title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? ['site', 'report'];
  return `${words.join('-')}.pdf`;
}

function rankingDiffersFromLayer(sites: ScoredSite[], rankByRow: Map<number, number>): boolean {
  return sites.some((site) => site.drawnRank !== (rankByRow.get(site.row) ?? null));
}

function ShortlistWeights({ shortlist, comps }: { shortlist: SiteShortlist; comps: CompSale[] }) {
  const [draggedWeights, setDraggedWeights] = useState<Record<string, number> | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const deal = useDealStore((s) => s.deal);
  const [title, setTitle] = useState(deal?.name ?? DEFAULT_REPORT_TITLE);
  const [clientName, setClientName] = useState('');
  const dealScores = useMemo(
    () => (deal && deal.shortlist.length > 0 ? dealSiteScores(shortlist.sites, deal.shortlist) : null),
    [deal, shortlist],
  );
  const rankedSites = dealScores?.sites ?? shortlist.sites;
  const weights = draggedWeights ?? shortlist.weights;
  const ranked = rankSites(rankedSites, weights);
  const unscoredNames = dealScores?.unscored.map((site) => site.label) ?? [];
  const sliderMaximum = Math.max(MAXIMUM_WEIGHT, ...Object.values(shortlist.weights));

  // the deal shortlist changes in another tab, and the map numbers have to follow it
  useEffect(() => {
    // useDealStore is not shared, so members with different deals rank the same sites differently
    if (shortlist.source !== 'score_sites' || isLiveDocumentActive()) return;
    const current = rankSites(rankedSites, shortlist.weights);
    const rankByRow = new Map(current.map((site) => [site.row, site.rank]));
    if (rankingDiffersFromLayer(shortlist.sites, rankByRow)) {
      writeRankingToLayer(shortlist, current, shortlist.weights);
    }
  }, [shortlist, rankedSites]);

  const commitWeight = (key: string, value: number) => {
    const next = { ...weights, [key]: value };
    setDraggedWeights(null);
    writeRankingToLayer(shortlist, rankSites(rankedSites, next), next);
  };

  const handleReport = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const { basemap, settings, localBasemap } = useAppStore.getState();
      const printBasemap = lightPrintBasemap(basemap, settings.selfHostedBasemapUrl, localBasemap);
      const areas = tradeAreas(useAgentLayerStore.getState().layers);
      const report = siteReport({
        title: title.trim() || DEFAULT_REPORT_TITLE,
        clientName: clientName.trim(),
        createdOn: new Date().toLocaleDateString('en-CA', { day: 'numeric', month: 'long', year: 'numeric' }),
        shortlist,
        weights,
        ranked,
        unscoredNames,
        tradeAreas: areas,
        comps,
        basemap: printBasemap,
      });
      const mapImage = await reportMapImage(
        ranked,
        ranked.flatMap((site) => tradeAreaOf(site, areas?.areas ?? []) ?? []),
        printBasemap,
      );
      siteReportPdf(report, mapImage).save(reportFileName(report.title));
      setStatus('Report saved.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        {dealScores
          ? `The ${deal?.name} shortlist, scored from ${shortlist.layerName}.`
          : `Every site in ${shortlist.layerName}. A deal shortlist narrows this to its sites.`}{' '}
        {SCORES_EXPLAINED}
      </Text>
      {unscoredNames.length > 0 && (
        <Text size="xs" c="dimmed">
          Not in {shortlist.layerName}: {unscoredNames.join(', ')}
        </Text>
      )}
      {shortlist.measures.map(({ key, label }) => (
        <div key={key}>
          <Text size="xs">
            {label}, weight {weights[key]}
          </Text>
          <Slider
            size="xs"
            min={0}
            max={sliderMaximum}
            step={WEIGHT_STEP}
            value={weights[key]}
            onChange={(value) => setDraggedWeights({ ...weights, [key]: value })}
            onChangeEnd={(value) => commitWeight(key, value)}
            thumbLabel={`${label} weight`}
          />
        </div>
      ))}
      <Box mah={SHORTLIST_MAXIMUM_HEIGHT_PX} style={{ overflow: 'auto' }}>
        <SiteRankingTable ranked={ranked} measures={shortlist.measures} />
      </Box>
      <SiteNotes sites={rankedSites} leftOut={shortlist.leftOut} />
      <Group gap="xs" grow>
        <TextInput
          size="xs"
          label="Report title"
          value={title}
          onChange={(event) => setTitle(event.currentTarget.value)}
        />
        <TextInput
          size="xs"
          label="Client name"
          placeholder="Optional"
          value={clientName}
          onChange={(event) => setClientName(event.currentTarget.value)}
        />
      </Group>
      <Button size="xs" leftSection={<IconFileTypePdf size={14} />} onClick={handleReport} loading={busy}>
        Site report
      </Button>
      {status && (
        <Text size="xs" c="dimmed">
          {status}
        </Text>
      )}
    </Stack>
  );
}

export function SiteWeightsPanel({ comps }: { comps: CompSale[] }) {
  const layers = useAgentLayerStore((s) => s.layers);
  const shortlist = useMemo(() => siteShortlist(layers), [layers]);

  return (
    <Paper p="sm" radius="md" withBorder>
      {shortlist ? (
        <ShortlistWeights key={shortlist.layerId} shortlist={shortlist} comps={comps} />
      ) : (
        <Text size="xs" c="dimmed">
          No scored sites yet. Ask the agent to score sites or build trade areas, and the newest
          score_sites or trade_area layer lists here.
        </Text>
      )}
    </Paper>
  );
}
