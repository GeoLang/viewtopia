import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { MapCapture } from '../../src/features/printLayout/capture';
import { mapImageDataUrl } from '../../src/features/printLayout/imageExport';
import { metersPerCssPixel, niceScaleBar } from '../../src/lib/scaleBar';
import exportMap from '../../src/plugins/export-map';
import type { PluginContext } from '../../src/plugins/sdk';
import { useAppStore } from '../../src/store/app';
import { setActiveMapLibre } from '../../src/viewer/registry';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const ZOOM = 14;
const context = {
  save: vi.fn(),
  restore: vi.fn(),
  translate: vi.fn(),
  drawImage: vi.fn(),
  fillRect: vi.fn(),
  fillText: vi.fn(),
  measureText: (text: string) => ({ width: text.length * 6 }),
};

function mapCanvas(width: number, height: number): HTMLCanvasElement {
  return { width: width * 2, height: height * 2, clientWidth: width, clientHeight: height } as HTMLCanvasElement;
}

/** where the map lands on the image, with any translate before it added in */
function drawnMap() {
  const [left, top] = context.translate.mock.calls[0] ?? [0, 0];
  const [, x, y, width, height] = context.drawImage.mock.calls[0];
  return { x: left + x, y: top + y, width, height };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,x');
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(() => {});
  useAppStore.setState({ activeTab: 'globe', renderer: 'maplibre' });
});

afterEach(() => {
  cleanup();
  setActiveMapLibre(null);
  vi.restoreAllMocks();
});

it.each([
  { map: [800, 400], expected: { x: 0, y: 200, width: 800, height: 400 } },
  { map: [400, 800], expected: { x: 200, y: 0, width: 400, height: 800 } },
])('a print layout image keeps the shape of a $map map', async ({ map: [width, height], expected }) => {
  const capture = {
    settle: async () => {},
    renderFrame: () => {},
    canvas: () => mapCanvas(width, height),
  } as MapCapture;

  await mapImageDataUrl(capture, 'png', { width: 800, height: 800 });

  expect(drawnMap()).toEqual(expected);
});

it.each([
  { map: [800, 400], expected: { x: 0, y: 200, width: 800, height: 400 } },
  { map: [400, 800], expected: { x: 200, y: 0, width: 400, height: 800 } },
])('Export Map keeps the shape of a $map map and its scale', ({ map: [width, height], expected }) => {
  setActiveMapLibre({
    redraw: () => {},
    getCanvas: () => mapCanvas(width, height),
    getCenter: () => ({ lat: 0, lng: 0 }),
    getZoom: () => ZOOM,
    getStyle: () => ({ sources: {} }),
  } as unknown as MapLibreMap);
  render(
    <MantineProvider>
      <exportMap.Panel ctx={{} as PluginContext} />
    </MantineProvider>,
  );
  for (const label of ['Width (px)', 'Height (px)']) {
    fireEvent.change(screen.getByLabelText(label), { target: { value: '800' } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));

  expect(screen.getByText('Exported.')).toBeInTheDocument();
  expect(drawnMap()).toEqual(expected);
  // one output pixel is one css pixel of the map here
  const bar = niceScaleBar(metersPerCssPixel(0, ZOOM), 100);
  expect(context.fillText).toHaveBeenCalledWith(bar.label, expect.any(Number), expect.any(Number));
  expect(context.fillRect.mock.calls[0][2]).toBeCloseTo(bar.length, 6);
});
