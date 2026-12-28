import type { Period } from './imagePeriods';

function dayText(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

export function lastWholeMonth(today: Date): Period {
  const [year, month] = [today.getUTCFullYear(), today.getUTCMonth()];
  // day 0 is the last day of the month before
  return [dayText(year, month - 1, 1), dayText(year, month, 0)];
}

export function oneYearEarlier([first, last]: Period): Period {
  const earlier = (day: string) => {
    const [year, month, date] = day.split('-').map(Number);
    const lastOfMonth = new Date(Date.UTC(year - 1, month, 0)).getUTCDate();
    return dayText(year - 1, month - 1, Math.min(date, lastOfMonth));
  };
  return [earlier(first), earlier(last)];
}
