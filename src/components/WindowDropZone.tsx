import { useState } from 'react';
import { Loader, Stack, Text } from '@mantine/core';
import { IconUpload } from '@tabler/icons-react';
import { useWindowFileDrop } from '../hooks/useWindowFileDrop';
import { importFiles } from '../lib/importFiles';
import { addImportedLayer } from '../features/dataSources/importIntoViewer';

export function WindowDropZone() {
  const [importing, setImporting] = useState(0);
  const { dragging } = useWindowFileDrop((files) => {
    setImporting(files.length);
    void importFiles(files, addImportedLayer).finally(() => setImporting(0));
  });

  if (!dragging && !importing) return null;

  return (
    <Stack
      align="center"
      justify="center"
      gap="xs"
      data-testid="window-drop-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 600,
        background: 'rgba(13, 17, 23, 0.8)',
        border: '2px dashed var(--mantine-color-violet-4)',
        pointerEvents: importing ? 'auto' : 'none',
      }}
    >
      {importing ? (
        <>
          <Loader color="violet" />
          <Text c="white" fw={600}>
            Importing {importing} file{importing === 1 ? '' : 's'}…
          </Text>
        </>
      ) : (
        <>
          <IconUpload size={40} style={{ color: 'var(--mantine-color-violet-4)' }} />
          <Text c="white" fw={600}>
            Drop files to import
          </Text>
          <Text size="xs" c="dimmed">
            GeoJSON, KML, GPX, CSV, GeoPackage, Shapefile, FlatGeobuf, Parquet, PMTiles,
            images and PDFs
          </Text>
        </>
      )}
    </Stack>
  );
}
