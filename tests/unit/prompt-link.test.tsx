import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const agentPrompts = vi.hoisted(() => [] as string[]);
vi.mock('@ag-ui/client', () => ({
  HttpAgent: class {
    constructor(config: { initialMessages: Array<{ content: string }> }) {
      agentPrompts.push(config.initialMessages[0].content);
    }
    async runAgent() {}
  },
}));
vi.mock('../../src/lib/agentSessions', () => ({ ensureBackendSession: vi.fn(async () => {}) }));

vi.mock('../../src/components/ViewerArea', () => ({
  ViewerArea: () => <div data-testid="viewer-area" />,
}));
vi.mock('../../src/components/ToolPanels', () => ({
  ToolPanels: () => <div data-testid="tool-panels" />,
}));
vi.mock('../../src/features/spacetime/SpaceTimePanel', () => ({
  SpaceTimePanel: () => <div data-testid="spacetime-panel" />,
}));
vi.mock('../../src/overlay/OverlayCornerHandles', () => ({
  OverlayCornerHandles: () => <div data-testid="overlay-handles" />,
}));
vi.mock('../../src/onboarding/FirstRunOverlay', () => ({
  FirstRunOverlay: () => <div data-testid="first-run" />,
}));
vi.mock('../../src/components/TourOverlay', () => ({
  TourOverlay: () => <div data-testid="tour" />,
}));
vi.mock('../../src/components/CommandPalette', () => ({ CommandPalette: () => null }));
vi.mock('../../src/components/WindowDropZone', () => ({ WindowDropZone: () => null }));
vi.mock('../../src/features/tilesets/TilesetOffer', () => ({ TilesetOffer: () => null }));
vi.mock('../../src/live/MapPresence', () => ({ MapPresence: () => null }));

vi.mock(import('../../src/offline/sync'), async (importOriginal) => ({
  ...(await importOriginal()),
  initSync: vi.fn(),
}));
vi.mock('../../src/offline/appShellWorker', () => ({ registerAppShellWorker: vi.fn() }));
vi.mock('../../src/live/documentBridge', () => ({ startDocumentBridge: () => () => {} }));
vi.mock('../../src/live/joinFromLink', () => ({ useJoinLiveFromLink: vi.fn() }));
vi.mock('../../src/projects/joinFromLink', () => ({ useJoinProjectFromLink: vi.fn() }));
vi.mock('../../src/hooks/useBackendDiscovery', () => ({ useBackendDiscovery: vi.fn() }));
vi.mock('../../src/lib/embedMessaging', () => ({ useEmbedMessaging: vi.fn() }));
vi.mock('../../src/projects/api', () => ({
  createProject: vi.fn(),
  deleteProject: vi.fn(),
  listProjects: vi.fn(),
  listWorkspaceProjects: vi.fn(),
  updateProject: vi.fn(),
}));
vi.mock('../../src/offline/db', () => ({
  hasIndexedDb: () => false,
  projectMaps: { getAll: vi.fn(async () => []), get: vi.fn(), put: vi.fn(), remove: vi.fn() },
  pendingOps: { count: vi.fn(async () => 0), getAll: vi.fn(async () => []) },
}));

import { App } from '../../src/App';
import { useAuthStore } from '../../src/features/auth/store';
import { MAXIMUM_LINKED_PROMPT_LENGTH } from '../../src/lib/promptLink';
import { useAppStore } from '../../src/store/app';
import { useChatStore } from '../../src/store/chat';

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
Element.prototype.scrollTo = vi.fn();

const PROMPT = 'Rank Leslieville & Liberty Village for a café';

function openLink(search: string): void {
  history.replaceState(null, '', `/${search}`);
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

const messageBox = () => screen.getByLabelText<HTMLTextAreaElement>('Message');

beforeEach(() => {
  agentPrompts.length = 0;
  useAuthStore.setState({ loggedIn: false, user: null, token: null });
  useAppStore.setState({ chatMode: false, navOpened: false });
  useChatStore.setState({ sessions: [], activeSessionId: null, streaming: false, followUp: null, queuedPrompt: null });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

describe('a link with a prompt', () => {
  it('fills the message box, opens the chat and sends nothing until the user does', async () => {
    openLink(`?prompt=${encodeURIComponent(PROMPT)}`);

    expect(messageBox().value).toBe(PROMPT);
    expect(useAppStore.getState().navOpened).toBe(true);
    await act(async () => {});
    expect(agentPrompts).toEqual([]);
    expect(useChatStore.getState().activeMessages()).toEqual([]);

    fireEvent.click(screen.getByLabelText('Send message'));
    await waitFor(() => expect(agentPrompts).toEqual([PROMPT]));
  });

  it('is not sent by Enter outside the message box', async () => {
    openLink(`?prompt=${encodeURIComponent(PROMPT)}`);

    fireEvent.keyDown(document.body, { key: 'Enter' });
    await act(async () => {});
    expect(messageBox().value).toBe(PROMPT);
    expect(agentPrompts).toEqual([]);

    fireEvent.keyDown(messageBox(), { key: 'Enter' });
    await waitFor(() => expect(agentPrompts).toEqual([PROMPT]));
  });

  it('removes only the prompt from the address bar', () => {
    openLink(`?renderer=x&prompt=${encodeURIComponent(PROMPT)}#cam=1,2`);

    expect(location.search).toBe('?renderer=x');
    expect(location.hash).toBe('#cam=1,2');
  });

  it('keeps the filled box through sign-in', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url === '/api/v1/auth/login'
        ? Response.json({ token: 'tt_key', user: { email: 'visitor@example.com' } })
        : new Response(null, { status: 404 }),
    ));
    openLink(`?prompt=${encodeURIComponent(PROMPT)}`);

    await act(async () => {
      await useAuthStore.getState().login('visitor@example.com', 'password');
    });

    expect(screen.getByLabelText('Account')).toBeTruthy();
    expect(messageBox().value).toBe(PROMPT);
    expect(agentPrompts).toEqual([]);
  });

  it('collapses whitespace and cuts a long prompt', () => {
    openLink(`?prompt=${encodeURIComponent(`a\n\n\n b${'c'.repeat(MAXIMUM_LINKED_PROMPT_LENGTH)}`)}`);

    expect(messageBox().value).toHaveLength(MAXIMUM_LINKED_PROMPT_LENGTH);
    expect(messageBox().value.startsWith('a bc')).toBe(true);
  });

  it.each(['embed=1', 'live=token', 'doc=map-1'])('leaves the box empty with %s', (hidingParameter) => {
    openLink(`?${hidingParameter}&prompt=${encodeURIComponent(PROMPT)}`);

    expect(messageBox().value).toBe('');
    expect(location.search).toBe(`?${hidingParameter}`);
  });
});
