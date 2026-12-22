import { Stack, Table, Text } from '@mantine/core';
import { figureText, type SiteMeasure } from './siteMeasures';
import type { RankedSite, ScoredSite } from './siteRanking';

export function repeatedSiteNotes(sites: ScoredSite[]): string[] {
  return sites.flatMap((site) =>
    site.alsoListedAs.map((name) =>
      name === site.name
        ? `${name} is in the list more than once and is counted once.`
        : `${name} is at the same place as ${site.name} and is counted once.`,
    ),
  );
}

export function leftOutNote(names: string[]): string | null {
  return names.length > 0 ? `Left out, no location was found for: ${names.join(', ')}.` : null;
}

export const SCORES_EXPLAINED =
  'Under each figure is its score from 0 to 100, against the other sites on this list.';

export function SiteRankingTable({ ranked, measures }: { ranked: RankedSite[]; measures: SiteMeasure[] }) {
  return (
    <Table striped fz="xs" horizontalSpacing={6} verticalSpacing={4}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>#</Table.Th>
          <Table.Th>Site</Table.Th>
          <Table.Th ta="right">Score</Table.Th>
          {measures.map((measure) => (
            <Table.Th key={measure.key} ta="right">
              {measure.label}
            </Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {ranked.map((site) => (
          <Table.Tr key={site.row}>
            <Table.Td>{site.rank}</Table.Td>
            <Table.Td>{site.name}</Table.Td>
            <Table.Td fw={600} ta="right">
              {site.total.toFixed(1)}
            </Table.Td>
            {measures.map((measure) => (
              <Table.Td key={measure.key} ta="right">
                {figureText(site.figures[measure.key], measure)}
                <Text size="xs" c="dimmed">
                  {site.scores[measure.key].toFixed(0)}
                </Text>
              </Table.Td>
            ))}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

export function SiteNotes({ sites, leftOut }: { sites: ScoredSite[]; leftOut: string[] }) {
  const missing = leftOutNote(leftOut);
  const notes = [...repeatedSiteNotes(sites), ...(missing ? [missing] : [])];
  if (notes.length === 0) return null;
  return (
    <Stack gap={2} data-testid="site-notes">
      {notes.map((note) => (
        <Text key={note} size="xs" c="yellow.5">
          {note}
        </Text>
      ))}
    </Stack>
  );
}
