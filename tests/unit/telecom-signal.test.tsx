import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignalAtDistance } from '../../src/plugins/telecom/SignalAtDistance';
import { pathLossDb } from '../../src/plugins/telecom/signal';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

afterEach(cleanup);

describe('path loss', () => {
  // 3GPP TR 43.030 section 3.4.1, urban, mast 50 m and mobile 1.5 m high
  it.each([
    { frequencyMhz: 900, atOneKm: 123.3, perDecade: 33.7 },
    { frequencyMhz: 1800, atOneKm: 133.2, perDecade: 33.8 },
  ])('is the published one at $frequencyMhz MHz', ({ frequencyMhz, atOneKm, perDecade }) => {
    for (const distanceKm of [1, 2, 5, 10, 20]) {
      const published = atOneKm + perDecade * Math.log10(distanceKm);
      expect(Math.abs(pathLossDb(frequencyMhz, 50, distanceKm) - published)).toBeLessThan(0.15);
    }
  });
});

describe('Signal at a distance', () => {
  const show = (tower: Parameters<typeof SignalAtDistance>[0]['tower']) =>
    render(
      <MantineProvider>
        <SignalAtDistance tower={tower} />
      </MantineProvider>,
    );
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it('starts from the picked tower and takes the loss from its power', () => {
    show({ frequency: 900, power: 60, height: 50 });
    // 60 dBm minus 123.3 dB
    expect(screen.getByTestId('signal-result')).toHaveTextContent('-63.3 dBm, after a loss of 123.3 dB');
    type('Distance (km)', '10');
    expect(screen.getByTestId('signal-result')).toHaveTextContent('-97.1 dBm');
  });

  it('asks for the power of a tower without one', () => {
    show({ frequency: 900, power: 0, height: 50 });
    expect(screen.queryByTestId('signal-result')).toBeNull();
  });

  it('gives no number outside the range of the formula', () => {
    show({ frequency: 3500, power: 60, height: 50 });
    expect(screen.getByText('The formula holds for 150 to 2000 MHz.')).toBeInTheDocument();
    expect(screen.queryByTestId('signal-result')).toBeNull();
    type('Frequency (MHz)', '1800');
    expect(screen.getByTestId('signal-result')).toBeInTheDocument();
    type('Distance (km)', '0.5');
    expect(screen.getByText('The formula holds from 1 to 20 km.')).toBeInTheDocument();
    expect(screen.queryByTestId('signal-result')).toBeNull();
  });
});
