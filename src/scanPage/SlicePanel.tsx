import { useEffect, useMemo, useRef, useState } from 'react';
import { ActionIcon, Box, Group, Paper, SegmentedControl, Text } from '@mantine/core';
import { useElementSize } from '@mantine/hooks';
import { IconX } from '@tabler/icons-react';
import { lengthText } from './lengths';
import { type ColorMode, classNamed } from './scanColors';
import {
  type SlicePlace,
  type SliceView,
  movedBy,
  onScreen,
  plotPoints,
  pointColors,
  pointNear,
  roundTicks,
  viewOfWholeSlice,
  zoomedAt,
} from './slicePlot';
import type { PlacedTileset, ScanSlice, ScanSummary } from './worker';

const CLICK_REACH_PIXELS = 12;
const CLICK_MOVES_LESS_THAN_PIXELS = 4;
const PIXELS_PER_ALONG_TICK = 120;
const PIXELS_PER_HEIGHT_TICK = 40;
const WIDTHS_METRES = [0.2, 0.5, 1, 2, 5];
const HEIGHT_STRETCHES = [1, 2, 5];
const MARK_COLOR = '#ffff00';

export function SlicePanel({
  slice,
  length,
  widthMetres,
  onChangeWidth,
  mode,
  summary,
  placed,
  unit,
  scale,
  onClose,
}: {
  slice: ScanSlice;
  length: number;
  widthMetres: number;
  onChangeWidth: (widthMetres: number) => void;
  mode: ColorMode;
  summary: ScanSummary;
  placed: PlacedTileset;
  unit: string;
  scale: number;
  onClose: () => void;
}) {
  const { ref: sizeRef, width, height } = useElementSize();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ x: number; y: number; moved: number } | null>(null);
  const [stretch, setStretch] = useState(1);
  const [movedViewOf, setMovedViewOf] = useState<{ slice: ScanSlice; view: SliceView } | null>(null);
  const [marksOf, setMarksOf] = useState<{ slice: ScanSlice; indices: number[] } | null>(null);
  const marked = marksOf?.slice === slice ? marksOf.indices : [];
  const size = useMemo(() => ({ width: Math.round(width), height: Math.round(height) }), [width, height]);
  const wholeView = useMemo(() => viewOfWholeSlice(slice, length, size, stretch), [slice, length, size, stretch]);
  const view = movedViewOf?.slice === slice ? movedViewOf.view : wholeView;
  const moveTo = (moved: SliceView) => setMovedViewOf({ slice, view: moved });
  const metresOf = (inFile: number) => (inFile - placed.groundHeight) * placed.metresPerHeightUnit;
  const inFileOf = (metres: number) => placed.groundHeight + metres / placed.metresPerHeightUnit;
  const placeOf = (index: number): SlicePlace => ({
    along: slice.places[2 * index],
    height: slice.places[2 * index + 1],
  });

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (!context || size.width === 0 || size.height === 0) return;
    const image = context.createImageData(size.width, size.height);
    const [low, high] = summary.commonHeights;
    plotPoints(image, slice, view, pointColors(mode, slice, summary, [metresOf(low), metresOf(high)]));
    context.putImageData(image, 0, 0);

    context.font = '11px sans-serif';
    context.fillStyle = '#c9d1d9';
    context.strokeStyle = 'rgba(201, 209, 217, 0.15)';
    const right = view.alongAtLeft + size.width / view.pixelsPerMetre;
    for (const along of roundTicks(view.alongAtLeft * scale, right * scale, size.width / PIXELS_PER_ALONG_TICK)) {
      const [x] = onScreen({ along: along / scale, height: 0 }, view);
      context.strokeRect(x, -1, 0, size.height + 2);
      context.fillText(`${along} m`, x + 3, size.height - 4);
    }
    const bottom = view.heightAtTop - size.height / (view.pixelsPerMetre * view.heightStretch);
    const heightTicks = roundTicks(
      inFileOf(bottom),
      inFileOf(view.heightAtTop),
      size.height / PIXELS_PER_HEIGHT_TICK,
    );
    for (const tick of heightTicks) {
      const [, y] = onScreen({ along: 0, height: metresOf(tick) }, view);
      context.strokeRect(-1, y, size.width + 2, 0);
      context.fillText(`${tick} ${unit}`, 3, y - 3);
    }

    context.strokeStyle = MARK_COLOR;
    context.lineWidth = 2;
    const places = marked.map((index) => onScreen(placeOf(index), view));
    if (places.length === 2) {
      context.beginPath();
      context.moveTo(...places[0]);
      context.lineTo(...places[1]);
      context.stroke();
    }
    for (const [x, y] of places) {
      context.beginPath();
      context.arc(x, y, 5, 0, 2 * Math.PI);
      context.stroke();
    }
    context.lineWidth = 1;
  });

  const at = (event: { clientX: number; clientY: number; currentTarget: Element }): [number, number] => {
    const { left, top } = event.currentTarget.getBoundingClientRect();
    return [event.clientX - left, event.clientY - top];
  };
  const readout = () => {
    if (slice.intensities.length === 0) return 'No point is this near the line. Try a wider slice.';
    if (marked.length === 0) return 'Click a point to read it, and a second one to measure. Scroll to zoom, drag to move.';
    const [from, to] = marked.map(placeOf);
    if (!to) {
      const [index] = marked;
      return `Height ${inFileOf(from.height).toFixed(2)} ${unit}, ${classNamed(slice.classifications[index])}, intensity ${slice.intensities[index]}`;
    }
    const [along, up] = [(to.along - from.along) * scale, (to.height - from.height) * scale];
    return `Distance ${lengthText(Math.hypot(along, up))}, along ${lengthText(Math.abs(along))}, up ${lengthText(up)}`;
  };

  return (
    <Paper
      pos="absolute"
      left={312}
      right={16}
      bottom={40}
      h="42vh"
      p="xs"
      withBorder
      style={{ zIndex: 300, display: 'flex', flexDirection: 'column', gap: 6 }}
      data-testid="scan-slice"
    >
      <Group gap="sm" wrap="nowrap">
        <Text size="xs" c="dimmed">
          Width
        </Text>
        <SegmentedControl
          size="xs"
          aria-label="Width of the slice"
          value={String(widthMetres)}
          onChange={(chosen) => onChangeWidth(Number(chosen))}
          data={WIDTHS_METRES.map((metres) => ({ value: String(metres), label: `${metres} m` }))}
        />
        <Text size="xs" c="dimmed">
          Heights
        </Text>
        <SegmentedControl
          size="xs"
          aria-label="Stretch heights"
          value={String(stretch)}
          onChange={(chosen) => {
            setStretch(Number(chosen));
            setMovedViewOf(null);
          }}
          data={HEIGHT_STRETCHES.map((times) => ({ value: String(times), label: `×${times}` }))}
        />
        <Text size="xs" flex={1} truncate="end" data-testid="scan-slice-readout">
          {readout()}
        </Text>
        <ActionIcon variant="subtle" color="gray" aria-label="Close the slice" onClick={onClose}>
          <IconX size={14} />
        </ActionIcon>
      </Group>
      {slice.onePointIn > 1 && (
        <Text size="xs" c="yellow">
          This slice shows 1 in every {slice.onePointIn} of its points.
        </Text>
      )}
      <Box ref={sizeRef} flex={1} mih={0} style={{ overflow: 'hidden' }}>
        <canvas
          ref={canvasRef}
          width={size.width}
          height={size.height}
          style={{ display: 'block', cursor: 'crosshair', touchAction: 'none' }}
          onWheel={(event) => moveTo(zoomedAt(view, at(event), event.deltaY < 0 ? 1.25 : 0.8))}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            dragRef.current = { x: event.clientX, y: event.clientY, moved: 0 };
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (!drag) return;
            const [x, y] = [event.clientX - drag.x, event.clientY - drag.y];
            dragRef.current = { x: event.clientX, y: event.clientY, moved: drag.moved + Math.hypot(x, y) };
            moveTo(movedBy(view, x, y));
          }}
          onPointerUp={(event) => {
            const moved = dragRef.current?.moved ?? 0;
            dragRef.current = null;
            if (moved >= CLICK_MOVES_LESS_THAN_PIXELS) return;
            const index = pointNear(slice, view, at(event), CLICK_REACH_PIXELS);
            if (index === null) return;
            setMarksOf({ slice, indices: marked.length === 1 ? [...marked, index] : [index] });
          }}
        />
      </Box>
    </Paper>
  );
}
