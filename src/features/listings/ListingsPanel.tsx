import { useEffect, useState } from 'react';
import {
  Anchor,
  Badge,
  Button,
  Group,
  Paper,
  ScrollArea,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { IconDatabaseSearch, IconSearch } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { PanelEmptyState, PanelSkeleton } from '../../components/PanelStates';
import { BRANCH_TRUNCATED_NOTE, fetchBranchSample, type BranchFeature } from '../../lib/branchFeatures';
import { webLink } from '../../lib/webLink';
import { BRANCH_TILES_NOTE, drawDatasetBranch } from '../scenario/branchLayer';
import {
  MAXIMUM_LISTINGS,
  hideCoverage,
  searchListings,
  showCoverage,
  type DatasetListing,
} from './listings';

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function SampleTable({ features }: { features: BranchFeature[] }) {
  const columns = [...new Set(features.flatMap((feature) => Object.keys(feature.properties)))];
  return (
    <ScrollArea type="auto">
      <Table fz="xs" striped data-testid="listing-sample">
        <Table.Thead>
          <Table.Tr>
            {columns.map((column) => (
              <Table.Th key={column}>{column}</Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {features.map((feature) => (
            <Table.Tr key={feature.id}>
              {columns.map((column) => (
                <Table.Td key={column} style={{ whiteSpace: 'nowrap' }}>
                  {cellText(feature.properties[column])}
                </Table.Td>
              ))}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </ScrollArea>
  );
}

const SAMPLE_FEATURES = 10;

function ListingDetails({ listing }: { listing: DatasetListing }) {
  const [sample, setSample] = useState<BranchFeature[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const licenseLink = webLink(listing.license_url);

  useEffect(() => {
    let active = true;
    showCoverage(listing);
    fetchBranchSample(listing.branch_id, SAMPLE_FEATURES)
      .then((features) => active && setSample(features))
      .catch((reason) => active && setError(message(reason)));
    return () => {
      active = false;
      hideCoverage();
    };
  }, [listing]);

  async function addToMap() {
    setDrawing(true);
    setError(null);
    try {
      const drawn = await drawDatasetBranch(listing, listing.branch_id, null);
      const added = `Added ${drawn.featureCount.toLocaleString('en')} features.`;
      const limits = [
        ...(drawn.isTiled ? [BRANCH_TILES_NOTE] : []),
        ...(drawn.isTruncated ? [BRANCH_TRUNCATED_NOTE] : []),
      ];
      setNote([added, ...limits].join(' '));
    } catch (reason) {
      setError(message(reason));
    } finally {
      setDrawing(false);
    }
  }

  return (
    <Stack gap={6} mt={6}>
      <Text size="xs">
        Licence:{' '}
        {licenseLink ? (
          <Anchor href={licenseLink} target="_blank" rel="noopener noreferrer" size="xs">
            {listing.license}
          </Anchor>
        ) : (
          listing.license
        )}
      </Text>
      <Text size="xs" c="dimmed">
        {listing.attribution}
      </Text>
      {sample && <SampleTable features={sample} />}
      {!sample && !error && <PanelSkeleton />}
      <Button size="xs" color="violet" onClick={addToMap} loading={drawing}>
        Add to map
      </Button>
      {note && <Text size="xs">{note}</Text>}
      {error && (
        <Text size="xs" c="red">
          {error}
        </Text>
      )}
    </Stack>
  );
}

export function ListingsPanel({ onClose }: { onClose: () => void }) {
  const [words, setWords] = useState('');
  const [search, setSearch] = useState({ words: '', inView: false });
  const [listings, setListings] = useState<DatasetListing[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    setSelectedId(null);
    searchListings(search.words, { inView: search.inView })
      .then((found) => active && setListings(found))
      .catch((reason) => {
        if (!active) return;
        setListings([]);
        setError(message(reason));
      });
    return () => {
      active = false;
    };
  }, [search]);

  return (
    <PanelCard width={360} maxHeight="80vh" testId="listings-panel">
      <PanelHeader icon={<IconDatabaseSearch size={16} />} title="Datasets" onClose={onClose} />
      <Stack gap="xs">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setSearch({ words, inView: search.inView });
          }}
        >
          <Group gap="xs" wrap="nowrap">
            <TextInput
              size="xs"
              flex={1}
              aria-label="Search datasets"
              placeholder="toronto zoning"
              value={words}
              onChange={(event) => setWords(event.currentTarget.value)}
            />
            <Button size="xs" type="submit" leftSection={<IconSearch size={14} />}>
              Search
            </Button>
          </Group>
        </form>
        <Switch
          size="xs"
          label="Only datasets in this map view"
          checked={search.inView}
          onChange={(event) => setSearch({ words, inView: event.currentTarget.checked })}
        />

        {error && (
          <Text size="xs" c="red">
            {error}
          </Text>
        )}
        {!listings && !error && <PanelSkeleton />}
        {listings?.length === 0 && !error && <PanelEmptyState message="No published dataset matches." />}
        {listings?.length === MAXIMUM_LISTINGS && (
          <Text size="xs" c="dimmed">
            Only the first {MAXIMUM_LISTINGS} are listed. Add a word to narrow the search.
          </Text>
        )}

        {listings?.map((listing) => (
          <Paper key={listing.id} p="xs" withBorder data-testid="listing">
            <UnstyledButton
              w="100%"
              aria-expanded={listing.id === selectedId}
              onClick={() => setSelectedId(listing.id === selectedId ? null : listing.id)}
            >
              <Group gap="xs" wrap="nowrap">
                <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
                  {listing.name}
                </Text>
                {listing.visibility === 'private' && (
                  <Badge size="xs" variant="light" color="gray">
                    private
                  </Badge>
                )}
              </Group>
              <Text size="xs" lineClamp={1} title={listing.description}>
                {listing.description}
              </Text>
              <Text size="xs" c="dimmed">
                {listing.license}
              </Text>
              <Text size="xs" c="dimmed">
                {listing.feature_count.toLocaleString('en')} features, version {listing.version}, published{' '}
                {listing.published_at.slice(0, 10)}
                {listing.changed_since_version && ', edited since'}
              </Text>
            </UnstyledButton>
            {listing.id === selectedId && <ListingDetails listing={listing} />}
          </Paper>
        ))}
      </Stack>
    </PanelCard>
  );
}
