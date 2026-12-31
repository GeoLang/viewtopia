import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { writeArrayBuffer } from 'geotiff';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const uploadForm = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/uploadForm', () => ({ uploadForm }));

import { useAuthStore } from '../../src/features/auth/store';
import { RasterUploadOffer } from '../../src/features/localRasters/RasterUploadOffer';
import { useRasterUploadStore } from '../../src/features/localRasters/uploadOffer';
import { useLayerHistoryStore } from '../../src/store/layerHistory';
import { useOgcLayerStore, type OGCLayer } from '../../src/store/ogcLayers';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const LOCAL: OGCLayer = { id: 'heights', name: 'Heights', type: 'local-raster', url: 'local-raster://heights/{z}/{x}/{y}', opacity: 0.4 };
const contents = writeArrayBuffer(new Uint8Array([1, 2, 3, 4]), { width: 2, height: 2, GeographicTypeGeoKey: 4326 });

beforeEach(() => {
  uploadForm.mockResolvedValue({ id: 'asset-1' });
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(url.includes('tilejson') ? { bounds: [7, 46, 8, 47] } : { tile_key: 'key' }),
  );
  useOgcLayerStore.setState({ layers: [LOCAL, { id: 'roads', name: 'Roads', type: 'wms', url: 'https://example.com/wms' }] });
  useLayerHistoryStore.getState().clear();
  useRasterUploadStore.setState({ offers: [], isUploading: false, problem: null });
  useRasterUploadStore.getState().offer({
    name: 'Heights',
    source: { kind: 'raster', path: 'heights.tif', crs: null, style: null },
    files: [{ path: 'heights.tif', file: new File([contents], 'heights.tif') }],
    reason: null,
    layerId: 'heights',
  });
  render(
    <MantineProvider env="test">
      <RasterUploadOffer />
    </MantineProvider>,
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAuthStore.setState({ token: null });
});

it('puts the uploaded raster in the place of the local one, and undo brings the file back', async () => {
  act(() => useAuthStore.setState({ token: 'jwt-token' }));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Upload' })));
  await waitFor(() => expect(screen.queryByTestId('raster-upload-offer')).toBeNull());
  const [heights, roads] = useOgcLayerStore.getState().layers;
  expect(heights).toMatchObject({
    id: 'heights',
    name: 'Heights',
    type: 'xyz',
    url: '/tiles/v1/assets/asset-1/imagery/{z}/{x}/{y}.png?tile_key=key',
    opacity: 0.4,
    bounds: [7, 46, 8, 47],
  });
  expect(roads.id).toBe('roads');
  act(() => useLayerHistoryStore.getState().undo());
  expect(useOgcLayerStore.getState().layers[0]).toMatchObject({ type: 'local-raster', url: LOCAL.url });
});

it('asks for a sign in, and shows why an upload failed', async () => {
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  act(() => useAuthStore.setState({ token: 'jwt-token' }));
  uploadForm.mockRejectedValue(new Error('Your storage is full.'));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Upload' })));
  expect(await screen.findByRole('alert')).toHaveTextContent('Your storage is full.');
  expect(useOgcLayerStore.getState().layers[0].type).toBe('local-raster');
});
