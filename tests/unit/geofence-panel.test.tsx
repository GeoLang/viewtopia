import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { GeofencePanel } from '../../src/components/tools/GeofencePanel';
import { detectFenceCrossings } from '../../src/features/spacetime/analysis/geofence';
import { useSpaceTimeStore } from '../../src/features/spacetime/store';
import { useDrawStore } from '../../src/store/draw';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

// jsdom has no ResizeObserver, which Mantine's SegmentedControl constructs on mount
window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const TRACK = {
  entityId: 'van',
  events: [
    { lng: 6, lat: 46.5, timestamp: 1000 },
    { lng: 7.5, lat: 46.5, timestamp: 2000 },
    { lng: 9, lat: 46.5, timestamp: 3000 },
  ],
} as Parameters<typeof detectFenceCrossings>[0][number];

const addButton = () => screen.getByRole('button', { name: 'Add Geofence' });

describe('GeofencePanel', () => {
  beforeEach(() => {
    useSpaceTimeStore.setState({ geofences: [] });
    useDrawStore.setState({ features: [] });
    render(
      <MantineProvider>
        <GeofencePanel onClose={() => {}} />
      </MantineProvider>,
    );
    fireEvent.change(screen.getByPlaceholderText('Fence name…'), { target: { value: 'Depot' } });
  });

  it('takes the last drawn polygon, and a track through it crosses the fence', async () => {
    fireEvent.click(screen.getByText('Polygon'));
    expect(addButton()).toBeDisabled();

    useDrawStore.setState({
      features: [
        {
          id: 'drawn',
          type: 'Polygon',
          coords: [
            [7, 46],
            [8, 46],
            [8, 47],
            [7, 47],
          ],
          color: '#a78bfa',
          lineWidth: 2,
        },
      ],
    });
    await screen.findByText('The last drawn polygon, 4 points.');
    fireEvent.click(addButton());

    const crossings = detectFenceCrossings([TRACK], useSpaceTimeStore.getState().geofences);
    expect(crossings.map(({ direction, timestamp }) => [direction, timestamp])).toEqual([
      ['enter', 2000],
      ['exit', 3000],
    ]);
  });

  it('adds no circle until it has coordinates', () => {
    expect(addButton()).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '46.5' } });
    fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '7.5' } });
    fireEvent.click(addButton());

    expect(useSpaceTimeStore.getState().geofences).toMatchObject([
      { type: 'circle', center: [7.5, 46.5], radius: 500 },
    ]);
  });
});
