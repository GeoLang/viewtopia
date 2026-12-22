import { useCallback, useEffect, useState } from 'react';
import { Button, Group, Select, Text, TextInput } from '@mantine/core';
import { useProjectsStore } from '../../projects/projectsStore';
import { canEdit } from '../../projects/types';
import type { Deed, PlottedDeed } from './deed';
import { fetchSavedParcels, openParcel, type SavedParcel, saveParcel } from './savedParcels';
import { useAction } from './useAction';

interface ParcelFieldsProps {
  /** null until the plotted deed has an area */
  plotted: PlottedDeed | null;
  onOpen: (deed: Deed) => void;
}

export function ParcelFields({ plotted, onOpen }: ParcelFieldsProps) {
  const project = useProjectsStore(
    ({ items, activeProjectId }) => items.find(({ id }) => id === activeProjectId) ?? null,
  );
  const projectId = project?.id;
  const [name, setName] = useState('');
  const [parcels, setParcels] = useState<SavedParcel[]>([]);
  const [parcelId, setParcelId] = useState<string | null>(null);
  const { isBusy, failure, run } = useAction();
  const [saved, setSaved] = useState<string | null>(null);

  const listParcels = useCallback(
    async () => setParcels(projectId ? await fetchSavedParcels(projectId) : []),
    [projectId],
  );

  useEffect(() => {
    setParcelId(null);
    void run(listParcels);
  }, [listParcels, run]);

  if (!project) {
    return (
      <Text size="xs" c="dimmed">
        Open a project to save parcels and to open saved deeds.
      </Text>
    );
  }

  const parcel = parcels.find(({ feature }) => feature.id === parcelId);
  const save = (toSave: PlottedDeed) =>
    run(async () => {
      setSaved(null);
      await saveParcel(project.id, name.trim(), toSave);
      setSaved(`Saved in ${project.name}`);
      await listParcels();
    });

  return (
    <>
      <Group grow align="flex-end">
        <TextInput
          size="xs"
          label="Parcel name"
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <Button
          size="xs"
          loading={isBusy}
          disabled={!plotted || name.trim() === '' || !canEdit(project.role)}
          onClick={() => plotted && void save(plotted)}
        >
          Save parcel
        </Button>
      </Group>
      {saved && (
        <Text size="xs" c="green" data-testid="survey-saved">
          {saved}
        </Text>
      )}
      <Group grow align="flex-end">
        <Select
          size="xs"
          label="Saved parcel"
          placeholder={parcels.length ? 'Pick a parcel' : 'None in this project'}
          data={parcels.map(({ feature, name: label }) => ({ value: feature.id, label }))}
          value={parcelId}
          onChange={setParcelId}
        />
        <Button
          size="xs"
          variant="light"
          disabled={!parcel || isBusy}
          onClick={() =>
            parcel && void run(async () => onOpen(await openParcel(project.id, parcel)))
          }
        >
          Open deed
        </Button>
      </Group>
      {failure}
    </>
  );
}
