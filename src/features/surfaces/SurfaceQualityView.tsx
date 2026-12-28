import { Stack, Text } from '@mantine/core';
import { numberText } from '../../lib/numberText';
import type { SurfaceQuality } from '../rasterTools/rasterOps';
import { VariogramChart } from './VariogramChart';

export function SurfaceQualityView({ quality }: { quality: SurfaceQuality }) {
  const { points, averaged_points: averaged, leave_one_out: check, variogram } = quality;
  return (
    <Stack gap={6} data-testid="surface-quality">
      <Text size="xs">
        Typical error {numberText(check.root_mean_square_error)}, mean error {numberText(check.mean_error)}, in the unit
        of the column. {check.points === points ? 'Each point' : `Each of ${check.points} points`} was left out in turn
        and estimated from the others.
      </Text>
      <Text size="xs" c="dimmed">
        {points.toLocaleString('en')} points.
        {averaged > 0 && ` ${averaged} more at the same place as another were averaged with it.`}
      </Text>
      {variogram && <VariogramChart variogram={variogram} />}
    </Stack>
  );
}
