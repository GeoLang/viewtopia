import { useEffect, useState } from 'react';
import { Button, Stack, Text } from '@mantine/core';
import { PanelSkeleton } from '../../components/PanelStates';
import type { ImportStatus } from '../../lib/importFiles';
import { DatasetRow } from '../openData/DatasetRow';
import { withoutRepeats, type OpenDataFile, type OpenDataPage, type OpenDataset, type ServiceToOpen } from '../openData/openData';
import type { PortalSource } from './content';
import { openPortal, type OpenedPortal } from './openPortal';
import { notAvailableText } from './notAvailableText';

interface PortalRowProps {
  dataset: OpenDataset;
  // the id of the dataset that is being added
  addingId: string | null;
  setAddingId: (id: string | null) => void;
}

function PortalRow({ dataset, addingId, setAddingId }: PortalRowProps) {
  const [outcome, setOutcome] = useState<ImportStatus | null>(null);
  const [openedService, setOpenedService] = useState<ServiceToOpen | null>(null);
  const isList = dataset.files[0].opensList === true;

  const add = async (file: OpenDataFile) => {
    setAddingId(dataset.id);
    setOutcome(null);
    try {
      const added = await file.addToMap();
      if ('serviceToOpen' in added) setOpenedService(added.serviceToOpen);
      else setOutcome(added.failed ? { ...added, text: notAvailableText('layer', added.text) } : added);
    } catch (failure) {
      setOutcome({ text: notAvailableText('layer', failure), failed: true });
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div>
      <DatasetRow
        dataset={{ ...dataset, place: dataset.publisher ?? dataset.place }}
        buttonText={openedService ? 'Close' : isList ? 'Open' : 'Add'}
        isAdding={addingId === dataset.id}
        isDisabled={addingId !== null}
        onAdd={(file) => (openedService ? setOpenedService(null) : void add(file))}
      />
      {outcome && (
        <Text size="xs" c={outcome.failed ? 'red' : 'dimmed'} data-testid="entry-outcome">
          {outcome.text}
        </Text>
      )}
      {openedService && (
        <Stack gap={4} pl="sm" mt={4} style={{ borderLeft: '1px solid var(--mantine-color-dark-4)' }}>
          {!isList && (
            <Text size="xs" c="dimmed">
              Choose the layer of the dataset in the list.
            </Text>
          )}
          <PortalContent
            source={{ kind: 'portal', type: 'map_service', url: openedService.address, query: '' }}
            credit={openedService.credit}
          />
        </Stack>
      )}
    </div>
  );
}

interface ShownRows extends OpenDataPage {
  portal: OpenedPortal;
  page: number;
}

export function PortalContent({ source, credit }: { source: PortalSource; credit: string }) {
  const [shown, setShown] = useState<ShownRows | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const { type, url, query } = source;

  useEffect(() => {
    let isCurrent = true;
    const readFirstPage = async () => {
      const portal = await openPortal({ kind: 'portal', type, url, query }, credit);
      return { ...(await portal.readPage(0)), portal, page: 0 };
    };
    readFirstPage().then(
      (read) => isCurrent && setShown(read),
      (failure: unknown) => isCurrent && setProblem(notAvailableText('list', failure)),
    );
    return () => {
      isCurrent = false;
    };
  }, [type, url, query, credit]);

  const showMore = async ({ portal, page, datasets }: ShownRows) => {
    setIsReading(true);
    setProblem(null);
    try {
      const next = await portal.readPage(page + 1);
      setShown({ portal, page: page + 1, hasMore: next.hasMore, datasets: withoutRepeats([...datasets, ...next.datasets]) });
    } catch (failure) {
      setProblem(notAvailableText('list', failure));
    } finally {
      setIsReading(false);
    }
  };

  return (
    <Stack gap="xs" data-testid="portal-content">
      {!shown && !problem && <PanelSkeleton />}
      {shown?.datasets.length === 0 && (
        <Text size="xs" c="dimmed">
          Nothing found that the map can show
        </Text>
      )}
      {shown?.datasets.map((dataset) => (
        <PortalRow key={dataset.id} dataset={dataset} addingId={addingId} setAddingId={setAddingId} />
      ))}
      {problem && (
        <Text size="xs" c="red" data-testid="portal-problem">
          {problem}
        </Text>
      )}
      {shown?.hasMore && (
        <Button size="xs" variant="default" loading={isReading} onClick={() => void showMore(shown)}>
          Show more
        </Button>
      )}
    </Stack>
  );
}
