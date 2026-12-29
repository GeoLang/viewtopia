import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActionIcon, Box, Button, Group, ScrollArea, Stack, Text, TextInput } from '@mantine/core';
import { IconChevronDown, IconChevronRight, IconEye, IconEyeOff } from '@tabler/icons-react';
import { useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { elementIdColumn } from '../../viewer/tilesetStyle';
import { ElementProperties } from '../elements/ElementProperties';
import { ElementRowButton, ElementTree } from '../elements/ElementTree';
import {
  TiletopiaElementService,
  meshedContentsOf,
  resolveElementIds,
  searchElements,
  type ElementDetail,
  type ElementRow,
  type ElementTreeNode,
} from '../elements/elementService';
import { elementSetsOf, tiletopiaAssetId, useElementStore } from '../elements/store';
import { useChooseContents } from '../elements/useChooseContents';

type Choose = ReturnType<typeof useChooseContents>['chooseContents'];

function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

function ModelBranch({
  layer,
  assetId,
  search,
  chooseContents,
}: {
  layer: Tiles3dLayer;
  assetId: string;
  search: string | null;
  chooseContents: Choose;
}) {
  const service = useMemo(() => new TiletopiaElementService(assetId), [assetId]);
  const selected = useElementStore((state) => elementSetsOf(state, layer.id).selected);
  const hidden = useElementStore((state) => elementSetsOf(state, layer.id).hidden);
  const focused = useElementStore((state) => (state.model?.layerId === layer.id ? state.focused : null));
  const tileset = useTiles3dLayerStore((state) => state.loaded[layer.id]);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ElementRow[]>([]);
  const [nextPage, setNextPage] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const onError = useCallback((failure: unknown) => setError(messageOf(failure)), []);
  const revealId = focused?.fromScene ? focused.id : null;
  const sceneControlsEnabled = tileset === undefined || elementIdColumn(tileset) !== 'absent';

  useEffect(() => {
    if (revealId !== null) setOpen(true);
  }, [revealId]);

  useEffect(() => {
    setError(null);
    if (search === null) return;
    let cancelled = false;
    setRows([]);
    setNextPage(undefined);
    searchElements(assetId, search)
      .then((page) => {
        if (cancelled) return;
        setRows(page.items);
        setNextPage(page.continuationToken);
      })
      .catch((failure: unknown) => {
        if (!cancelled) onError(failure);
      });
    return () => {
      cancelled = true;
    };
  }, [assetId, search, onError]);

  const readMoreRows = (known: string) => {
    searchElements(assetId, known, nextPage)
      .then((page) => {
        setRows((shown) => [...shown, ...page.items]);
        setNextPage(page.continuationToken);
      })
      .catch(onError);
  };

  const onSelectNode = (node: ElementTreeNode, additive: boolean) => {
    void chooseContents({
      id: node.id,
      label: node.label,
      additive,
      layer,
      sceneControlsEnabled,
      readContents: () => meshedContentsOf(service, node),
    });
  };

  const onSelectRow = (row: ElementRow, additive: boolean) => {
    void chooseContents({
      id: row.id,
      label: row.label ?? row.ifcClass,
      additive,
      layer,
      sceneControlsEnabled,
      readContents: async () => (await resolveElementIds(service, [row.id])).located,
    });
  };

  const visibilityLabel = `${layer.visible ? 'Hide' : 'Show'} ${layer.name}`;
  const openLabel = `${open ? 'Collapse' : 'Expand'} ${layer.name}`;
  return (
    <Box data-testid={`model-branch-${layer.id}`}>
      <Group gap={2} wrap="nowrap">
        {search === null && (
          <ActionIcon
            size="xs"
            variant="subtle"
            color="gray"
            title={openLabel}
            aria-label={openLabel}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
          </ActionIcon>
        )}
        <Text size="xs" c="white" fw={600} truncate flex={1}>
          {layer.name}
        </Text>
        {search !== null && (
          <Text size="xs" c="dimmed">
            {rows.length}
            {nextPage === undefined ? '' : '+'} found
          </Text>
        )}
        <ActionIcon
          size="xs"
          variant="subtle"
          color="gray"
          title={visibilityLabel}
          aria-label={visibilityLabel}
          onClick={() => useTiles3dLayerStore.getState().setLayerVisible(layer.id, !layer.visible)}
        >
          {layer.visible ? <IconEye size={12} /> : <IconEyeOff size={12} />}
        </ActionIcon>
      </Group>
      {error && (
        <Text size="xs" c="red" data-testid="model-branch-error">
          {error}
        </Text>
      )}
      <Box pl="md">
        {search !== null &&
          rows.map((row) => (
            <ElementRowButton
              key={row.id}
              id={row.id}
              label={row.label ?? row.ifcClass}
              ifcClass={row.ifcClass}
              selected={selected.has(row.id) || focused?.id === row.id}
              hidden={hidden.has(row.id)}
              revealed={false}
              onSelect={(_id, additive) => onSelectRow(row, additive)}
            />
          ))}
        {search !== null && nextPage !== undefined && (
          <Button size="compact-xs" variant="subtle" color="gray" onClick={() => readMoreRows(search)}>
            More results
          </Button>
        )}
        {search === null && open && (
          <ElementTree
            service={service}
            selected={selected}
            hidden={hidden}
            focusedId={focused?.id ?? null}
            revealId={revealId}
            onSelectNode={onSelectNode}
            onError={onError}
          />
        )}
      </Box>
    </Box>
  );
}

function FocusedElementProperties({ onError }: { onError: (failure: unknown) => void }) {
  const assetId = useElementStore((state) => state.model?.assetId ?? null);
  const focusedId = useElementStore((state) => state.focused?.id ?? null);
  const [detail, setDetail] = useState<ElementDetail | null>(null);

  useEffect(() => {
    setDetail(null);
    if (assetId === null || focusedId === null) return;
    let cancelled = false;
    new TiletopiaElementService(assetId)
      .getElement(focusedId)
      .then((element) => {
        if (!cancelled) setDetail(element);
      })
      .catch((failure: unknown) => {
        if (!cancelled) onError(failure);
      });
    return () => {
      cancelled = true;
    };
  }, [assetId, focusedId, onError]);

  if (!detail) return null;
  return (
    <ScrollArea.Autosize mah={240}>
      <ElementProperties detail={detail} canEdit={false} onSave={async () => {}} />
    </ScrollArea.Autosize>
  );
}

export function AllModels({
  modelLayers,
  onError,
  clearError,
}: {
  modelLayers: Tiles3dLayer[];
  onError: (failure: unknown) => void;
  clearError: () => void;
}) {
  const { chooseContents, resolvingLabel, nothingToChoose } = useChooseContents(onError);
  const state = useElementStore();
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState<string | null>(null);

  const sets = modelLayers.map(({ id }) => elementSetsOf(state, id));
  const selectedCount = sets.reduce((sum, { selected }) => sum + selected.size, 0);
  const hiddenCount = sets.reduce((sum, { hidden }) => sum + hidden.size, 0);
  const isIsolated = sets.some(({ isolated }) => isolated !== null);

  const startSearch = () => {
    clearError();
    setSearch(searchText.trim() || null);
  };

  const hideSelected = () => {
    try {
      state.hideSelected();
    } catch (failure) {
      onError(failure);
    }
  };

  const showAll = () => {
    state.showHidden();
    state.endIsolation();
  };

  return (
    <Stack gap="xs" style={{ minHeight: 0 }} data-testid="all-models">
      <Group gap={4} wrap="nowrap" align="flex-end">
        <TextInput
          size="xs"
          flex={1}
          label="Search all models"
          value={searchText}
          onChange={(event) => setSearchText(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') startSearch();
          }}
        />
        <Button size="xs" variant="light" color="violet" onClick={startSearch}>
          Search
        </Button>
      </Group>
      <Group gap={4}>
        <Button size="compact-xs" variant="light" color="violet" disabled={selectedCount === 0} onClick={hideSelected}>
          Hide
        </Button>
        <Button
          size="compact-xs"
          variant="light"
          color="violet"
          disabled={selectedCount === 0}
          onClick={() => state.isolateSelected(modelLayers.map(({ id }) => id))}
        >
          Isolate
        </Button>
        <Button
          size="compact-xs"
          variant="subtle"
          color="gray"
          disabled={hiddenCount === 0 && !isIsolated}
          onClick={showAll}
        >
          Show all
        </Button>
        <Button
          size="compact-xs"
          variant="subtle"
          color="gray"
          disabled={selectedCount === 0}
          onClick={state.clearSelection}
        >
          Clear selection
        </Button>
      </Group>
      <Text size="xs" c="dimmed" data-testid="element-counts">
        {selectedCount} selected, {hiddenCount} hidden
      </Text>
      {resolvingLabel && (
        <Text size="xs" c="dimmed" data-testid="element-resolving">
          Finding what is in {resolvingLabel}.
        </Text>
      )}
      {nothingToChoose && (
        <Text size="xs" c="yellow" data-testid="element-nothing-to-choose">
          {nothingToChoose}
        </Text>
      )}
      <Box style={{ maxHeight: 320, overflowY: 'auto' }}>
        {modelLayers.map((layer) => (
          <ModelBranch
            key={layer.id}
            layer={layer}
            assetId={tiletopiaAssetId(layer.url) as string}
            search={search}
            chooseContents={chooseContents}
          />
        ))}
      </Box>
      <FocusedElementProperties onError={onError} />
      <Text size="xs" c="dimmed">
        Choose one model above for its properties to edit, issues and versions. Quantities, clashes and a schedule of all models are in a combined model.
      </Text>
    </Stack>
  );
}
