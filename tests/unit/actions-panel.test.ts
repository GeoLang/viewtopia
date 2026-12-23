import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../src/actions/panel';
import { runAction } from '../../src/actions/registry';
import { useAppStore } from '../../src/store/app';

window.matchMedia = vi.fn().mockReturnValue({ matches: false });

describe('panel actions', () => {
  beforeEach(() => {
    useAppStore.setState({
      activePanel: null,
      mapCard: { tab: 'layers', folded: true },
      mapCardCrowdedOut: false,
    });
  });

  it('panel.open shows a toolbar panel by id', async () => {
    await expect(runAction('panel.open', { panel: 'dataSources' })).resolves.toEqual({
      text: 'Opened the Data Sources panel.',
    });
    expect(useAppStore.getState().activePanel).toBe('dataSources');
  });

  it('panel.open opens the map card at a tab and leaves the tool panel open', async () => {
    useAppStore.setState({ activePanel: 'measure' });
    await expect(runAction('panel.open', { panel: 'legend' })).resolves.toEqual({
      text: 'Opened the Legend panel.',
    });
    expect(useAppStore.getState().mapCard).toEqual({ tab: 'legend', folded: false });
    expect(useAppStore.getState().activePanel).toBe('measure');
    await expect(runAction('panel.open', { panel: 'legend' })).rejects.toThrow('already open');
  });

  it('panel.close folds the map card when no tool panel is open', async () => {
    useAppStore.setState({ mapCard: { tab: 'legend', folded: false } });
    await expect(runAction('panel.close', {})).resolves.toEqual({
      text: 'Folded the layers and legend card.',
    });
    expect(useAppStore.getState().mapCard).toEqual({ tab: 'legend', folded: true });
    await expect(runAction('panel.close', {})).rejects.toThrow('No panel is open.');
  });

  it('panel.open refuses an unknown id and names the real ones', async () => {
    await expect(runAction('panel.open', { panel: 'data' })).rejects.toThrow('dataSources');
    expect(useAppStore.getState().activePanel).toBeNull();
  });

  it('panel.open refuses to reopen the open panel', async () => {
    useAppStore.setState({ activePanel: 'dataSources' });
    await expect(runAction('panel.open', { panel: 'dataSources' })).rejects.toThrow(
      'already open',
    );
  });

  it('panel.close closes the open panel and refuses when none is', async () => {
    useAppStore.setState({ activePanel: 'dataSources' });
    await expect(runAction('panel.close', {})).resolves.toEqual({
      text: 'Closed the Data Sources panel.',
    });
    expect(useAppStore.getState().activePanel).toBeNull();
    await expect(runAction('panel.close', {})).rejects.toThrow('No panel is open.');
  });
});
