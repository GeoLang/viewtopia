import { useCallback, useEffect, useState } from 'react';
import { Button, Group, Select, Text, TextInput } from '@mantine/core';
import { useProjectsStore } from '../../projects/projectsStore';
import { canEdit } from '../../projects/types';
import type { Deed, PlottedDeed } from './deed';
import {
  fetchSavedParcels,
  type OpenedParcel,
  openParcel,
  type SavedParcel,
  saveParcel,
  updateParcel,
} from './savedParcels';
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
  const [opened, setOpened] = useState<OpenedParcel | null>(null);
  const { isBusy, failure, run } = useAction();
  const [saved, setSaved] = useState<string | null>(null);

  const listParcels = useCallback(
    async () => setParcels(projectId ? await fetchSavedParcels(projectId) : []),
    [projectId],
  );

  useEffect(() => {
    setParcelId(null);
    setOpened(null);
    void run(listParcels);
  }, [listParcels, run]);

  if (!project) {
    return (
      <Text size="xs" c="dimmed">
        Open a project to save parcels and to open saved deeds.
      </Text>
    );
  }

  const parcel = parcels.find(({ id }) => id === parcelId);
  const save = (toSave: PlottedDeed) =>
    run(async () => {
      setSaved(null);
      await saveParcel(project.id, name.trim(), toSave);
      setSaved(`Saved in ${project.name}`);
      await listParcels();
    });
  const open = (toOpen: SavedParcel) =>
    run(async () => {
      setSaved(null);
      const next = await openParcel(project.id, toOpen);
      setOpened(next);
      onOpen(next.deed);
    });
  const saveChanges = (parcelToChange: OpenedParcel, toSave: PlottedDeed) =>
    run(async () => {
      setSaved(null);
      setOpened(await updateParcel(parcelToChange, toSave));
      setSaved(`Changes saved in ${project.name}`);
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
          data={parcels.map(({ id, name: label }) => ({ value: id, label }))}
          value={parcelId}
          onChange={setParcelId}
        />
        <Button
          size="xs"
          variant="light"
          disabled={!parcel || isBusy}
          onClick={() => parcel && void open(parcel)}
        >
          Open deed
        </Button>
      </Group>
      {opened && canEdit(project.role) && (
        <Button
          size="xs"
          loading={isBusy}
          disabled={!plotted}
          onClick={() => plotted && void saveChanges(opened, plotted)}
        >
          Save changes to {String(opened.parcel.properties.name)}
        </Button>
      )}
      {failure}
    </>
  );
}
