import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import type { VoxelPrimitive } from 'cesium';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VoxelStyleEditor } from '../../src/features/voxels/VoxelStyleEditor';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';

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
Element.prototype.scrollIntoView = vi.fn();

const OCEAN = { id: 'ocean', name: 'ocean.nc', url: '/ocean/tileset.json', visible: true };
const primitive = {
  provider: { names: ['temperature', 'salinity'], minimumValues: [[2], [30]], maximumValues: [[28], [37]] },
} as unknown as VoxelPrimitive;

function Editor() {
  const layer = useTiles3dLayerStore((state) => state.layers[0]);
  return <VoxelStyleEditor layer={layer} primitive={primitive} />;
}

const style = () => useTiles3dLayerStore.getState().layers[0].voxelStyle;

function type(label: string, value: string) {
  const input = screen.getByLabelText(label);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

beforeEach(() => {
  useTiles3dLayerStore.setState({ layers: [OCEAN] });
  render(
    <MantineProvider env="test">
      <Editor />
    </MantineProvider>,
  );
});

afterEach(cleanup);

it('sets both ends of the range, one after the other, and goes back to the whole range', () => {
  type('From', '10');
  type('To', '20');
  expect(style()).toMatchObject({ variable: 'temperature', minimum: 10, maximum: 20 });

  fireEvent.click(screen.getByRole('button', { name: 'Whole range' }));
  expect(style()).toMatchObject({ minimum: 2, maximum: 28 });
  expect(screen.getByLabelText('From')).toHaveValue('2');
});

it.each(['40', ''])('leaves the range as it was when From is "%s"', (text) => {
  type('From', text);
  expect(style()).toBeUndefined();
  expect(screen.getByText('Give two numbers, the lower one first.')).toBeInTheDocument();
});

it('starts another variable at its whole range, in the same palette', async () => {
  fireEvent.click(screen.getByRole('combobox', { name: 'Palette' }));
  fireEvent.click(await screen.findByRole('option', { name: 'plasma' }));
  fireEvent.click(screen.getByRole('combobox', { name: 'Variable' }));
  fireEvent.click(await screen.findByRole('option', { name: 'salinity' }));
  expect(style()).toEqual({ variable: 'salinity', minimum: 30, maximum: 37, ramp: 'plasma' });
});

it('shows a long bound rounded, and leaves it exact when the other end changes', () => {
  act(() =>
    useTiles3dLayerStore
      .getState()
      .setVoxelStyle('ocean', { variable: 'temperature', minimum: -12.844275474548, maximum: 28, ramp: 'viridis' }),
  );
  expect(screen.getByLabelText('From')).toHaveValue('-12.8443');
  type('To', '20');
  expect(style()).toMatchObject({ minimum: -12.844275474548, maximum: 20 });
});
