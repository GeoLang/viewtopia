import { Text } from '@mantine/core';
import { useState } from 'react';

export interface ChartValue {
  label: string;
  // null leaves a gap in the line
  value: number | null;
}

const WIDTH = 280;
const HEIGHT = 110;
const LEFT = 8;
const RIGHT = 8;
const TOP = 10;
const BOTTOM = 18;

export function shownNumber(value: number): string {
  return String(Number(value.toPrecision(7)));
}

export function ValuesChart({ title, values }: { title: string; values: ChartValue[] }) {
  const [pointedAt, setPointedAt] = useState<number | null>(null);
  const present = values.flatMap(({ value }) => (value === null ? [] : [value]));
  if (present.length === 0) return null;
  const lowest = Math.min(...present);
  const highest = Math.max(...present);
  const step = (WIDTH - LEFT - RIGHT) / values.length;
  const x = (index: number) => LEFT + (index + 0.5) * step;
  const y = (value: number) =>
    highest === lowest
      ? (TOP + HEIGHT - BOTTOM) / 2
      : HEIGHT - BOTTOM - ((value - lowest) / (highest - lowest)) * (HEIGHT - BOTTOM - TOP);
  const path = values
    .map(({ value }, index) => {
      if (value === null) return '';
      const continuesLine = index > 0 && values[index - 1].value !== null;
      return `${continuesLine ? 'L' : 'M'}${x(index)},${y(value)}`;
    })
    .join('');
  const pointed = pointedAt === null ? undefined : values[pointedAt];
  const pointedText = pointed && `${pointed.label}: ${pointed.value === null ? 'no value' : shownNumber(pointed.value)}`;

  return (
    <div>
      <svg
        role="img"
        aria-label={title}
        width="100%"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        style={{ display: 'block' }}
        onMouseMove={({ clientX, currentTarget }) => {
          const { left, width } = currentTarget.getBoundingClientRect();
          const position = ((clientX - left) / width) * WIDTH;
          setPointedAt(Math.min(Math.max(Math.floor((position - LEFT) / step), 0), values.length - 1));
        }}
        onMouseLeave={() => setPointedAt(null)}
      >
        <line
          x1={LEFT}
          x2={WIDTH - RIGHT}
          y1={HEIGHT - BOTTOM}
          y2={HEIGHT - BOTTOM}
          stroke="var(--mantine-color-dark-4)"
        />
        {pointedAt !== null && (
          <line x1={x(pointedAt)} x2={x(pointedAt)} y1={TOP} y2={HEIGHT - BOTTOM} stroke="var(--mantine-color-dark-3)" />
        )}
        <path d={path} fill="none" stroke="var(--mantine-color-violet-4)" strokeWidth={2} />
        {values.map(
          ({ label, value }, index) =>
            value !== null && (
              <circle
                key={label}
                cx={x(index)}
                cy={y(value)}
                r={pointedAt === index ? 5 : 4}
                fill="var(--mantine-color-violet-4)"
                stroke="var(--mantine-color-dark-7)"
                strokeWidth={2}
              />
            ),
        )}
        <text x={LEFT} y={HEIGHT - 5} fontSize={10} fill="var(--mantine-color-dark-2)">
          {values[0].label}
        </text>
        {values.length > 1 && (
          <text x={WIDTH - RIGHT} y={HEIGHT - 5} fontSize={10} textAnchor="end" fill="var(--mantine-color-dark-2)">
            {values[values.length - 1].label}
          </text>
        )}
      </svg>
      <Text size="xs" c="dimmed">
        {pointedText ?? `Lowest ${shownNumber(lowest)}, highest ${shownNumber(highest)}`}
      </Text>
    </div>
  );
}
