import { beforeEach, describe, expect, it, vi } from 'vitest';

const cache = vi.hoisted(() => new Map<string, { id: string; dataUrl: string }>());

const api = vi.hoisted(() => ({
  uploadProjectAttachment: vi.fn(),
  getProjectAttachmentDataUrl: vi.fn(),
}));

vi.mock('../../src/projects/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/projects/api')>()),
  ...api,
}));

vi.mock('../../src/offline/db', () => ({
  overlayImages: {
    get: vi.fn(async (id: string) => cache.get(id)),
    put: vi.fn(async (image: { id: string; dataUrl: string }) => {
      cache.set(image.id, image);
    }),
  },
  projectMaps: { getAll: vi.fn(async () => []), get: vi.fn(), put: vi.fn(), remove: vi.fn() },
}));

import {
  restoreImageOverlays,
  serializeProject,
  storeOverlayImages,
} from '../../src/features/project/projectFile';
import { PtolemyRequestError } from '../../src/projects/api';
import {
  useAgentLayerStore,
  type AgentRasterLayer,
  type ImageOverlayEntry,
} from '../../src/store/agentLayers';

const PROJECT = 'project-1';
const BITMAP = 'data:image/png;base64,aGVsbG8=';

function overlay(id: string, extra: Partial<AgentRasterLayer> = {}): AgentRasterLayer {
  return {
    id,
    name: `overlay ${id}`,
    url: BITMAP,
    corners: {
      topLeft: [12.3, 45.5],
      topRight: [12.4, 45.5],
      bottomRight: [12.4, 45.4],
      bottomLeft: [12.3, 45.4],
    },
    opacity: 1,
    visible: true,
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  cache.clear();
  api.uploadProjectAttachment.mockResolvedValue('attachment-1');
  api.getProjectAttachmentDataUrl.mockResolvedValue(BITMAP);
  useAgentLayerStore.setState({
    layers: [],
    rasterLayers: [],
    missingOverlays: [],
    markers: [],
    generation: 0,
  });
});

describe('an overlay bitmap goes to the project', () => {
  it('uploads it and puts the attachment id on the layer', async () => {
    useAgentLayerStore.setState({ rasterLayers: [overlay('venice')] });

    await storeOverlayImages(useAgentLayerStore.getState().rasterLayers, PROJECT);

    expect(api.uploadProjectAttachment).toHaveBeenCalledWith(PROJECT, 'overlay venice', BITMAP);
    expect(useAgentLayerStore.getState().rasterLayers[0].attachmentId).toBe('attachment-1');
    expect(cache.get('venice')?.dataUrl).toBe(BITMAP);
  });

  it('leaves one that is already up there alone', async () => {
    useAgentLayerStore.setState({
      rasterLayers: [overlay('venice', { attachmentId: 'attachment-1' })],
    });

    await storeOverlayImages(useAgentLayerStore.getState().rasterLayers, PROJECT);

    expect(api.uploadProjectAttachment).not.toHaveBeenCalled();
  });

  it('caches every bitmap even when an upload fails', async () => {
    api.uploadProjectAttachment.mockRejectedValue(new Error('offline'));
    useAgentLayerStore.setState({ rasterLayers: [overlay('venice'), overlay('padua')] });

    await expect(storeOverlayImages(useAgentLayerStore.getState().rasterLayers, PROJECT)).rejects.toThrow('offline');

    expect(cache.has('venice')).toBe(true);
    expect(cache.has('padua')).toBe(true);
  });

  it('uploads nothing for a project file, which names only ids', async () => {
    useAgentLayerStore.setState({ rasterLayers: [overlay('venice')] });

    await storeOverlayImages(useAgentLayerStore.getState().rasterLayers);

    expect(api.uploadProjectAttachment).not.toHaveBeenCalled();
    expect(cache.get('venice')?.dataUrl).toBe(BITMAP);
  });
});

describe('an overlay this browser has never seen', () => {
  const entry: ImageOverlayEntry = {
    id: 'venice',
    name: 'overlay venice',
    attachmentId: 'attachment-1',
    corners: overlay('venice').corners,
    opacity: 1,
    visible: true,
  };

  it('is downloaded from the project and cached', async () => {
    await restoreImageOverlays([entry], PROJECT);

    expect(api.getProjectAttachmentDataUrl).toHaveBeenCalledWith(PROJECT, 'attachment-1');
    expect(useAgentLayerStore.getState().rasterLayers[0].url).toBe(BITMAP);
    expect(cache.get('venice')?.dataUrl).toBe(BITMAP);
  });

  it('comes from the cache when this browser already has it', async () => {
    cache.set('venice', { id: 'venice', dataUrl: BITMAP });

    await restoreImageOverlays([entry], PROJECT);

    expect(api.getProjectAttachmentDataUrl).not.toHaveBeenCalled();
    expect(useAgentLayerStore.getState().rasterLayers[0].url).toBe(BITMAP);
  });

  it('is not drawn when the download fails, and stays in the next save', async () => {
    api.getProjectAttachmentDataUrl.mockRejectedValue(new Error('offline'));

    await restoreImageOverlays([entry], PROJECT);

    expect(useAgentLayerStore.getState().rasterLayers).toHaveLength(0);
    expect(serializeProject('Venice').imageOverlays).toEqual([entry]);
  });

  it('leaves the next save when the server has deleted its bitmap', async () => {
    api.getProjectAttachmentDataUrl.mockRejectedValue(
      new PtolemyRequestError(404, '', 'GET', '/attachments/attachment-1'),
    );

    await restoreImageOverlays([entry], PROJECT);

    expect(serializeProject('Venice').imageOverlays).toEqual([]);
  });

  it('is not drawn over a project opened while it was downloading', async () => {
    let answer: (dataUrl: string) => void = () => {};
    api.getProjectAttachmentDataUrl.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const restoring = restoreImageOverlays([entry], PROJECT);
    await restoreImageOverlays([], 'project-2');
    answer(BITMAP);
    await restoring;

    expect(useAgentLayerStore.getState().rasterLayers).toHaveLength(0);
  });

  it('is skipped when the snapshot names no attachment', async () => {
    const { attachmentId: _unused, ...withoutAttachment } = entry;

    await restoreImageOverlays([withoutAttachment], PROJECT);

    expect(api.getProjectAttachmentDataUrl).not.toHaveBeenCalled();
    expect(useAgentLayerStore.getState().rasterLayers).toHaveLength(0);
  });
});
