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

/** Just the year, for space-constrained displays (tree nodes, map pins). */
export function formatYear(value?: string): string | undefined {
  const parts = parseIsoDate(value);
  if (parts) return String(parts.year);
  const match = value ? /^(\d{4})/.exec(value) : null;
  return match ? match[1] : value;
}

/** Selectable years for a year-only picker, most recent first — a year
 *  ahead of now (for expected births) down to 500 years back. */
export function yearOptions(): { label: string; value: string }[] {
  const current = new Date().getFullYear();
  const options: { label: string; value: string }[] = [];
  for (let y = current + 1; y >= current - 500; y--) {
    options.push({ label: String(y), value: String(y) });
  }
  return options;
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
