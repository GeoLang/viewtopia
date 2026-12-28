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

function TrendText({ trend }: { trend: NonNullable<ImageSummary['trend']> }) {
  const { fell_square_metres: fell, rose_square_metres: rose } = trend;
  const { not_significant_square_metres: notSignificant, too_few_years_square_metres: tooFew } = trend;
  return (
    <>
      <Text size="xs" fw={600}>
        Significant fall: {formatArea(fell)}. Significant rise: {formatArea(rose)}. No significant trend:{' '}
        {formatArea(notSignificant)}.
      </Text>
      <Text size="xs">
        Change per year from {trend.first_year} to {trend.last_year}. In about 5 of 100 cells without a real trend, chance
        alone gives a significant one.
        {tooFew > 0 && ` ${formatArea(tooFew)} had clear images in fewer than 5 years and is left empty.`}
      </Text>
    </>
  );
}

function UnusualText({ unusual, years }: { unusual: NonNullable<ImageSummary['unusual']>; years: number }) {
  const { deviations, below_square_metres: below, above_square_metres: above } = unusual;
  return (
    <>
      <Text size="xs" fw={600}>
        Unusually low: {formatArea(below)}. Unusually high: {formatArea(above)}.
      </Text>
      <Text size="xs">
        Unusual is {deviations} standard deviations or more from the mean of the earlier years since {unusual.first_year}.
        {years < 10 && ' With few earlier years, chance alone makes about 1 cell in 10 unusual.'}
      </Text>
    </>
  );
}

function FilledText({ filled }: { filled: NonNullable<ImageSummary['filled']> }) {
  return (
    <Text size="xs" fw={600}>
      {filled.day}: {formatArea(filled.filled_square_metres)} filled from other days.
      {filled.empty_square_metres > 0 &&
        ` ${formatArea(filled.empty_square_metres)} had no clear image before or after and is left empty.`}
    </Text>
  );
}

function YearsText({ images }: { images: ImagesOfPeriod[] }) {
  const years = images.map(({ period, used }) => `${period[0].slice(0, 4)}: ${used}`);
  const [{ period }] = images;
  return (
    <Text size="xs" title={images.flatMap(({ days }) => days).join(', ')}>
      Images used from {period[0].slice(5)} to {period[1].slice(5)} of each year: {years.join(', ')}.
    </Text>
  );
}

export function ImageSummaryView({ images, change, credit, trend, unusual, filled, season }: ImageSummary) {
  const earlierYears = images.slice(1).filter(({ used }) => used > 0).length;
  return (
    <Stack gap={4} data-testid="image-summary">
      {change && (
        <Text size="xs" fw={600}>
          Fell by {change.least_change} or more: {formatArea(change.fell_square_metres)}. Rose by{' '}
          {change.least_change} or more: {formatArea(change.rose_square_metres)}.
        </Text>
      )}
      {trend && <TrendText trend={trend} />}
      {unusual && <UnusualText unusual={unusual} years={earlierYears} />}
      {filled && <FilledText filled={filled} />}
      {season && (
        <Text size="xs" fw={600}>
          No growing season was found in {formatArea(season.without_season_square_metres)}.
        </Text>
      )}
      {trend || unusual ? (
        <YearsText images={images} />
      ) : (
        images.map((ofPeriod) => <ImagesText key={ofPeriod.period.join()} images={ofPeriod} />)
      )}
      <Text size="xs" c="dimmed">
        {credit}
      </Text>
    </Stack>
  );
}
