import { useState } from 'react';
import { Button, Checkbox, Group, Modal, ScrollArea, Stack, Text } from '@mantine/core';
import { formatBytes } from '../tilesets/api';
import type { StoredLayer } from './geodatabases';
import { useLayerChoiceStore } from './layerChoice';
import { MOST_TABLE_BYTES } from './tableSize';

const isReadable = ({ byteSize }: StoredLayer) => byteSize <= MOST_TABLE_BYTES;

interface LayerListProps {
  layers: StoredLayer[];
  onOpen: (layers: StoredLayer[]) => Promise<void>;
  onFinish: () => void;
}

function LayerList({ layers, onOpen, onFinish }: LayerListProps) {
  const [chosenNames, setChosenNames] = useState<string[]>([]);
  const [isOpening, setIsOpening] = useState(false);
  const readable = layers.filter(isReadable);
  const chosen = layers.filter(({ name }) => chosenNames.includes(name));
  const chosenBytes = chosen.reduce((sum, { byteSize }) => sum + byteSize, 0);
  const openChosen = () => {
    setIsOpening(true);
    void onOpen(chosen).finally(onFinish);
  };

  return (
    <Stack gap="sm">
      <Text size="sm">Choose the layers to open. Large layers need a lot of memory: one of 151 MB takes about 8 GB.</Text>
      <Checkbox
        size="xs"
        label="All layers"
        disabled={isOpening || readable.length === 0}
        checked={chosen.length > 0 && chosen.length === readable.length}
        indeterminate={chosen.length > 0 && chosen.length < readable.length}
        onChange={(event) => setChosenNames(event.currentTarget.checked ? readable.map(({ name }) => name) : [])}
      />
      <ScrollArea.Autosize mah={320}>
        <Checkbox.Group value={chosenNames} onChange={setChosenNames}>
          <Stack gap={6}>
            {layers.map((layer) => (
              <Checkbox
                key={layer.name}
                size="xs"
                value={layer.name}
                label={layer.name}
                description={
                  isReadable(layer)
                    ? formatBytes(layer.byteSize)
                    : `${formatBytes(layer.byteSize)}, and the browser reads up to ${formatBytes(MOST_TABLE_BYTES)}`
                }
                disabled={isOpening || !isReadable(layer)}
              />
            ))}
          </Stack>
        </Checkbox.Group>
      </ScrollArea.Autosize>
      <Group justify="flex-end">
        <Button size="xs" variant="subtle" color="gray" disabled={isOpening} onClick={onFinish}>
          Cancel
        </Button>
        <Button size="xs" color="violet" disabled={chosen.length === 0} loading={isOpening} onClick={openChosen}>
          {chosen.length === 0 ? 'Open' : `Open ${chosen.length} of ${layers.length}, ${formatBytes(chosenBytes)}`}
        </Button>
      </Group>
    </Stack>
  );
}

export function LayerChoiceDialog() {
  const choice = useLayerChoiceStore((s) => s.waiting[0]);
  const waitingCount = useLayerChoiceStore((s) => s.waiting.length);
  const finishFirst = useLayerChoiceStore((s) => s.finishFirst);
  if (!choice) return null;
  return (
    <Modal opened centered closeOnClickOutside={false} closeOnEscape={false} withCloseButton={false} onClose={finishFirst} title={`Layers of ${choice.geodatabaseName}`}>
      <LayerList key={waitingCount} layers={choice.layers} onOpen={choice.open} onFinish={finishFirst} />
    </Modal>
  );
}
