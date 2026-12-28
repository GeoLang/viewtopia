import type { ImageMeasure, ImageResult } from './imagePeriods';

export interface ResultChoice {
  value: 'change' | ImageResult;
  label: string;
  description: string;
}

export const RESULT_CHOICES: ResultChoice[] = [
  { value: 'period', label: 'One period', description: 'One value for each cell from the clear images between two days.' },
  { value: 'change', label: 'Change since an earlier period', description: 'The period minus an earlier one.' },
  {
    value: 'trend',
    label: 'Trend over years',
    description:
      'The change per year, from one value for the same days of each year. Only significant trends are drawn: brown fell, green rose.',
  },
  {
    value: 'unusual',
    label: 'Unusual against earlier years',
    description:
      'How far the period is from the mean of the same days in earlier years, in standard deviations: brown is below it, green above.',
  },
  {
    value: 'filled',
    label: 'One day, gaps filled',
    description: 'The values on one day. Under clouds they are estimated from the clear images before and after it.',
  },
  {
    value: 'season',
    label: 'Growing season',
    description:
      'The day of the year on which half of the green-up is reached, the day of the peak, and the day on which half of the fall is reached. The map shows the start.',
  },
];

export const isYearly = (result: ResultChoice['value']) => result === 'trend' || result === 'unusual';
export const takesStatistic = (result: ResultChoice['value']) => result !== 'filled' && result !== 'season';

export function canShow(measure: ImageMeasure, result: ResultChoice['value']): boolean {
  return result !== 'season' || measure.value_range !== null;
}
