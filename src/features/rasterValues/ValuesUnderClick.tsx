import { Divider, Group, Loader, Stack, Text } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { imageryAssetIn } from '../../lib/tiletopiaAssets';
import { ogcLayerVisible, useOgcLayerStore } from '../../store/ogcLayers';
import { useAuthStore } from '../auth/store';
import type { LonLat } from '../rasterTools/rasterOps';
import type { NamedRaster } from './rasterColumns';
import { valuesAtPoints } from './rasterValues';
import { localRasterIn } from '../localRasters/drawLocalRaster';
import { shownNumber, ValuesChart } from './ValuesChart';

interface BandValue {
  band: number;
  value: number | null;
}

type Answer = { bands: BandValue[] } | { problem: string };

// a line through two bands shows nothing the two numbers do not
const FEWEST_BANDS_IN_A_CHART = 3;

function ValuesOfRaster({ raster: { name, input }, place }: { raster: NamedRaster; place: LonLat }) {
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    const request = new AbortController();
    setAnswer(null);
    valuesAtPoints(input, [place], request.signal)
      .then(({ bands, values: [atPlace] }) => {
        setAnswer(
          atPlace
            ? { bands: bands.map((band, index) => ({ band, value: atPlace[index] })) }
            : { problem: 'Outside this raster' },
        );
      })
      .catch((failure: Error) => {
        if (!request.signal.aborted) setAnswer({ problem: failure.message });
      });
    return () => request.abort();
  }, [input, place]);

  const text = () => {
    if (!answer) return <Loader size={12} color="violet" />;
    if ('problem' in answer) return answer.problem;
    if (answer.bands.every(({ value }) => value === null)) return 'No value here';
    return answer.bands
      .map(({ band, value }) => {
        const shown = value === null ? 'no value' : shownNumber(value);
        return answer.bands.length > 1 ? `b${band} ${shown}` : shown;
      })
      .join(', ');
  };

  return (
    <div data-testid="raster-value-row">
      <Text size="xs" c="violet.4" truncate title={name}>
        {name}
      </Text>
      <Text component="div" size="xs" c="dark.0" style={{ overflowWrap: 'anywhere' }}>
        {text()}
      </Text>
      {answer && 'bands' in answer && answer.bands.length >= FEWEST_BANDS_IN_A_CHART && (
        <ValuesChart
          title={`Values of the bands of ${name}`}
          values={answer.bands.map(({ band, value }) => ({ label: `b${band}`, value }))}
        />
      )}
    </div>
  );
}

interface LayerRaster extends NamedRaster {
  id: string;
  isLocal: boolean;
}

const TERRAIN: NamedRaster = { name: 'Terrain height, m', input: 'terrain' };

export function ValuesUnderClick({ place }: { place: LonLat }) {
  const layers = useOgcLayerStore((state) => state.layers);
  const isSignedIn = useAuthStore((state) => state.token !== null);
  const rasters = useMemo(
    () =>
      layers
        .filter(ogcLayerVisible)
        .flatMap((layer): LayerRaster[] => {
          const { id, name, url } = layer;
          const rasterId = localRasterIn(layer);
          if (rasterId) return [{ id, name, isLocal: true, input: { localRaster: rasterId } }];
          const asset = imageryAssetIn(url);
          return asset ? [{ id, name, isLocal: false, input: { asset } }] : [];
        })
        // later layers are drawn on top
        .reverse(),
    [layers],
  );

  const readable = isSignedIn ? rasters : rasters.filter(({ isLocal }) => isLocal);
  const needsAccount = readable.length < rasters.length;
  if (!isSignedIn && rasters.length === 0) return null;
  const [longitude, latitude] = place;
  return (
    <Stack gap={6} data-testid="raster-values">
      <Divider label="Raster values" labelPosition="left" />
      {readable.map((raster) => (
        <ValuesOfRaster key={raster.id} raster={raster} place={place} />
      ))}
      {isSignedIn && <ValuesOfRaster raster={TERRAIN} place={place} />}
      {needsAccount && (
        <Text size="xs" c="dimmed">
          Sign in to read the values of your rasters.
        </Text>
      )}
      <Group gap={4}>
        <Text size="xs" c="dimmed">
          At {latitude.toFixed(6)}, {longitude.toFixed(6)}
        </Text>
      </Group>
    </Stack>
  );
}
