import { useEffect, useState } from 'react';
import { Button, Stack, Text } from '@mantine/core';
import { IconFolderPlus } from '@tabler/icons-react';
import { PanelEmptyState } from '../../components/PanelStates';
import { randomUuid } from '../../lib/randomUuid';
import { listReadyAssets } from '../../lib/tiletopiaAssets';
import { useDatasetRecords } from '../datasetAccess/useDatasetRecords';
import { AddEntries } from './AddEntries';
import { addItem, findItem, moveItem, removeItem } from './catalogueEdits';
import { CatalogueTree } from './CatalogueTree';
import { entriesIn, isFolder, type CatalogueEntry, type CatalogueItem, type TwinPageContent } from './content';
import { ItemForm } from './ItemForm';
import type { SavePage } from './useTwinDraft';

function useClosedAssetIds(hasAssets: boolean): string[] {
  const [closedIds, setClosedIds] = useState<string[]>([]);
  useEffect(() => {
    if (!hasAssets) return;
    let isCurrent = true;
    listReadyAssets().then(
      (assets) => isCurrent && setClosedIds(assets.filter(({ isPublic }) => !isPublic).map(({ id }) => id)),
      (failure: unknown) => console.warn('could not check which assets of the catalogue are public', failure),
    );
    return () => {
      isCurrent = false;
    };
  }, [hasAssets]);
  return closedIds;
}

function useWarnings(projectId: string, entries: CatalogueEntry[]): ReadonlyMap<string, string> {
  const datasetIds = entries.flatMap(({ source }) => (source.kind === 'dataset' ? [source.dataset_id] : []));
  const { readable } = useDatasetRecords(datasetIds);
  const closedAssetIds = useClosedAssetIds(entries.some(({ source }) => source.kind === 'asset'));

  const warningOf = ({ source }: CatalogueEntry): string | null => {
    if (source.kind === 'asset' && closedAssetIds.includes(source.asset_id)) {
      return 'Only you can open it. The lock in the Assets panel makes the asset public.';
    }
    if (source.kind !== 'dataset' || !readable) return null;
    const dataset = readable.find(({ id }) => id === source.dataset_id);
    if (!dataset) return 'The dataset was deleted, or you have no access to it.';
    if (dataset.visibility === 'public' || dataset.project_id === projectId) return null;
    return 'Other members cannot open it. The dataset is private: attach it to the project under Manage Datasets.';
  };
  return new Map(
    entries.flatMap((entry) => {
      const warning = warningOf(entry);
      return warning ? [[entry.id, warning] as const] : [];
    }),
  );
}

interface CatalogueTabProps {
  projectId: string;
  content: TwinPageContent;
  isSaving: boolean;
  save: SavePage;
}

export function CatalogueTab({ projectId, content: { catalogue }, isSaving, save }: CatalogueTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const warnings = useWarnings(projectId, entriesIn(catalogue));
  const selected = selectedId === null ? undefined : findItem(catalogue, selectedId);
  const openFolder = selected && isFolder(selected) ? selected : null;

  const add = (item: CatalogueItem) => save((page) => addItem(page, item, openFolder?.id ?? null));
  const addFolder = async () => {
    const folder = { id: randomUuid(), name: 'New folder', description: '', children: [] };
    if ((await add(folder)).state === 'saved') setSelectedId(folder.id);
  };

  return (
    <Stack gap="xs">
      <Button.Group>
        <Button size="xs" variant="default" fullWidth leftSection={<IconFolderPlus size={14} />} onClick={() => void addFolder()}>
          New folder
        </Button>
        <Button size="xs" variant={isAdding ? 'light' : 'default'} fullWidth aria-expanded={isAdding} onClick={() => setIsAdding(!isAdding)}>
          Add entries
        </Button>
      </Button.Group>
      <Text size="xs" c="dimmed" data-testid="add-place">
        {openFolder ? `New items go into ${openFolder.name}.` : 'New items go to the end. Select a folder to put them into it.'}
      </Text>
      {isAdding && <AddEntries projectId={projectId} onAdd={add} />}
      {catalogue.length === 0 && <PanelEmptyState message="The catalogue is empty." />}
      <CatalogueTree
        catalogue={catalogue}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onMove={(id, place) => void save((page) => moveItem(page, id, place))}
        warnings={warnings}
      >
        {selected && (
          <ItemForm
            key={selected.id}
            projectId={projectId}
            item={selected}
            isSaving={isSaving}
            save={save}
            onRemove={() => void save((page) => removeItem(page, selected.id))}
          />
        )}
      </CatalogueTree>
    </Stack>
  );
}
