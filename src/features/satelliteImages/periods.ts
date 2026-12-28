import type { Period } from './imagePeriods';

function dayText(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

export function lastWholeMonth(today: Date): Period {
  const [year, month] = [today.getUTCFullYear(), today.getUTCMonth()];
  // day 0 is the last day of the month before
  return [dayText(year, month - 1, 1), dayText(year, month, 0)];
}

export function lastWholeYear(today: Date): Period {
  const year = today.getUTCFullYear() - 1;
  return [`${year}-01-01`, `${year}-12-31`];
}

const DAY_MILLISECONDS = 86_400_000;

export function daysIn([first, last]: Period): number {
  return (Date.parse(last) - Date.parse(first)) / DAY_MILLISECONDS + 1;
}

export function middleDay([first, last]: Period): string {
  return new Date((Date.parse(first) + Date.parse(last)) / 2).toISOString().slice(0, 10);
}

export function yearOf([first]: Period): number {
  return Number(first.slice(0, 4));
}

export function oneYearEarlier([first, last]: Period): Period {
  const earlier = (day: string) => {
    const [year, month, date] = day.split('-').map(Number);
    const lastOfMonth = new Date(Date.UTC(year - 1, month, 0)).getUTCDate();
    return dayText(year - 1, month - 1, Math.min(date, lastOfMonth));
  };
  return [earlier(first), earlier(last)];
}
