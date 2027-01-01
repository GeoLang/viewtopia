import { Box, ColorSwatch, Group, SegmentedControl, Stack, Text } from '@mantine/core';
import { type ColorMode, HEIGHT_COLORS, classColor, classNamed } from './scanColors';
import type { ScanSummary } from './worker';

function Ramp({ colors, low, high }: { colors: string[]; low: string; high: string }) {
  return (
    <Stack gap={2}>
      <Box h={10} style={{ borderRadius: 3, background: `linear-gradient(to right, ${colors.join(', ')})` }} />
      <Group justify="space-between">
        <Text size="xs">{low}</Text>
        <Text size="xs">{high}</Text>
      </Group>
    </Stack>
  );
}

function ColorLegend({ mode, summary, unit }: { mode: ColorMode; summary: ScanSummary; unit: string }) {
  if (mode === 'own') return null;
  if (mode === 'height') {
    const [low, high] = summary.commonHeights;
    return <Ramp colors={HEIGHT_COLORS} low={`${low.toFixed(1)} ${unit}`} high={`${high.toFixed(1)} ${unit}`} />;
  }
  if (mode === 'intensity') {
    const [low, high] = summary.commonIntensities;
    return <Ramp colors={['#101010', '#ffffff']} low={`${low}`} high={`${high}`} />;
  }
  return (
    <Stack gap={2} data-testid="scan-classes">
      {Object.entries(summary.pointsByClass).map(([code, count]) => (
        <Group key={code} gap={6} wrap="nowrap">
          <ColorSwatch color={classColor(Number(code))} size={12} />
          <Text size="xs" flex={1} truncate="end">
            {classNamed(Number(code))}
          </Text>
          <Text size="xs" c="dimmed">
            {((100 * count) / summary.pointCount).toFixed(1)}%
          </Text>
        </Group>
      ))}
    </Stack>
  );
}

export function ColorBy({
  mode,
  onChange,
  summary,
  unit,
}: {
  mode: ColorMode;
  onChange: (mode: ColorMode) => void;
  summary: ScanSummary;
  unit: string;
}) {
  return (
    <>
      <SegmentedControl
        size="xs"
        aria-label="Colour by"
        value={mode}
        onChange={(chosen) => onChange(chosen as ColorMode)}
        data={[
          ...(summary.hasColor ? [{ value: 'own', label: 'Colour' }] : []),
          { value: 'height', label: 'Height' },
          { value: 'class', label: 'Class' },
          { value: 'intensity', label: 'Intensity' },
        ]}
      />
      <ColorLegend mode={mode} summary={summary} unit={unit} />
    </>
  );
}
