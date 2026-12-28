import { Text } from '@mantine/core';
import { distanceLabel } from '../../components/tools/distanceLabel';
import { numberText } from '../../lib/numberText';
import type { SurfaceQuality } from '../rasterTools/rasterOps';

const WIDTH = 300;
const HEIGHT = 170;
const PLOT = { left: 48, right: 292, top: 10, bottom: 134 };
const MARK_RADIUS = 4;
const HIT_RADIUS = 10;

function axisText(value: number): string {
  return value.toLocaleString('en', { maximumSignificantDigits: 3, notation: value >= 100_000 ? 'compact' : 'standard' });
}

export function VariogramChart({ variogram }: { variogram: NonNullable<SurfaceQuality['variogram']> }) {
  const { model, nugget, sill, range, lags, line } = variogram;
  const longest = line[line.length - 1][0];
  const highest = 1.05 * Math.max(...lags.map((lag) => lag.semivariance), ...line.map(([, value]) => value));
  const x = (distance: number) => PLOT.left + (distance / longest) * (PLOT.right - PLOT.left);
  const y = (value: number) => PLOT.bottom - (value / highest) * (PLOT.bottom - PLOT.top);
  const path = line.map(([distance, value], index) => `${index === 0 ? 'M' : 'L'}${x(distance)},${y(value)}`).join(' ');
  const hasNoStructure = sill - nugget < 0.05 * sill;
  return (
    <figure style={{ margin: 0 }} data-testid="variogram">
      <Text size="xs" fw={600}>
        Variogram: how much values differ over distance
      </Text>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" role="img" aria-label={`Variogram, ${model} model`}>
        {[0, 0.5, 1].map((share) => (
          <g key={share} fontSize={10} fill="var(--mantine-color-dimmed)">
            <line
              x1={PLOT.left}
              x2={PLOT.right}
              y1={y(share * highest)}
              y2={y(share * highest)}
              stroke="var(--mantine-color-default-border)"
            />
            <text x={PLOT.left - 6} y={y(share * highest) + 3} textAnchor="end">
              {axisText(share * highest)}
            </text>
            <text
              x={x(share * longest)}
              y={PLOT.bottom + 14}
              textAnchor={share === 0 ? 'start' : share === 1 ? 'end' : 'middle'}
            >
              {distanceLabel(share * longest)}
            </text>
          </g>
        ))}
        <text x={(PLOT.left + PLOT.right) / 2} y={HEIGHT - 6} textAnchor="middle" fontSize={10} fill="var(--mantine-color-dimmed)">
          Distance between two points
        </text>
        <path d={path} fill="none" stroke="var(--mantine-color-violet-5)" strokeWidth={2} />
        {lags.map(({ distance, semivariance, pairs }) => (
          <g key={distance}>
            <circle
              cx={x(distance)}
              cy={y(semivariance)}
              r={MARK_RADIUS}
              fill="var(--mantine-color-text)"
              stroke="var(--mantine-color-body)"
              strokeWidth={2}
            />
            <circle cx={x(distance)} cy={y(semivariance)} r={HIT_RADIUS} fill="transparent">
              <title>{`${distanceLabel(distance)}: ${numberText(semivariance)}, ${pairs.toLocaleString('en')} pairs`}</title>
            </circle>
          </g>
        ))}
      </svg>
      <Text size="xs" c="dimmed">
        Dots: the points. Line: the {model} model, nugget {numberText(nugget)}, sill {numberText(sill)}, range{' '}
        {distanceLabel(range)}.
      </Text>
      {hasNoStructure && (
        <Text size="xs" c="yellow">
          Near points differ as much as far ones, so this surface is little more than the mean of the points.
        </Text>
      )}
    </figure>
  );
}
