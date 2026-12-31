import { useState } from 'react';
import { Button, TextInput } from '@mantine/core';
import type { StatusHandler } from '../../lib/importFiles';
import { useGisProjectStore } from '../gisProject/store';
import { webMapFromLink } from '../gisProject/webMapLink';

export function WebMapLink({ onStatus }: { onStatus: StatusHandler }) {
  const [link, setLink] = useState('');
  const [isOpening, setIsOpening] = useState(false);

  const open = async () => {
    setIsOpening(true);
    try {
      const project = await webMapFromLink(link);
      await useGisProjectStore.getState().open(project, []);
      onStatus({ text: `${project.maps[0].name}: opened, the report lists its layers`, failed: false });
    } catch (failure) {
      onStatus({ text: failure instanceof Error ? failure.message : String(failure), failed: true });
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void open();
      }}
    >
      <TextInput
        size="xs"
        mt="sm"
        label="ArcGIS Online web map"
        description="Paste the link of a public map."
        placeholder="https://www.arcgis.com/home/item.html?id=…"
        value={link}
        onChange={(event) => setLink(event.currentTarget.value)}
        rightSectionWidth={64}
        rightSection={
          <Button type="submit" size="compact-xs" color="violet" loading={isOpening} disabled={link.trim() === ''}>
            Open
          </Button>
        }
      />
    </form>
  );
}
