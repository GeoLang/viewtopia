import { useEffect, useState } from 'react';
import { Badge, Button, Group, ScrollArea, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { PanelEmptyState, PanelSkeleton } from '../../components/PanelStates';
import { listLayers } from '../../lib/geoplumb';
import { listReadyAssets } from '../../lib/tiletopiaAssets';
import { useDrawStore } from '../../store/draw';
import { ServiceAddressForm } from '../dataSources/ServiceAddressForm';
import { hasEveryWord } from '../dataSources/serviceListing';
import { MAXIMUM_LISTINGS, searchListings } from '../listings/listings';
import { formatLabels, MOST_FILE_MEGABYTES } from './catalogueFiles';
import { FILE_FORMATS, type CatalogueEntry } from './content';
import { drawnLayer, isAddable, isCopied, useDescribedLayers } from './layerSources';
import type { SaveResult } from './useTwinDraft';
import { assetForm, entryFromAsset, entryFromFeatures, entryFromFile, entryFromLayer, entryFromListing, entryFromList, entryFromLiveLayer, entryFromService } from './newEntries';
import { PortalAddressForm } from './PortalAddressForm';
import { UploadFileButton } from './UploadFileButton';

const OPEN_TO_EVERYONE = 'Everyone can download all features and columns of this layer.';

type AddEntry = (entry: CatalogueEntry) => Promise<SaveResult>;

const failureText = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

interface ChoiceRowProps {
  name: string;
  details?: string;
  badge?: string;
  warning?: string;
  problem?: string;
  onAdd?: () => Promise<void>;
}

function ChoiceRow({ name, details, badge, warning, problem, onAdd }: ChoiceRowProps) {
  const [isAdding, setIsAdding] = useState(false);
  return (
    <Group gap="xs" wrap="nowrap" justify="space-between" data-testid="entry-choice">
      <Stack gap={0} miw={0}>
        <Text size="xs" truncate title={name}>
          {name}
        </Text>
        {details && (
          <Text size="xs" c="dimmed" truncate title={details}>
            {details}
          </Text>
        )}
        {warning && (
          <Text size="xs" c="orange">
            {warning}
          </Text>
        )}
        {problem && (
          <Text size="xs" c="dimmed">
            Cannot be added. {problem}
          </Text>
        )}
      </Stack>
      <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
        {badge && (
          <Badge size="xs" variant="light" color="gray">
            {badge}
          </Badge>
        )}
        {onAdd && (
          <Button
            size="compact-xs"
            color="violet"
            loading={isAdding}
            aria-label={`Add ${name}`}
            onClick={() => {
              setIsAdding(true);
              void onAdd().finally(() => setIsAdding(false));
            }}
          >
            Add
          </Button>
        )}
      </Group>
    </Group>
  );
}

interface ChoiceListProps<Choice> {
  read: () => Promise<Choice[]>;
  rowOf: (choice: Choice) => ChoiceRowProps & { id: string };
  emptyText: string;
  hasFilter: boolean;
}

function ChoiceList<Choice>({ read, rowOf, emptyText, hasFilter }: ChoiceListProps<Choice>) {
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [words, setWords] = useState('');

  useEffect(() => {
    let isCurrent = true;
    setProblem(null);
    read().then(
      (found) => isCurrent && setChoices(found),
      (failure: unknown) => isCurrent && setProblem(failureText(failure)),
    );
    return () => {
      isCurrent = false;
    };
  }, [read]);

  if (problem) {
    return (
      <Text size="xs" c="red">
        {problem}
      </Text>
    );
  }
  if (!choices) return <PanelSkeleton />;
  const rows = choices.map(rowOf).filter(({ name }) => hasEveryWord(name, words));
  return (
    <Stack gap="xs">
      {hasFilter && (
        <TextInput
          size="xs"
          aria-label="Filter by name"
          placeholder="Filter by name"
          value={words}
          onChange={(event) => setWords(event.currentTarget.value)}
        />
      )}
      {rows.length === 0 && <PanelEmptyState message={emptyText} />}
      <Choices rows={rows} />
    </Stack>
  );
}

function Choices({ rows }: { rows: (ChoiceRowProps & { id: string })[] }) {
  return (
    <ScrollArea.Autosize mah={280} type="auto" scrollbars="y" offsetScrollbars styles={{ content: { minWidth: 0 } }}>
      <Stack gap={8}>
        {rows.map(({ id, ...row }) => (
          <ChoiceRow key={id} {...row} />
        ))}
      </Stack>
    </ScrollArea.Autosize>
  );
}

interface MapLayerChoicesProps {
  projectId: string;
  add: (entry: Promise<CatalogueEntry>) => Promise<void>;
}

function MapLayerChoices({ projectId, add }: MapLayerChoicesProps) {
  const drawn = useDrawStore((s) => s.features);
  const onMap = useDescribedLayers();
  const layers = drawn.length === 0 ? onMap : [drawnLayer(drawn), ...onMap];
  if (layers.length === 0) return <PanelEmptyState message="The map has no layers." />;
  const rows = layers.map((layer) => {
    const { id, name } = layer;
    if (isCopied(layer)) return { id, name, warning: OPEN_TO_EVERYONE, onAdd: () => add(entryFromFeatures(projectId, layer)) };
    if (isAddable(layer)) return { id, name, onAdd: () => add(entryFromLayer(layer)) };
    return { id, name, problem: layer.problem };
  });
  return <Choices rows={rows} />;
}

function DatasetChoices({ addNow }: { addNow: AddEntry }) {
  const [words, setWords] = useState('');
  const [read, setRead] = useState(() => () => searchListings('', { inView: false }));
  return (
    <Stack gap="xs">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setRead(() => () => searchListings(words, { inView: false }));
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
      <ChoiceList
        read={read}
        hasFilter={false}
        emptyText="No published dataset matches."
        rowOf={(listing) => ({
          id: listing.id,
          name: listing.name,
          details: listing.description,
          badge: listing.visibility,
          onAdd: async () => void (await addNow(entryFromListing(listing))),
        })}
      />
      <Text size="xs" c="dimmed">
        At most {MAXIMUM_LISTINGS} are listed. A dataset without a published version can be added from the map.
      </Text>
    </Stack>
  );
}

const readLiveLayerNames = async () => (await listLayers()).filter(({ kind }) => kind === 'raster').map(({ name }) => name);

const CHOICES = [
  { value: 'map', label: 'Layers on the map' },
  { value: 'datasets', label: 'Published datasets' },
  { value: 'assets', label: 'Assets' },
  { value: 'live', label: 'Live layers of this server' },
  { value: 'service', label: 'Address of a map service' },
  { value: 'portal', label: 'Open data portal or catalogue server' },
  { value: 'file', label: 'File from this computer' },
] as const;
type ChoiceKind = (typeof CHOICES)[number]['value'];

export function AddEntries({ projectId, onAdd }: { projectId: string; onAdd: AddEntry }) {
  const [kind, setKind] = useState<ChoiceKind>('map');
  const [problem, setProblem] = useState<string | null>(null);

  const add = async (entry: Promise<CatalogueEntry>) => {
    setProblem(null);
    try {
      await onAdd(await entry);
    } catch (failure) {
      setProblem(failureText(failure));
    }
  };
  const addNamed = async (entry: CatalogueEntry) => {
    const { state } = await onAdd(entry);
    if (state !== 'saved') throw new Error('It was not added.');
    return `${entry.name} is in the catalogue`;
  };

  return (
    <Stack gap="xs" p="xs" style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }} data-testid="add-entries">
      <Select
        size="xs"
        label="Add from"
        allowDeselect={false}
        data={CHOICES}
        value={kind}
        onChange={(value) => {
          setProblem(null);
          if (value) setKind(value);
        }}
      />
      {kind === 'map' && <MapLayerChoices projectId={projectId} add={add} />}
      {kind === 'datasets' && <DatasetChoices addNow={onAdd} />}
      {kind === 'assets' && (
        <ChoiceList
          read={listReadyAssets}
          hasFilter
          emptyText="No asset matches."
          rowOf={(asset) => {
            const form = assetForm(asset);
            const about = { id: asset.id, name: asset.name, badge: asset.assetType };
            if (!form) return { ...about, problem: 'It is opened on the globe and is not a layer.' };
            return { ...about, onAdd: async () => void (await onAdd(entryFromAsset(asset, form))) };
          }}
        />
      )}
      {kind === 'live' && (
        <ChoiceList
          read={readLiveLayerNames}
          hasFilter
          emptyText="No live layer matches."
          rowOf={(name) => ({ id: name, name, onAdd: async () => void (await onAdd(entryFromLiveLayer(name))) })}
        />
      )}
      {kind === 'service' && (
        <ServiceAddressForm
          addAddress={async (name, url, type) => addNamed(entryFromService({ name, url, type }))}
          addRow={async ({ service }) => addNamed(entryFromService(service))}
          addList={async ({ title, address, words }) =>
            addNamed(entryFromList(title, { kind: 'portal', type: 'map_service', url: address, query: words }))
          }
        />
      )}
      {kind === 'portal' && <PortalAddressForm addEntry={addNamed} />}
      {kind === 'file' && (
        <>
          <Text size="xs" c="dimmed">
            {formatLabels(FILE_FORMATS)}, up to {MOST_FILE_MEGABYTES} MB. A CSV needs a longitude and a latitude column.
          </Text>
          <Text size="xs" c="orange">
            Everyone can download the whole file after the page is published.
          </Text>
          <UploadFileButton projectId={projectId} label="Choose a file" formats={FILE_FORMATS} onUploaded={(source, file) => addNamed(entryFromFile(source, file))} />
        </>
      )}
      {problem && (
        <Text size="xs" c="red" data-testid="add-problem">
          {problem}
        </Text>
      )}
    </Stack>
  );
}
