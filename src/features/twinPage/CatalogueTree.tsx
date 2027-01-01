import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ActionIcon, Box, Group, Text, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconChevronRight, IconFolder, IconFolderSymlink, IconGripVertical } from '@tabler/icons-react';
import { catalogueRows, findItem, type CatalogueRow, type ItemPlace } from './catalogueEdits';
import { isFolder, type CatalogueItem } from './content';

interface Drag {
  id: string;
  target: { rowId: string; side: 'above' | 'inside' | 'below'; place: ItemPlace } | null;
}

const DROP_LINE = '2px solid var(--mantine-color-violet-5)';
const NO_LINE = '2px solid transparent';
const LEVEL_INDENT = 16;
// the share of a folder row above and below the part that puts an item inside it
const FOLDER_ROW_EDGE = 0.25;

interface CatalogueTreeProps {
  catalogue: CatalogueItem[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, place: ItemPlace) => void;
  warnings: ReadonlyMap<string, string>;
  // drawn below the selected row
  children: ReactNode;
}

const nextId = (siblings: CatalogueItem[], place: number) => siblings[place]?.id ?? null;

function keyboardPlace(key: string, row: CatalogueRow, rows: CatalogueRow[]): ItemPlace | null {
  const { item, siblings, folderId } = row;
  const place = siblings.indexOf(item);
  const previous = siblings[place - 1];
  switch (key) {
    case 'ArrowUp':
      return previous ? { folderId, beforeId: previous.id } : null;
    case 'ArrowDown':
      return place < siblings.length - 1 ? { folderId, beforeId: nextId(siblings, place + 2) } : null;
    case 'ArrowRight':
      return previous && isFolder(previous) ? { folderId: previous.id, beforeId: null } : null;
    case 'ArrowLeft': {
      const parent = rows.find(({ item: { id } }) => id === folderId);
      if (!parent) return null;
      return { folderId: parent.folderId, beforeId: nextId(parent.siblings, parent.siblings.indexOf(parent.item) + 1) };
    }
    default:
      return null;
  }
}

export function CatalogueTree({ catalogue, selectedId, onSelect, onMove, warnings, children }: CatalogueTreeProps) {
  const list = useRef<HTMLDivElement>(null);
  const focusedAfterMove = useRef<string | null>(null);
  const drawnCatalogue = useRef(catalogue);
  const [closedFolderIds, setClosedFolderIds] = useState<ReadonlySet<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const rows = catalogueRows(catalogue, closedFolderIds);

  // browsers drop the focus of a button whose row is moved in the page
  useEffect(() => {
    if (drawnCatalogue.current === catalogue) return;
    drawnCatalogue.current = catalogue;
    const id = focusedAfterMove.current;
    focusedAfterMove.current = null;
    if (id !== null) list.current?.querySelector<HTMLElement>(`[data-item-handle="${id}"]`)?.focus();
  });

  const setFolderClosed = (id: string, isClosed: boolean) => {
    const others = [...closedFolderIds].filter((closedId) => closedId !== id);
    setClosedFolderIds(new Set(isClosed ? [...others, id] : others));
  };

  const targetAt = (id: string, y: number): Drag['target'] => {
    const elements = [...(list.current?.querySelectorAll<HTMLElement>('[data-item-row]') ?? [])];
    const element = elements.filter((candidate) => candidate.getBoundingClientRect().top <= y).at(-1) ?? elements[0];
    const row = rows.find(({ item }) => item.id === element.dataset.itemRow);
    const dragged = rows.find(({ item }) => item.id === id);
    if (!row || !dragged || findItem([dragged.item], row.item.id)) return null;
    const { top, height } = element.getBoundingClientRect();
    const share = (y - top) / height;
    const edge = isFolder(row.item) ? FOLDER_ROW_EDGE : 0.5;
    const { siblings, folderId, item } = row;
    const rowId = item.id;
    if (share < edge) return { rowId, side: 'above', place: { folderId, beforeId: rowId } };
    // an open folder has its first item below it, and not the item after it
    const isOpenFolder = isFolder(item) && item.children.length > 0 && !closedFolderIds.has(rowId);
    if (isFolder(item) && (share < 1 - edge || isOpenFolder)) return { rowId, side: 'inside', place: { folderId: rowId, beforeId: null } };
    const following = siblings.slice(siblings.indexOf(item) + 1).find((sibling) => sibling.id !== id);
    return { rowId, side: 'below', place: { folderId, beforeId: following?.id ?? null } };
  };

  const handleEvents = (row: CatalogueRow) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({ id: row.item.id, target: null });
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (drag) setDrag({ ...drag, target: targetAt(drag.id, event.clientY) });
    },
    onPointerUp: () => {
      if (drag?.target) onMove(drag.id, drag.target.place);
      setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Escape' && drag) {
        event.stopPropagation();
        setDrag(null);
      }
      if (!event.key.startsWith('Arrow')) return;
      event.preventDefault();
      const place = keyboardPlace(event.key, row, rows);
      if (!place) return;
      if (event.key === 'ArrowRight' && place.folderId) setFolderClosed(place.folderId, false);
      focusedAfterMove.current = row.item.id;
      onMove(row.item.id, place);
    },
  });

  return (
    <div ref={list} data-testid="catalogue-tree">
      {rows.map((row) => {
        const { item, level } = row;
        const isClosed = closedFolderIds.has(item.id);
        const target = drag?.target?.rowId === item.id ? drag.target : null;
        const warning = warnings.get(item.id);
        return (
          <Box key={item.id} pl={level * LEVEL_INDENT}>
            <Group
              data-item-row={item.id}
              data-level={level}
              gap={2}
              wrap="nowrap"
              style={{
                borderTop: target?.side === 'above' ? DROP_LINE : NO_LINE,
                borderBottom: target?.side === 'below' ? DROP_LINE : NO_LINE,
                background: target?.side === 'inside' || item.id === selectedId ? 'var(--mantine-color-dark-5)' : undefined,
                opacity: drag?.id === item.id ? 0.5 : 1,
              }}
            >
              <ActionIcon
                size="sm"
                variant="subtle"
                color="gray"
                data-item-handle={item.id}
                aria-label={`Move ${item.name}`}
                title="Drag to another place, or press the arrow keys: up and down in the folder, right into the folder above, left out of the folder"
                style={{ cursor: drag ? 'grabbing' : 'grab', touchAction: 'none' }}
                {...handleEvents(row)}
              >
                <IconGripVertical size={14} />
              </ActionIcon>
              {isFolder(item) && (
                <ActionIcon
                  size="sm"
                  variant="subtle"
                  color="gray"
                  aria-expanded={!isClosed}
                  aria-label={`${isClosed ? 'Open' : 'Close'} ${item.name}`}
                  onClick={() => setFolderClosed(item.id, !isClosed)}
                >
                  {isClosed ? <IconChevronRight size={14} /> : <IconChevronDown size={14} />}
                </ActionIcon>
              )}
              {isFolder(item) && <IconFolder size={14} style={{ flexShrink: 0 }} />}
              {!isFolder(item) && item.source.kind === 'portal' && <IconFolderSymlink size={14} style={{ flexShrink: 0 }} />}
              <UnstyledButton
                flex={1}
                miw={0}
                aria-label={`Edit ${item.name}`}
                aria-expanded={item.id === selectedId}
                onClick={() => onSelect(item.id === selectedId ? null : item.id)}
              >
                <Text size="xs" truncate title={item.name}>
                  {item.name}
                </Text>
                {warning && (
                  <Text size="xs" c="orange" data-testid="entry-warning">
                    {warning}
                  </Text>
                )}
              </UnstyledButton>
            </Group>
            {item.id === selectedId && children}
          </Box>
        );
      })}
    </div>
  );
}
