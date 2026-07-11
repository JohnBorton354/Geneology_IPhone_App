export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export interface DateParts {
  year: number;
  /** 1-indexed (1 = January). */
  month: number;
  day: number;
}

export function parseIsoDate(value?: string): DateParts | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Number of days in the given 1-indexed month. */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** 0 (Sunday) – 6 (Saturday) for the given 1-indexed month/day. */
export function dayOfWeek(year: number, month: number, day: number): number {
  return new Date(year, month - 1, day).getDay();
}

/** "April 12, 1950" — falls back to the raw string for unparseable legacy data. */
export function formatDisplayDate(value?: string): string | undefined {
  const parts = parseIsoDate(value);
  if (!parts) return value;
  return `${MONTH_NAMES[parts.month - 1]} ${parts.day}, ${parts.year}`;
}

/** Just the year, for space-constrained displays (tree nodes, map pins). */
export function formatYear(value?: string): string | undefined {
  const parts = parseIsoDate(value);
  if (parts) return String(parts.year);
  const match = value ? /^(\d{4})/.exec(value) : null;
  return match ? match[1] : value;
}

/** Approximate birth-year span ("1920–1948", or "1920" if there's only one
 *  data point) for whoever is in the given generation — undefined if none of
 *  them have a birth date on file. */
export function generationYearRange(
  people: { id: string; birthDate?: string }[],
  generations: Map<string, number>,
  generation: number
): string | undefined {
  const years = people
    .filter((p) => (generations.get(p.id) ?? 0) === generation)
    .map((p) => parseIsoDate(p.birthDate)?.year)
    .filter((y): y is number => y !== undefined);
  if (years.length === 0) return undefined;
  const min = Math.min(...years);
  const max = Math.max(...years);
  return min === max ? String(min) : `${min}–${max}`;
}
