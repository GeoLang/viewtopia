import { useState } from 'react';
import { ActionIcon, Button, Group, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { IconBooks, IconChevronDown, IconChevronRight, IconFolder, IconRefresh } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { PanelEmptyState, PanelSkeleton } from '../../components/PanelStates';
import { useProjectsStore } from '../../projects/projectsStore';
import { hasEveryWord } from '../dataSources/serviceListing';
import { addEntryToMap } from './addEntry';
import { catalogueRows, type CatalogueRow } from './catalogueEdits';
import { isFolder, type CatalogueEntry, type CatalogueFolder, type CatalogueItem, type TwinPageContent } from './content';
import { layerWithSource, useDescribedLayers } from './layerSources';
import { MarkdownText } from './MarkdownText';
import { showStartView } from './startView';
import { useTwinDraft } from './useTwinDraft';

const LEVEL_INDENT = 16;
const NO_FOLDERS: ReadonlySet<string> = new Set();

const failureText = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

function EntryDetails({ entry, isOnMap }: { entry: CatalogueEntry; isOnMap: boolean }) {
  const [isAdding, setIsAdding] = useState(false);
  const [outcome, setOutcome] = useState<{ text: string; hasFailed: boolean } | null>(null);

  const add = async () => {
    setIsAdding(true);
    setOutcome(null);
    try {
      setOutcome({ text: await addEntryToMap(entry), hasFailed: false });
    } catch (failure) {
      setOutcome({ text: `This layer is not available at the moment. ${failureText(failure)}`, hasFailed: true });
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <Stack gap={4} py={4} data-testid="entry-details">
      <MarkdownText text={entry.description} />
      {entry.credit && (
        <Text size="xs" c="dimmed">
          Credit: {entry.credit}
        </Text>
      )}
      {entry.licence && <MarkdownText label="Licence:" text={entry.licence} />}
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
  return (
    <>
      <UnstyledButton w="100%" py={4} aria-expanded={isOpen} onClick={onToggle} data-testid={isFolder(item) ? 'catalogue-folder' : 'catalogue-entry'}>
        <Group gap={4} wrap="nowrap">
          <Chevron size={14} style={{ flexShrink: 0 }} />
          {isFolder(item) && <IconFolder size={14} style={{ flexShrink: 0 }} />}
          <Stack gap={0} miw={0}>
            <Text size="sm" fw={isFolder(item) ? 600 : undefined} style={{ overflowWrap: 'anywhere' }}>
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

function Catalogue({ content }: { content: TwinPageContent }) {
  const [words, setWords] = useState('');
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const layers = useDescribedLayers();
  const { organisation, title, introduction, catalogue } = content;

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
      <div>
        {organisation && (
          <Text size="xs" c="dimmed">
            {organisation}
          </Text>
        )}
        {title && <Text fw={600}>{title}</Text>}
        <MarkdownText text={introduction} />
      </div>
      <StartViewButton content={content} />
      <TextInput
        size="xs"
        aria-label="Search the catalogue"
        placeholder="Search names and descriptions"
        value={words}
        onChange={(event) => setWords(event.currentTarget.value)}
      />
      {catalogue.length === 0 && (
        <PanelEmptyState message="This project has no catalogue yet. An editor makes it under Public page in the project menu." />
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

function ProjectCatalogue({ projectId }: { projectId: string }) {
  const { content, readProblem } = useTwinDraft(projectId);
  if (readProblem) {
    return (
      <Text size="xs" c="red">
        The catalogue could not be read. {readProblem}
      </Text>
    );
  }
  return content ? <Catalogue content={content} /> : <PanelSkeleton />;
}

export function ProjectCataloguePanel({ onClose }: { onClose: () => void }) {
  const [reads, setReads] = useState(0);
  const project = useProjectsStore((s) => s.items.find(({ id }) => id === s.activeProjectId));
  const readAgain = (
    <ActionIcon size="sm" variant="subtle" color="gray" title="Read the catalogue again" aria-label="Read the catalogue again" onClick={() => setReads(reads + 1)}>
      <IconRefresh size={14} />
    </ActionIcon>
  );
  return (
    <PanelCard width={360} maxHeight="80vh" testId="project-catalogue-panel">
      <PanelHeader icon={<IconBooks size={16} />} title="Catalogue" onClose={onClose} actions={project && readAgain} />
      {project ? (
        <ProjectCatalogue key={`${project.id} ${reads}`} projectId={project.id} />
      ) : (
        <PanelEmptyState message="Sign in and open a project to see its catalogue." />
      )}
    </PanelCard>
  );
}
