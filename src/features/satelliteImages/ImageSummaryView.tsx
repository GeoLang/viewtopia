import { Stack, Text } from '@mantine/core';
import type { ImagesOfPeriod, ImageSummary } from '../rasterTools/rasterOps';
import { formatArea } from '../scenario/compare';

function imageCount(count: number): string {
  return count === 1 ? '1 image' : `${count} images`;
}

function ImagesText({ images }: { images: ImagesOfPeriod }) {
  const { period, days, found, used, too_cloudy: tooCloudy } = images;
  const { fewest_per_cell: fewest, most_per_cell: most, square_metres_without_image: without } = images;
  const notUsed = [
    tooCloudy > 0 && `${tooCloudy} with too much cloud`,
    found - tooCloudy - used > 0 && `${found - tooCloudy - used} without a clear cell here`,
  ].filter(Boolean);
  return (
    <Text size="xs" title={days.join(', ')}>
      {period[0]} to {period[1]}: {imageCount(used)} used
      {notUsed.length > 0 && `, not used: ${notUsed.join(', ')}`}. Clear images per cell: {fewest} to {most}.
      {without > 0 && ` ${formatArea(without)} had none and is left empty.`}
    </Text>
  );
}

export function ImageSummaryView({ images, change, credit }: ImageSummary) {
  return (
    <Stack gap={4} data-testid="image-summary">
      {change && (
        <Text size="xs" fw={600}>
          Fell by {change.least_change} or more: {formatArea(change.fell_square_metres)}. Rose by{' '}
          {change.least_change} or more: {formatArea(change.rose_square_metres)}.
        </Text>
      )}
      {images.map((ofPeriod) => (
        <ImagesText key={ofPeriod.period.join()} images={ofPeriod} />
      ))}
      <Text size="xs" c="dimmed">
        {credit}
      </Text>
    </Stack>
  );
}
