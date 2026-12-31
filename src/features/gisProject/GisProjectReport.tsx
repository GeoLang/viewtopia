import { Button, FileButton, Group, List, Loader, Modal, ScrollArea, Select, Spoiler, Stack, Text } from '@mantine/core';
import { IconAlertTriangle, IconCircleCheck, IconFilePlus, IconFileUnknown } from '@tabler/icons-react';
import { FolderButton } from '../../components/FolderButton';
import type { LayerOutcome } from './placeLayer';
import { RASTER_FORMATS, WORLD_FILE_FORMATS } from './rasterStyle';
import { useGisProjectStore, type LayerRow } from './store';

const DATA_FORMATS = [
  '.gpkg,.shp,.dbf,.shx,.prj,.cpg,.geojson,.json,.fgb,.parquet,.kml,.gpx,.csv,.zip',
  ...[...RASTER_FORMATS, ...WORLD_FILE_FORMATS, 'hdr'].map((extension) => `.${extension}`),
].join(',');

const ICONS: Record<LayerOutcome['state'], React.ReactNode> = {
  waiting: <Loader size={16} />,
  onMap: <IconCircleCheck size={16} color="var(--mantine-color-green-5)" />,
  missingFile: <IconFileUnknown size={16} color="var(--mantine-color-orange-5)" />,
  leftOut: <IconAlertTriangle size={16} color="var(--mantine-color-red-5)" />,
};

function OutcomeText({ outcome }: { outcome: LayerOutcome }) {
  switch (outcome.state) {
    case 'waiting':
      return null;
    case 'missingFile':
      return <Text size="xs" c="orange">Needs the file {outcome.fileName}</Text>;
    case 'leftOut':
      return <Text size="xs" c="red">Not on the map. {outcome.reason}</Text>;
    case 'onMap':
      if (outcome.losses.length === 0) return null;
      return (
        <Spoiler maxHeight={0} showLabel={`${outcome.losses.length} not carried over`} hideLabel="Hide" styles={{ control: { fontSize: 'var(--mantine-font-size-xs)' } }}>
          <List size="xs" c="dimmed">
            {[...new Set(outcome.losses)].map((loss) => (
              <List.Item key={loss}>{loss}</List.Item>
            ))}
          </List>
        </Spoiler>
      );
  }
}

function LayerLine({ layer, outcome }: Pick<LayerRow, 'layer' | 'outcome'>) {
  return (
    <Group gap="xs" align="flex-start" wrap="nowrap" data-testid="gis-project-layer" data-state={outcome.state}>
      {ICONS[outcome.state]}
      <Stack gap={0} style={{ minWidth: 0 }}>
        <Text size="sm">{layer.name}</Text>
        <OutcomeText outcome={outcome} />
      </Stack>
    </Group>
  );
}

export function GisProjectReport() {
  const { project, mapIndex, rows, isPlacing, isReportOpen, chooseMap, addFiles, closeReport } = useGisProjectStore();
  if (!project || !isReportOpen) return null;
  const drawn = rows.filter(({ outcome }) => outcome.state === 'onMap').length;
  const needsFiles = rows.some(({ outcome }) => outcome.state === 'missingFile');

  return (
    <Modal opened onClose={closeReport} title={project.maps[mapIndex].name} centered size="lg">
      <Stack gap="sm" data-testid="gis-project-report">
        <Text size="xs" c="dimmed">
          {project.program}. {isPlacing ? 'Adding the layers' : `${drawn} of ${rows.length} layers are on the map`}.
        </Text>
        {project.maps.length > 1 && (
          <Select
            size="xs"
            label="Map of the project"
            allowDeselect={false}
            disabled={isPlacing}
            data={project.maps.map(({ name }, index) => ({ value: String(index), label: name }))}
            value={String(mapIndex)}
            onChange={(index) => void chooseMap(Number(index))}
          />
        )}
        <ScrollArea.Autosize mah="50vh">
          <Stack gap="xs">
            {rows.map((row) => (
              <LayerLine key={row.id} {...row} />
            ))}
          </Stack>
        </ScrollArea.Autosize>
        {needsFiles && !isPlacing && (
          <Text size="xs" c="dimmed">
            A project has only the paths of its data. Add the files, their folder, or an export with the layer's name.
          </Text>
        )}
        <Group justify="flex-end">
          {needsFiles && <FolderButton onFiles={(files) => void addFiles(files)} disabled={isPlacing} />}
          {needsFiles && (
            <FileButton multiple accept={DATA_FORMATS} onChange={(files) => void addFiles(files)}>
              {(props) => (
                <Button {...props} size="xs" variant="default" leftSection={<IconFilePlus size={14} />} disabled={isPlacing}>
                  Add files
                </Button>
              )}
            </FileButton>
          )}
          <Button size="xs" color="violet" onClick={closeReport}>
            Done
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
