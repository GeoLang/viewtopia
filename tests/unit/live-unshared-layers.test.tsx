import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { ShareLayerButton } from '../../src/components/layers/ShareLayerButton';
import { captureStateForNewDocument, startDocumentBridge } from '../../src/live/documentBridge';
import { useLiveStore } from '../../src/live/liveStore';
import { emptyLiveDocument, type LiveRole } from '../../src/live/types';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { FakeAgoraServer } from './stubs/fakeAgoraServer';
import { draw, stubMantineBrowserGlobals } from './stubs/liveTestHelpers';

function agentLayer(id: string): AgentLayer {
  return {
    id,
    name: id,
    color: '#ff0000',
    geojson: {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} },
      ],
    },
  };
}

let server: FakeAgoraServer;
let stopBridge: () => void;

function join(role: LiveRole = 'edit'): void {
  useLiveStore.getState().connect({ documentId: 'doc-1', token: 'jwt-token', role });
  server.accept({ role });
}

function publishedLayerIds(): string[] {
  return Object.keys(server.document.layers).sort();
}

function agentLayerIds(): string[] {
  return useAgentLayerStore.getState().layers.map((layer) => layer.id).sort();
}

describe('layers on screen before joining a live map', () => {
  beforeEach(() => {
    stubMantineBrowserGlobals();
    useAppStore.setState({ layers: [], bookmarks: [] });
    useAgentLayerStore.setState({ layers: [], rasterLayers: [] });
    useOgcLayerStore.setState({ layers: [] });
    useTiles3dLayerStore.setState({ layers: [] });
    server = new FakeAgoraServer();
    server.document = emptyLiveDocument('shared map');
    server.install();
    stopBridge = startDocumentBridge();
  });

  afterEach(() => {
    cleanup();
    useLiveStore.getState().disconnect();
    stopBridge();
    server.restore();
    vi.unstubAllGlobals();
  });

  it('stay out of the document while a layer added afterwards is published', () => {
    useAgentLayerStore.getState().addLayer(agentLayer('private'), false);
    join();

    useAgentLayerStore.getState().addLayer(agentLayer('added'), false);

    expect(publishedLayerIds()).toEqual(['added']);
    expect(agentLayerIds()).toEqual(['added', 'private']);
  });

  it('stay on screen when a peer edits the document', () => {
    useAgentLayerStore.getState().addLayer(agentLayer('private'), false);
    join();

    server.applyFromPeer('ada', 'layers/rivers', {
      layerId: 'rivers',
      name: 'Rivers',
      type: 'geojson',
      visible: true,
      opacity: 1,
      order: 'V',
      source: { kind: 'geojson', geojson: agentLayer('rivers').geojson },
    });

    expect(agentLayerIds()).toEqual(['private', 'rivers']);
    expect(publishedLayerIds()).toEqual(['rivers']);
  });

  it('are all published when the user starts the live map', () => {
    useAgentLayerStore.getState().addLayer(agentLayer('mine'), false);
    captureStateForNewDocument();
    join();

    expect(publishedLayerIds()).toEqual(['mine']);
  });

  it('are published one at a time by their share button', () => {
    useAgentLayerStore.getState().addLayer(agentLayer('parks'), false);
    useAgentLayerStore.getState().addLayer(agentLayer('private'), false);
    join();
    draw(<ShareLayerButton layerId="parks" layerName="parks" />);

    fireEvent.click(screen.getByTestId('layer-share'));

    expect(publishedLayerIds()).toEqual(['parks']);
    expect(screen.queryByTestId('layer-share')).not.toBeInTheDocument();
  });

  it('have no share button for a member who may only view', () => {
    useAgentLayerStore.getState().addLayer(agentLayer('parks'), false);
    join('view');
    draw(<ShareLayerButton layerId="parks" layerName="parks" />);

    expect(screen.queryByTestId('layer-share')).not.toBeInTheDocument();
  });
});
