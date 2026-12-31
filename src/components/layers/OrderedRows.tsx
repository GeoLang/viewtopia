import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ActionIcon, Box, Group } from '@mantine/core';
import { IconGripVertical } from '@tabler/icons-react';
import { changeLayers } from '../../store/layerHistory';
import { stackLayers } from '../../store/layerOrder';

interface OrderedRow {
  id: string;
  name: string;
  row: ReactNode;
}

interface Drag {
  id: string;
  // the gap between rows the layer goes to, zero is above the first row
  gap: number;
}

const DROP_LINE = '2px solid var(--mantine-color-violet-5)';

// the top layer of the map is the first row
export function OrderedRows({ rows, canMove }: { rows: OrderedRow[]; canMove: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const focusedAfterMove = useRef<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const ids = rows.map(({ id }) => id);

  // browsers drop the focus of a button whose row is moved in the page
  useEffect(() => {
    if (focusedAfterMove.current === null) return;
    const place = ids.indexOf(focusedAfterMove.current);
    focusedAfterMove.current = null;
    list.current?.querySelectorAll<HTMLElement>('[data-layer-handle]')[place]?.focus();
  });

  const moveTo = (id: string, gap: number) => {
    const from = ids.indexOf(id);
    if (gap === from || gap === from + 1) return;
    const topFirst = [...ids.slice(0, gap).filter((other) => other !== id), id, ...ids.slice(gap).filter((other) => other !== id)];
    changeLayers(() => stackLayers(topFirst.reverse()));
  };

  const gapAt = (y: number) => {
    const middles = [...(list.current?.children ?? [])].map((row) => {
      const { top, height } = row.getBoundingClientRect();
      return top + height / 2;
    });
    return middles.filter((middle) => middle < y).length;
  };

  const handleEvents = (id: string) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({ id, gap: ids.indexOf(id) });
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (drag) setDrag({ id, gap: gapAt(event.clientY) });
    },
    onPointerUp: () => {
      if (drag) moveTo(id, drag.gap);
      setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Escape') setDrag(null);
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const from = ids.indexOf(id);
      const gap = event.key === 'ArrowUp' ? from - 1 : from + 2;
      if (gap < 0 || gap > ids.length) return;
      focusedAfterMove.current = id;
      moveTo(id, gap);
    },
  });

  return (
    <div ref={list}>
      {rows.map(({ id, name, row }, place) => (
        <Box
          key={id}
          py={2}
          data-testid="ordered-layer"
          style={{
            borderTop: drag?.gap === place ? DROP_LINE : '2px solid transparent',
            borderBottom: drag?.gap === ids.length && place === ids.length - 1 ? DROP_LINE : undefined,
            opacity: drag?.id === id ? 0.5 : 1,
          }}
        >
          <Group gap={2} wrap="nowrap" align="flex-start">
            {canMove && (
              <ActionIcon
                size="sm"
                variant="subtle"
                color="gray"
                mt={6}
                data-layer-handle
                aria-label={`Move ${name}`}
                title="Drag to another place, or press the up and down arrow keys"
                style={{ cursor: drag ? 'grabbing' : 'grab', touchAction: 'none' }}
                {...handleEvents(id)}
              >
                <IconGripVertical size={14} />
              </ActionIcon>
            )}
            <Box flex={1} miw={0}>
              {row}
            </Box>
          </Group>
        </Box>
      ))}
    </div>
  );
}
