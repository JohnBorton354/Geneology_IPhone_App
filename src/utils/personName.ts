import { Person } from '../types/person';

const ROMAN_NUMERALS: Record<number, string> = {
  3: 'III',
  4: 'IV',
  5: 'V',
  6: 'VI',
  7: 'VII',
  8: 'VIII',
  9: 'IX',
  10: 'X',
};

/** "Jr.", "III", "IV" etc. for a son who shares the exact same first and
 *  last name as his father, grandfather, and so on up the paternal line —
 *  computed from that chain rather than stored, since there's no dedicated
 *  suffix field on file. */
export function nameSuffixFor(person: Person, byId: Map<string, Person>): string | undefined {
  if (person.gender !== 'male' || !person.firstName || !person.lastName) return undefined;

  let matches = 0;
  let current = person.fatherId ? byId.get(person.fatherId) : undefined;
  const visited = new Set<string>([person.id]);
  while (current && !visited.has(current.id)) {
    if (current.firstName !== person.firstName || current.lastName !== person.lastName) break;
    matches++;
    visited.add(current.id);
    current = current.fatherId ? byId.get(current.fatherId) : undefined;
  }

  if (matches === 0) return undefined;
  if (matches === 1) return 'Jr.';
  return ROMAN_NUMERALS[matches + 1] ?? `${matches + 1}th`;
}

/** Full name (first, middle, last) plus an auto-detected Jr./III/etc. */
export function fullNameWithSuffix(person: Person, byId: Map<string, Person>): string {
  const base = [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ');
  const suffix = nameSuffixFor(person, byId);
  return suffix ? `${base} ${suffix}` : base;
}
