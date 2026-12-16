import { useEffect, useMemo, useState } from 'react';
import { Button, ColorSwatch, FileButton, Group, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { IconDownload, IconFolderOpen } from '@tabler/icons-react';
import { withMesh } from '../features/elements/elementService';
import { ElementRowButton } from '../features/elements/ElementTree';
import { flyToElements } from '../features/elements/flyToElements';
import { useElementStore } from '../features/elements/store';
import { copyTilesetSection, subscribeTilesetSections } from '../features/scene/tilesetSection';
import { downloadFile } from '../features/spacetime/analysis/export';
import { useTiles3dLayerStore } from '../store/tiles3dLayers';
import { getActiveCesiumViewer } from '../viewer/registry';
import { setTilesetStyleInputs } from '../viewer/tilesetStyle';
import { changesCsv, compareModels, type ElementChange } from './compareModels';
import { SEE_THROUGH } from './elementGroups';
import type { IfcElement } from './ifcElements';
import { ReadingBar } from './ReadingBar';
import type { ReadIfc, ReadingProgress } from './readIfc';

export interface OlderModel {
  name: string;
  layerId: string;
  model: ReadIfc;
  listed: IfcElement[];
}

export type OlderModelState =
  | { kind: 'none'; failure: string | null }
  | { kind: 'reading'; name: string; progress: ReadingProgress | null }
  | { kind: 'open'; older: OlderModel };

type ChangeGroup = 'added' | 'removed' | 'geometry' | 'data';

const GROUPS: Record<ChangeGroup, { label: string; color: string }> = {
  added: { label: 'Added', color: '#2f9e44' },
  removed: { label: 'Removed', color: '#e03131' },
  geometry: { label: 'Moved or reshaped', color: '#f08c00' },
  data: { label: 'Only data changed', color: '#4c6ef5' },
};
const GROUP_ORDER: ChangeGroup[] = ['added', 'removed', 'geometry', 'data'];
const ROWS_SHOWN = 200;

function groupOf(change: ElementChange): ChangeGroup {
  if (change.kind !== 'changed') return change.kind;
  return change.geometry === 'same' ? 'data' : 'geometry';
}

function elementOf(change: ElementChange): IfcElement {
  return change.kind === 'removed' ? change.older : change.newer;
}

function ChangeDetails({ change }: { change: ElementChange }) {
  if (change.kind !== 'changed') return null;
  return (
    <Stack gap={2} pl="sm" data-testid="ifc-change-details">
      {change.geometry !== 'same' && (
        <Text size="xs" c="dimmed">
          {change.geometry === 'moved' ? 'The same shape in another place.' : 'The shape is different.'}
        </Text>
      )}
      {change.properties.length > 0 && (
        <Table fz="xs" verticalSpacing={2} styles={{ td: { wordBreak: 'break-word' } }}>
          <Table.Tbody>
            {change.properties.map(({ key, older, newer }) => (
              <Table.Tr key={key}>
                <Table.Td c="dimmed">{key}</Table.Td>
                <Table.Td c="red">{older ?? 'none'}</Table.Td>
                <Table.Td c="green">{newer ?? 'none'}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  );
}

function ChangeList({ changes }: { changes: ElementChange[] }) {
  const selected = useElementStore((state) => state.selected);
  const focusedId = useElementStore((state) => state.focused?.id);

  const choose = (change: ElementChange, additive: boolean) => {
    const element = elementOf(change);
    const elements = useElementStore.getState();
    if (change.kind === 'removed') {
      elements.clearSelection();
      elements.focusElement(element.id);
    } else {
      elements.selectElement(element.id, { additive, fromScene: false });
    }
    if (withMesh([element]).length > 0) flyToElements([element]);
  };

  return (
    <Stack gap={0} data-testid="ifc-changes">
      {changes.slice(0, ROWS_SHOWN).map((change) => {
        const { id, label, ifcClass } = elementOf(change);
        return (
          <Stack gap={0} key={id}>
            <Group gap={6} wrap="nowrap">
              <ColorSwatch color={GROUPS[groupOf(change)].color} size={8} style={{ flexShrink: 0 }} />
              <ElementRowButton
                id={id}
                label={label ?? ifcClass}
                ifcClass={ifcClass}
                selected={selected.has(id) || focusedId === id}
                hidden={false}
                revealed={false}
                onSelect={(_id, additive) => choose(change, additive)}
              />
            </Group>
            {focusedId === id && <ChangeDetails change={change} />}
          </Stack>
        );
      })}
      {changes.length > ROWS_SHOWN && (
        <Text size="xs" c="dimmed">
          {changes.length - ROWS_SHOWN} more are in the CSV.
        </Text>
      )}
    </Stack>
  );
}

function Comparison({ listed, older, onClose }: { listed: IfcElement[]; older: OlderModel; onClose: () => void }) {
  const [group, setGroup] = useState<ChangeGroup | null>(null);
  const { changes, unchangedCount, matchedByShapeCount } = useMemo(
    () => compareModels(older.listed, listed),
    [older, listed],
  );
  const newerLayerId = useElementStore((state) => state.model?.layerId);
  const newerTileset = useTiles3dLayerStore((state) => (newerLayerId ? state.loaded[newerLayerId] : undefined));
  const olderTileset = useTiles3dLayerStore((state) => state.loaded[older.layerId]);
  const removedColorById = useMemo(
    () =>
      new Map(
        changes.flatMap((change): [string, string][] =>
          change.kind === 'removed' ? [[change.older.id, GROUPS.removed.color]] : [],
        ),
      ),
    [changes],
  );

  useEffect(() => {
    if (!newerTileset || !olderTileset) return;
    const cutOlderToo = () =>
      copyTilesetSection({ from: newerTileset, to: olderTileset }, () => getActiveCesiumViewer()?.scene.requestRender());
    cutOlderToo();
    return subscribeTilesetSections(cutOlderToo);
  }, [newerTileset, olderTileset]);

  useEffect(() => {
    const { setOlderVersion } = useElementStore.getState();
    setOlderVersion({
      layerId: older.layerId,
      browserModel: { elements: older.model.elements, readSectionCut: older.model.solidCuts.readSectionCut },
      shownColorById: removedColorById,
    });
    return () => setOlderVersion(null);
  }, [older, removedColorById]);

  useEffect(() => {
    const colorById = new Map(listed.map((element) => [element.id, SEE_THROUGH]));
    for (const change of changes) {
      if (change.kind !== 'removed') colorById.set(change.newer.id, GROUPS[groupOf(change)].color);
    }
    useElementStore.getState().setColorById(colorById);
  }, [listed, changes]);

  useEffect(() => {
    const { setLayerVisible } = useTiles3dLayerStore.getState();
    setLayerVisible(older.layerId, true);
    return () => setLayerVisible(older.layerId, false);
  }, [older]);

  useEffect(() => {
    if (!olderTileset) return;
    setTilesetStyleInputs(olderTileset, {
      elements: {
        selected: new Set(),
        hidden: new Set(),
        isolated: new Set(removedColorById.keys()),
        colorById: removedColorById,
      },
    });
  }, [olderTileset, removedColorById]);

  const shown = group === null ? changes : changes.filter((change) => groupOf(change) === group);
  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        What changed since {older.name}
      </Text>
      <Table fz="xs" verticalSpacing={2} data-testid="ifc-change-counts">
        <Table.Tbody>
          {GROUP_ORDER.map((key) => (
            <Table.Tr key={key} bg={group === key ? 'violet.9' : undefined}>
              <Table.Td>
                <UnstyledButton fz="xs" aria-pressed={group === key} onClick={() => setGroup(group === key ? null : key)}>
                  <Group gap={6} wrap="nowrap">
                    <ColorSwatch color={GROUPS[key].color} size={10} />
                    {GROUPS[key].label}
                  </Group>
                </UnstyledButton>
              </Table.Td>
              <Table.Td ta="right">{changes.filter((change) => groupOf(change) === key).length}</Table.Td>
            </Table.Tr>
          ))}
          <Table.Tr>
            <Table.Td c="dimmed">Unchanged</Table.Td>
            <Table.Td ta="right">{unchangedCount}</Table.Td>
          </Table.Tr>
        </Table.Tbody>
      </Table>
      {matchedByShapeCount > 0 && (
        <Text size="xs" c="dimmed" data-testid="ifc-matched-by-shape">
          {matchedByShapeCount} elements have a new GlobalId. They were matched by class, shape and position.
        </Text>
      )}
      <Group gap="xs" grow>
        <Button
          size="xs"
          variant="light"
          leftSection={<IconDownload size={12} />}
          onClick={() => downloadFile(changesCsv(changes), 'changes.csv', 'text/csv')}
        >
          CSV
        </Button>
        <Button size="xs" variant="subtle" color="gray" onClick={onClose}>
          Close comparison
        </Button>
      </Group>
      <ChangeList changes={shown} />
    </Stack>
  );
}

export function CompareTab({
  listed,
  state,
  onOpenOlder,
  onOpenOlderSample,
  onClose,
}: {
  listed: IfcElement[];
  state: OlderModelState;
  onOpenOlder: (file: File) => void;
  onOpenOlderSample: (() => void) | null;
  onClose: () => void;
}) {
  if (state.kind === 'open') return <Comparison listed={listed} older={state.older} onClose={onClose} />;
  if (state.kind === 'reading') return <ReadingBar name={state.name} progress={state.progress} />;
  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        Open an older version of this model to see what was added, removed and changed since.
      </Text>
      <FileButton accept=".ifc" onChange={(file) => file && onOpenOlder(file)}>
        {(props) => (
          <Button {...props} size="xs" leftSection={<IconFolderOpen size={14} />}>
            Open the older version
          </Button>
        )}
      </FileButton>
      {onOpenOlderSample && (
        <Button size="xs" variant="light" onClick={onOpenOlderSample}>
          Compare with an older sample house
        </Button>
      )}
      {state.failure && (
        <Text size="xs" c="red" data-testid="ifc-older-failure">
          {state.failure}
        </Text>
      )}
    </Stack>
  );
}
