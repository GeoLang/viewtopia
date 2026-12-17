import { cleanup, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatPanel } from '../../src/components/ChatPanel';
import { useChatStore } from '../../src/store/chat';
import type { ReplyFigure } from '../../src/viewer/uiSpec';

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

function renderReplyWith(figures: ReplyFigure[]) {
  const chat = useChatStore.getState();
  chat.createSession('Session 1');
  chat.addMessage({ role: 'assistant', content: 'Here it is.' });
  for (const figure of figures) chat.addLastFigure(figure);
  render(
    <MantineProvider>
      <ChatPanel />
    </MantineProvider>,
  );
}

describe('images and tables under a reply', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    useChatStore.setState({ sessions: [], activeSessionId: null });
  });

  it('draws the heatmap file and the table of one run', async () => {
    const fetched = vi.fn(async () => new Response('png'));
    vi.stubGlobal('fetch', fetched);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:heat', revokeObjectURL: () => {} }));

    renderReplyWith([
      { type: 'image', path: 'outputs/heat map.png', title: 'Density' },
      { type: 'table', title: 'Cities', columns: ['Name', 'Score'], rows: [['London', '85'], ['Paris', '72']] },
    ]);

    expect((await screen.findByAltText('Density')).getAttribute('src')).toBe('blob:heat');
    expect(fetched).toHaveBeenCalledWith('/agent/outputs/heat%20map.png', expect.anything());
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Name', 'Score']);
    expect(screen.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['London', '85', 'Paris', '72']);
  });

  it('gives the reason when the image file is gone', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));

    renderReplyWith([{ type: 'image', path: 'outputs/heat.png', title: 'Density' }]);

    const failure = await screen.findByText(/could not be loaded/);
    expect(failure.textContent).toContain('the file is gone');
  });
});
