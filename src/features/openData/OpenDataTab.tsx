import { useState } from 'react';
import { Anchor, Button, Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import type { ImportStatus } from '../../lib/importFiles';
import { StatisticsChoices } from '../statistics/StatisticsChoices';
import type { OpenDataFile, OpenDataPortal, OpenDataset } from './openData';
import { DATASET_PORTALS, searchOpenData, STATISTICS_PORTALS, type OpenDataResults } from './portals';

const ALL_PORTALS = 'All portals';
const OPEN_DATA_PORTALS = [...STATISTICS_PORTALS, ...DATASET_PORTALS];
const names = (portals: OpenDataPortal[]) => portals.map(({ name }) => name);
const PORTAL_CHOICES = [
  ALL_PORTALS,
  { group: 'Statistics by country and region', items: names(STATISTICS_PORTALS) },
  { group: 'Maps and places', items: names(DATASET_PORTALS) },
];

interface DatasetRowProps {
  dataset: OpenDataset;
  isAdding: boolean;
  onAdd: (file: OpenDataFile) => void;
}

function DatasetRow({ dataset, isAdding, onAdd }: DatasetRowProps) {
  const [fileIndex, setFileIndex] = useState(0);
  const [isChoosing, setIsChoosing] = useState(false);
  const { title, place, publisher, summary, pageUrl, files, openTable } = dataset;
  return (
    <Stack gap={2} data-testid="open-dataset">
      <Group gap="xs" wrap="nowrap" justify="space-between">
        <Anchor size="sm" lineClamp={1} href={pageUrl} target="_blank" rel="noreferrer">
          {title}
        </Anchor>
        {openTable ? (
          <Button size="compact-xs" color="violet" variant="light" style={{ flexShrink: 0 }} aria-label={`Choose values of ${title}`} onClick={() => setIsChoosing(!isChoosing)}>
            {isChoosing ? 'Close' : 'Choose'}
          </Button>
        ) : (
          <Button size="compact-xs" color="violet" style={{ flexShrink: 0 }} loading={isAdding} aria-label={`Add ${title}`} onClick={() => onAdd(files[fileIndex])}>
            Add
          </Button>
        )}
      </Group>
      <Text size="xs" c="dimmed" truncate>
        {publisher && publisher !== place ? `${place}, ${publisher}` : place}
      </Text>
      {summary && (
        <Text size="xs" c="dimmed" lineClamp={2}>
          {summary}
        </Text>
      )}
      {files.length === 1 && files[0].label !== 'Rows' && (
        <Text size="xs" c="dimmed" truncate>
          {files[0].label}
        </Text>
      )}
      {files.length > 1 && (
        <Select
          size="xs"
          aria-label={`File of ${title}`}
          allowDeselect={false}
          data={files.map(({ label }, index) => ({ value: String(index), label }))}
          value={String(fileIndex)}
          onChange={(chosen) => setFileIndex(Number(chosen))}
        />
      )}
      {openTable && isChoosing && <StatisticsChoices officeName={place} openTable={openTable} />}
    </Stack>
  );
}

function addFailure(failure: unknown): string {
  // fetch throws a TypeError without a reason when the server does not allow other sites
  if (failure instanceof TypeError) {
    return 'The portal does not let the viewer read this file. Open the dataset by its title, download the file and drop it on the map.';
  }
  return failure instanceof Error ? failure.message : String(failure);
}

export function OpenDataTab() {
  const [words, setWords] = useState('');
  const [portalName, setPortalName] = useState(ALL_PORTALS);
  const [found, setFound] = useState<OpenDataResults | null>(null);
  const [page, setPage] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [addingIds, setAddingIds] = useState<string[]>([]);
  const [status, setStatus] = useState<ImportStatus | null>(null);

  const search = async (searchedPortal: string, wantedPage = 0) => {
    if (words.trim() === '') return;
    setIsSearching(true);
    setStatus(null);
    const portals = OPEN_DATA_PORTALS.filter(({ name }) => searchedPortal === ALL_PORTALS || name === searchedPortal);
    const results = await searchOpenData(portals, words.trim(), wantedPage);
    setFound((earlier) => {
      const all = [...(wantedPage > 0 && earlier ? earlier.datasets : []), ...results.datasets];
      // two maps of a portal can draw the same dataset
      const datasets = all.filter(({ id }, at) => all.findIndex((other) => other.id === id) === at);
      return { ...results, datasets };
    });
    setPage(wantedPage);
    setIsSearching(false);
  };

  const add = async (dataset: OpenDataset, file: OpenDataFile) => {
    setAddingIds((ids) => [...ids, dataset.id]);
    setStatus(null);
    try {
      setStatus(await file.addToMap());
    } catch (failure) {
      setStatus({ text: `${dataset.title}: ${addFailure(failure)}`, failed: true });
    } finally {
      setAddingIds((ids) => ids.filter((id) => id !== dataset.id));
    }
  };

  return (
    <Stack gap="xs">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void search(portalName);
        }}
      >
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <TextInput
            flex={1}
            size="xs"
            label="Search the open data of governments"
            placeholder="zoning Los Angeles"
            leftSection={<IconSearch size={14} />}
            value={words}
            onChange={(event) => setWords(event.currentTarget.value)}
          />
          <Button type="submit" size="xs" color="violet" loading={isSearching} disabled={words.trim() === ''}>
            Search
          </Button>
        </Group>
      </form>
      <Select
        size="xs"
        label="Portal"
        allowDeselect={false}
        data={PORTAL_CHOICES}
        value={portalName}
        onChange={(chosen) => {
          if (!chosen) return;
          setPortalName(chosen);
          void search(chosen);
        }}
      />
      {status && (
        <Text size="xs" c={status.failed ? 'red' : 'green'} data-testid="open-data-status">
          {status.text}
        </Text>
      )}
      {found && found.failures.length > 0 && (
        <Text size="xs" c="yellow">
          No answer from: {found.failures.join(', ')}
        </Text>
      )}
      {found?.datasets.length === 0 && (
        <Text size="xs" c="dimmed">
          Nothing found that the map can show
        </Text>
      )}
      {found?.datasets.map((dataset) => (
        <DatasetRow
          key={dataset.id}
          dataset={dataset}
          isAdding={addingIds.includes(dataset.id)}
          onAdd={(file) => void add(dataset, file)}
        />
      ))}
      {found?.hasMore && (
        <Button size="xs" variant="default" loading={isSearching} onClick={() => void search(portalName, page + 1)}>
          Show more
        </Button>
      )}
    </Stack>
  );
}
