import { Button, Text } from '@mantine/core';
import type { MapMouseEvent } from 'maplibre-gl';
import { useEffect, useState } from 'react';
import { ValuesChart, type ChartValue } from '../../features/rasterValues/ValuesChart';
import { stepInterval, stepLabel, valueAtPlace, type StepSize } from '../../lib/geoplumb';
import { getActiveMapLibre, getPaneMapLibre } from '../../viewer/registry';

// one month of the ndvi layer took 6 to 8 seconds
const MOST_STEPS = 12;

interface PickedPlace {
  place: [longitude: number, latitude: number];
  steps: string[];
  stepSize: StepSize;
}

export function ValuesOverTime({ layer, steps, stepSize }: { layer: string; steps: string[]; stepSize: StepSize }) {
  const [isPicking, setIsPicking] = useState(false);
  const [picked, setPicked] = useState<PickedPlace | null>(null);
  const [chart, setChart] = useState<ChartValue[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!isPicking) return;
    const pick = ({ lngLat }: MapMouseEvent) => {
      const { lng, lat } = lngLat.wrap();
      // playback moves the steps every second, and each date takes the service seconds
      setPicked({ place: [lng, lat], steps: steps.slice(-MOST_STEPS), stepSize });
      setIsPicking(false);
    };
    const maps = [getActiveMapLibre(), getPaneMapLibre()].filter((map) => map !== null);
    for (const map of maps) map.on('click', pick);
    return () => {
      for (const map of maps) map.off('click', pick);
    };
  }, [isPicking, steps, stepSize]);

  useEffect(() => {
    if (!picked) return;
    const request = new AbortController();
    const readSteps = async () => {
      setProblem(null);
      setChart([]);
      for (const step of picked.steps) {
        const interval = stepInterval(step, picked.stepSize);
        // one at a time, since the service computes four of these at once for all its users
        const value = await valueAtPlace({ layer, place: picked.place, interval }, request.signal);
        if (request.signal.aborted) return;
        setChart((values) => [...values, { label: stepLabel(step, picked.stepSize), value }]);
      }
    };
    readSteps().catch((failure: Error) => {
      if (!request.signal.aborted) setProblem(failure.message);
    });
    return () => request.abort();
  }, [layer, picked]);

  const isReading = !!picked && chart.length < picked.steps.length && !problem;
  return (
    <div data-testid="values-over-time">
      <Button
        size="xs"
        variant={isPicking ? 'filled' : 'light'}
        color="violet"
        fullWidth
        onClick={() => setIsPicking(!isPicking)}
      >
        {isPicking ? 'Click a place on the map' : 'Values at a place'}
      </Button>
      {picked && (
        <>
          <Text size="xs" c="dimmed" mt={4}>
            {layer} at {picked.place[1].toFixed(5)}, {picked.place[0].toFixed(5)}
            {isReading ? `, ${chart.length} of ${picked.steps.length} dates read` : ''}
          </Text>
          <ValuesChart title={`Values of ${layer} over time`} values={chart} />
          {!isReading && chart.length > 0 && chart.every(({ value }) => value === null) && (
            <Text size="xs" c="dimmed">
              No value here on any of these dates.
            </Text>
          )}
        </>
      )}
      {problem && (
        <Text size="xs" c="red" role="alert">
          {problem}
        </Text>
      )}
    </div>
  );
}
