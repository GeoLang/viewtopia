import { useState } from 'react';
import { Button, Checkbox, Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import type { ImportStatus } from '../../lib/importFiles';
import { getViewBounds, type ViewBounds } from '../../lib/viewBounds';
import { addressFailureText } from '../dataSources/serviceListing';
import { openCswServer } from './csw';
import { DatasetRow } from './DatasetRow';
import { FileTooLargeError, withoutRepeats, type OpenDataFile, type OpenDataPortal, type OpenDataset, type ServiceToOpen } from './openData';
import { CATALOGUE_SERVERS, cswPortal, DATASET_PORTALS, searchOpenData, STATISTICS_PORTALS, type OpenDataResults } from './portals';

const ALL_PORTALS = 'All portals';
const OTHER_SERVER = 'Another catalogue server';
const OPEN_DATA_PORTALS = [...STATISTICS_PORTALS, ...DATASET_PORTALS];
const names = (portals: OpenDataPortal[]) => portals.map(({ name }) => name);
const PORTAL_CHOICES = [
  ALL_PORTALS,
  { group: 'Statistics by country and region', items: names(STATISTICS_PORTALS) },
  { group: 'Maps and places', items: names(DATASET_PORTALS) },
  { group: 'Catalogue servers (CSW), not in All portals', items: [...names(CATALOGUE_SERVERS), OTHER_SERVER] },
];

function addFailure(failure: unknown): string {
  // fetch throws a TypeError without a reason when the server does not allow other sites
  if (failure instanceof TypeError) {
    return 'The server does not let the viewer read it. Choose another file of the dataset if it has one, or open the dataset by its title, download a file and drop it on the map.';
  }
  const reason = failure instanceof Error ? failure.message : String(failure);
  return failure instanceof FileTooLargeError
    ? `${reason} Download it by the title of the dataset, and drop it on the map to have it tiled on the server.`
    : reason;
}

export function OpenDataTab({ onOpenService }: { onOpenService: (service: ServiceToOpen) => void }) {
  const [words, setWords] = useState('');
  const [portalName, setPortalName] = useState(ALL_PORTALS);
  const [serverAddress, setServerAddress] = useState('');
  const [otherServer, setOtherServer] = useState<OpenDataPortal | null>(null);
  const [isViewOnly, setIsViewOnly] = useState(false);
  const [searchedBounds, setSearchedBounds] = useState<ViewBounds | null>(null);
  const [found, setFound] = useState<OpenDataResults | null>(null);
  const [page, setPage] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [addingIds, setAddingIds] = useState<string[]>([]);
  const [status, setStatus] = useState<ImportStatus | null>(null);

  const chosenPortals = (chosen: string): OpenDataPortal[] => {
    if (chosen === ALL_PORTALS) return OPEN_DATA_PORTALS;
    if (chosen === OTHER_SERVER) return otherServer ? [otherServer] : [];
    return [...OPEN_DATA_PORTALS, ...CATALOGUE_SERVERS].filter(({ name }) => name === chosen);
  };
  const [chosenPortal] = chosenPortals(portalName);
  const canSearchView = portalName !== ALL_PORTALS && chosenPortal?.searchesMapView === true;

  const searchPage = async (portals: OpenDataPortal[], wantedPage: number, bounds: ViewBounds | null) => {
    if (words.trim() === '' || portals.length === 0) return;
    setIsSearching(true);
    setStatus(null);
    setSearchedBounds(bounds);
    const results = await searchOpenData(portals, words.trim(), wantedPage, bounds);
    setFound((earlier) => {
      const shown = wantedPage > 0 && earlier ? earlier.datasets : [];
      return { ...results, datasets: withoutRepeats([...shown, ...results.datasets]) };
    });
    setPage(wantedPage);
    setIsSearching(false);
  };

  const search = (portals: OpenDataPortal[], viewOnly: boolean) =>
    searchPage(portals, 0, viewOnly && portals.length === 1 && portals[0].searchesMapView ? getViewBounds() : null);

  const openServer = async () => {
    setIsSearching(true);
    setStatus(null);
    setFound(null);
    setOtherServer(null);
    try {
      const portal = cswPortal(await openCswServer(serverAddress));
      setOtherServer(portal);
      await search([portal], isViewOnly);
    } catch (failure) {
      setStatus({ text: addressFailureText(failure), failed: true });
    } finally {
      setIsSearching(false);
    }
  };

  const add = async (dataset: OpenDataset, file: OpenDataFile) => {
    setAddingIds((ids) => [...ids, dataset.id]);
    setStatus(null);
    try {
      const added = await file.addToMap();
      if ('serviceToOpen' in added) onOpenService(added.serviceToOpen);
      else setStatus(added);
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
          void search(chosenPortals(portalName), isViewOnly);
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
          <Button type="submit" size="xs" color="violet" loading={isSearching} disabled={words.trim() === '' || !chosenPortal}>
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
          setFound(null);
          void search(chosenPortals(chosen), isViewOnly);
        }}
      />
      {portalName === OTHER_SERVER && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void openServer();
          }}
        >
          <Group gap="xs" align="flex-end" wrap="nowrap">
            <TextInput
              flex={1}
              size="xs"
              label="Address of the catalogue server"
              description={otherServer ? otherServer.name : 'CSW 2.0.2'}
              placeholder="https://www.geocat.ch/geonetwork/srv/eng/csw"
              value={serverAddress}
              onChange={(event) => setServerAddress(event.currentTarget.value)}
            />
            <Button type="submit" size="xs" variant="default" loading={isSearching} disabled={serverAddress.trim() === ''}>
              Open
            </Button>
          </Group>
        </form>
      )}
      {canSearchView && (
        <Checkbox
          size="xs"
          label="Only in the map view"
          checked={isViewOnly}
          onChange={(event) => {
            setIsViewOnly(event.currentTarget.checked);
            void search(chosenPortals(portalName), event.currentTarget.checked);
          }}
        />
      )}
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
          buttonText="Add"
          isAdding={addingIds.includes(dataset.id)}
          onAdd={(file) => void add(dataset, file)}
        />
      ))}
      {found?.hasMore && (
        <Button size="xs" variant="default" loading={isSearching} onClick={() => void searchPage(chosenPortals(portalName), page + 1, searchedBounds)}>
          Show more
        </Button>
      )}
    </Stack>
  );
}
