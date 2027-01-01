import { useState } from 'react';
import { Button, Group, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconChevronRight, IconFolder, IconFolderSymlink } from '@tabler/icons-react';
import { PanelEmptyState } from '../../components/PanelStates';
import { downloadBytes } from '../../lib/downloadBytes';
import { hasEveryWord } from '../dataSources/serviceListing';
import { addEntryToMap } from './addEntry';
import { readCatalogueFile } from './catalogueFiles';
import { catalogueRows, type CatalogueRow } from './catalogueEdits';
import { isFolder, type CatalogueEntry, type CatalogueFolder, type CatalogueItem, type FileSource, type TwinPageContent } from './content';
import { layerWithSource, useDescribedLayers } from './layerSources';
import { MarkdownText } from './MarkdownText';
import { notAvailableText } from './notAvailableText';
import { PortalContent } from './PortalContent';
import { showStartView } from './startView';

const LEVEL_INDENT = 16;
const NO_FOLDERS: ReadonlySet<string> = new Set();

function AddToMap({ entry, isOnMap }: { entry: CatalogueEntry; isOnMap: boolean }) {
  const [isAdding, setIsAdding] = useState(false);
  const [outcome, setOutcome] = useState<{ text: string; hasFailed: boolean } | null>(null);

  const add = async () => {
    setIsAdding(true);
    setOutcome(null);
    try {
      setOutcome({ text: await addEntryToMap(entry), hasFailed: false });
    } catch (failure) {
      setOutcome({ text: notAvailableText('layer', failure), hasFailed: true });
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <>
      <Group>
        <Button size="compact-xs" color="violet" loading={isAdding} disabled={isOnMap} onClick={() => void add()}>
          {isOnMap ? 'On the map' : 'Add to map'}
        </Button>
      </Group>
      {outcome && (
        <Text size="xs" c={outcome.hasFailed ? 'red' : 'dimmed'} data-testid="entry-outcome">
          {outcome.text}
        </Text>
      )}
    </>
  );
}

function DownloadPdf({ name, source }: { name: string; source: FileSource }) {
  const [isReading, setIsReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const download = async () => {
    setIsReading(true);
    setProblem(null);
    try {
      const file = await readCatalogueFile(source);
      downloadBytes(new Uint8Array(file), `${name.replace(/[/\\]/g, '_')}.pdf`, 'application/pdf');
    } catch (failure) {
      setProblem(notAvailableText('file', failure));
    } finally {
      setIsReading(false);
    }
  };

  return (
    <>
      <Group>
        <Button size="compact-xs" color="violet" loading={isReading} onClick={() => void download()}>
          Download PDF
        </Button>
      </Group>
      {problem && (
        <Text size="xs" c="red" data-testid="entry-outcome">
          {problem}
        </Text>
      )}
    </>
  );
}

function EntryDetails({ entry, isOnMap }: { entry: CatalogueEntry; isOnMap: boolean }) {
  const { name, description, credit, licence, source } = entry;
  const isPdf = source.kind === 'file' && source.format === 'pdf';
  return (
    <Stack gap={4} py={4} data-testid="entry-details">
      <MarkdownText text={description} />
      {credit && (
        <Text size="xs" c="dimmed">
          Credit: {credit}
        </Text>
      )}
      {licence && <MarkdownText label="Licence:" text={licence} />}
      {source.kind === 'portal' && (
        <div style={{ paddingLeft: LEVEL_INDENT }}>
          <PortalContent source={source} credit={credit} />
        </div>
      )}
      {isPdf && <DownloadPdf name={name} source={source} />}
      {source.kind !== 'portal' && !isPdf && <AddToMap entry={entry} isOnMap={isOnMap} />}
    </Stack>
  );
}

interface ItemRowProps {
  item: CatalogueItem;
  isOpen: boolean;
  onToggle: () => void;
  isOnMap: boolean;
  folderNames: string;
}

function ItemRow({ item, isOpen, onToggle, isOnMap, folderNames }: ItemRowProps) {
  const Chevron = isOpen ? IconChevronDown : IconChevronRight;
  const isPortal = !isFolder(item) && item.source.kind === 'portal';
  return (
    <>
      <UnstyledButton w="100%" py={4} aria-expanded={isOpen} onClick={onToggle} data-testid={isFolder(item) ? 'catalogue-folder' : 'catalogue-entry'}>
        <Group gap={4} wrap="nowrap">
          <Chevron size={14} style={{ flexShrink: 0 }} />
          {isFolder(item) && <IconFolder size={14} style={{ flexShrink: 0 }} />}
          {isPortal && <IconFolderSymlink size={14} style={{ flexShrink: 0 }} />}
          <Stack gap={0} miw={0}>
            <Text size="sm" fw={isFolder(item) || isPortal ? 600 : undefined} style={{ overflowWrap: 'anywhere' }}>
              {item.name}
            </Text>
            {folderNames && (
              <Text size="xs" c="dimmed" truncate>
                {folderNames}
              </Text>
            )}
          </Stack>
        </Group>
      </UnstyledButton>
      {isOpen && isFolder(item) && <MarkdownText text={item.description} />}
      {isOpen && !isFolder(item) && <EntryDetails entry={item} isOnMap={isOnMap} />}
    </>
  );
}

interface FoundEntry {
  entry: CatalogueEntry;
  folderNames: string;
}

function foundEntries(items: CatalogueItem[], words: string, folders: CatalogueFolder[] = []): FoundEntry[] {
  return items.flatMap((item) => {
    if (isFolder(item)) return foundEntries(item.children, words, [...folders, item]);
    const folderTexts = folders.map(({ name, description }) => `${name} ${description}`).join(' ');
    if (!hasEveryWord(`${item.name} ${item.description} ${folderTexts}`, words)) return [];
    return [{ entry: item, folderNames: folders.map(({ name }) => name).join(' / ') }];
  });
}

function StartViewButton({ content }: { content: TwinPageContent }) {
  const [isOpening, setIsOpening] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const { start } = content;
  if (!start) return null;
  const open = async () => {
    setIsOpening(true);
    setProblems(await showStartView(content, start));
    setIsOpening(false);
  };
  return (
    <Stack gap={4}>
      <Button size="xs" variant="default" loading={isOpening} onClick={() => void open()}>
        Go to the start view
      </Button>
      {problems.map((problem) => (
        <Text key={problem} size="xs" c="red">
          {problem}
        </Text>
      ))}
    </Stack>
  );
}

export function Catalogue({ content, emptyText }: { content: TwinPageContent; emptyText: string }) {
  const [words, setWords] = useState('');
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const layers = useDescribedLayers();
  const { catalogue } = content;

  const rowOf = (item: CatalogueItem, folderNames = '') => (
    <ItemRow
      item={item}
      isOpen={openIds.has(item.id)}
      onToggle={() => {
        const others = [...openIds].filter((id) => id !== item.id);
        setOpenIds(new Set(openIds.has(item.id) ? others : [...others, item.id]));
      }}
      isOnMap={!isFolder(item) && layerWithSource(layers, item.source) !== undefined}
      folderNames={folderNames}
    />
  );
  const rows = catalogueRows(catalogue, NO_FOLDERS);
  const isShown = ({ folderId }: CatalogueRow): boolean => {
    const parent = rows.find(({ item }) => item.id === folderId);
    return !parent || (openIds.has(parent.item.id) && isShown(parent));
  };
  const found = words.trim() === '' ? null : foundEntries(catalogue, words);

  return (
    <Stack gap="xs">
      <StartViewButton content={content} />
      <TextInput
        size="xs"
        aria-label="Search the catalogue"
        placeholder="Search names and descriptions"
        value={words}
        onChange={(event) => setWords(event.currentTarget.value)}
      />
      {catalogue.length === 0 && (
        <PanelEmptyState message={emptyText} />
      )}
      {found?.length === 0 && catalogue.length > 0 && <PanelEmptyState message="Nothing in the catalogue matches." />}
      <div>
        {found
          ? found.map(({ entry, folderNames }) => <div key={entry.id}>{rowOf(entry, folderNames)}</div>)
          : rows.filter(isShown).map(({ item, level }) => (
              <div key={item.id} style={{ paddingLeft: level * LEVEL_INDENT }}>
                {rowOf(item)}
              </div>
            ))}
      </div>
    </Stack>
  );
}
