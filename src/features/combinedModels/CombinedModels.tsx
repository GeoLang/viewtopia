import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { randomUuid } from '../../lib/randomUuid';
import { tileKeyIn } from '../../lib/tiletopiaAssets';
import type { Tiles3dLayer } from '../../store/tiles3dLayers';
import { tiletopiaAssetId } from '../elements/store';
import {
  deleteCombinedModel,
  listCombinedModels,
  listSharedCombinedModels,
  openCombinedModel,
  saveCombinedModel,
  type CombinedModel,
} from './combinedModelsApi';

function withoutTiles({ models }: CombinedModel): number {
  return models.filter(({ newest }) => newest === null).length;
}

export function useCombinedModels({
  signedIn,
  modelLayers,
  onError,
}: {
  signedIn: boolean;
  modelLayers: Tiles3dLayer[];
  onError: (failure: unknown) => void;
}) {
  const [ownItems, setOwnItems] = useState<CombinedModel[]>([]);
  const [sharedItems, setSharedItems] = useState<CombinedModel[]>([]);
  const refresh = useCallback(async () => setOwnItems(await listCombinedModels()), []);
  const tileKeyText = modelLayers.flatMap(({ url }) => tileKeyIn(url) ?? []).join(' ');

  useEffect(() => {
    if (signedIn) refresh().catch(onError);
    else setOwnItems([]);
  }, [signedIn, refresh, onError]);

  useEffect(() => {
    let cancelled = false;
    listSharedCombinedModels(tileKeyText.split(' '))
      .then((items) => {
        if (!cancelled) setSharedItems(items);
      })
      .catch((failure: unknown) => {
        if (!cancelled) onError(failure);
      });
    return () => {
      cancelled = true;
    };
  }, [tileKeyText, onError]);

  const items = useMemo(() => {
    const ownIds = new Set(ownItems.map(({ id }) => id));
    return [...ownItems, ...sharedItems.filter(({ id }) => !ownIds.has(id))];
  }, [ownItems, sharedItems]);
  return { items, refresh };
}

export function CombinedModels({
  items,
  refresh,
  chosen,
  onChoose,
  modelLayers,
  canEdit,
  onError,
  clearError,
}: {
  items: CombinedModel[];
  refresh: () => Promise<void>;
  chosen: CombinedModel | undefined;
  onChoose: (id: string | null) => void;
  modelLayers: Tiles3dLayer[];
  canEdit: boolean;
  onError: (failure: unknown) => void;
  clearError: () => void;
}) {
  const [name, setName] = useState<string | null>(null);
  const [confirmsDelete, setConfirmsDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detachedNames, setDetachedNames] = useState<string[]>([]);

  const open = (id: string | null) => {
    clearError();
    onChoose(id);
    setConfirmsDelete(false);
    setDetachedNames([]);
    const combined = items.find((item) => item.id === id);
    if (!combined) return;
    openCombinedModel(combined)
      .then((opened) => setDetachedNames(opened.detachedNames))
      .catch(onError);
  };

  const change = async (write: () => Promise<void>) => {
    clearError();
    setSaving(true);
    try {
      await write();
      await refresh();
    } catch (failure) {
      onError(failure);
    } finally {
      setSaving(false);
    }
  };

  const save = (id: string, savedName: string) =>
    change(async () => {
      const modelIds = modelLayers.flatMap(({ url }) => tiletopiaAssetId(url) ?? []);
      await saveCombinedModel(id, { name: savedName, modelIds });
      onChoose(id);
      setName(null);
    });

  const remove = (id: string) =>
    change(async () => {
      await deleteCombinedModel(id);
      onChoose(null);
      setConfirmsDelete(false);
    });

  const canSave = canEdit && modelLayers.length > 1;
  const canChangeChosen = canEdit && chosen !== undefined && !chosen.isShared;
  if (items.length === 0 && !canSave) return null;
  return (
    <Stack gap={4} data-testid="combined-models">
      {items.length > 0 && (
        <Select
          size="xs"
          label="Combined model"
          placeholder="Open several models as one"
          clearable
          data={items.map((item) => ({ value: item.id, label: item.name }))}
          value={chosen?.id ?? null}
          onChange={open}
        />
      )}
      {chosen && withoutTiles(chosen) > 0 && (
        <Text size="xs" c="yellow" data-testid="combined-model-incomplete">
          {withoutTiles(chosen)} of its {chosen.models.length} models could not be opened, they have no tiled version.
        </Text>
      )}
      {detachedNames.length > 0 && (
        <Text size="xs" c="yellow" data-testid="combined-model-detached">
          Apart from the other models: {detachedNames.join(', ')}. Files of one building can give different positions
          or heights. Upload them with the same longitude and latitude.
        </Text>
      )}
      {name === null ? (
        <Group gap={4}>
          {canSave && (
            <Button size="compact-xs" variant="light" color="violet" onClick={() => setName('')}>
              Combine the {modelLayers.length} models on the map
            </Button>
          )}
          {canSave && canChangeChosen && (
            <Button
              size="compact-xs"
              variant="light"
              color="violet"
              loading={saving}
              onClick={() => void save(chosen.id, chosen.name)}
            >
              Update {chosen.name}
            </Button>
          )}
          {canChangeChosen && (
            <Button
              size="compact-xs"
              variant="subtle"
              color={confirmsDelete ? 'red' : 'gray'}
              onClick={() => (confirmsDelete ? void remove(chosen.id) : setConfirmsDelete(true))}
            >
              {confirmsDelete ? `Delete ${chosen.name}, keep its models` : 'Delete'}
            </Button>
          )}
        </Group>
      ) : (
        <Group gap={4} wrap="nowrap" align="flex-end">
          <TextInput
            size="xs"
            flex={1}
            label="Name of the combined model"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <Button
            size="xs"
            color="violet"
            disabled={name.trim() === ''}
            loading={saving}
            onClick={() => void save(randomUuid(), name.trim())}
          >
            Save
          </Button>
          <Button size="xs" variant="subtle" color="gray" onClick={() => setName(null)}>
            Cancel
          </Button>
        </Group>
      )}
    </Stack>
  );
}
