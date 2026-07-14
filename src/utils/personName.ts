import { Person } from '../types/person';
import { formatYear } from './date';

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

/** "1950–2020", "b. 1950", "d. 2020", or "Dates unknown". */
export function lifespanLabel(person: Person): string {
  const birth = formatYear(person.birthDate);
  const death = formatYear(person.deathDate);
  if (birth && death) return `${birth}–${death}`;
  if (birth) return `b. ${birth}`;
  if (death) return `d. ${death}`;
  return 'Dates unknown';
}

/** "City, State, Country" from whichever of the three are on file, or
 *  undefined if none are recorded at all. */
export function birthplaceLabel(person: Person): string | undefined {
  const parts = [person.birthCity, person.birthState, person.birthCountry].filter(Boolean);
  return parts.length ? parts.join(', ') : undefined;
}

/** "moved from Dublin, Ireland" (or "moved from A / B" if father and mother
 *  were themselves born in two different places) when this person's own
 *  birthplace differs from at least one parent's — undefined when neither
 *  parent has a recorded birthplace, this person doesn't, or it matches
 *  theirs (no move to note). A quick, coarse read on migration across a
 *  generation, from birthplace strings alone rather than a full residence
 *  history (which isn't tracked on file). */
export function migrationLabel(person: Person, byId: Map<string, Person>): string | undefined {
  const own = birthplaceLabel(person);
  if (!own) return undefined;
  const father = person.fatherId ? byId.get(person.fatherId) : undefined;
  const mother = person.motherId ? byId.get(person.motherId) : undefined;
  const parentPlaces = [father, mother]
    .filter((p): p is Person => !!p)
    .map((p) => birthplaceLabel(p))
    .filter((place): place is string => !!place && place !== own);
  if (parentPlaces.length === 0) return undefined;
  return `moved from ${Array.from(new Set(parentPlaces)).join(' / ')}`;
}

/** A plain-text report describing, for each of `subjects`, their own
 *  birthplace (plus a "moved from" note when it differs from a parent's)
 *  and where each of their children was born — a text complement to the
 *  visual globe/lineage-line view of the same migration patterns.
 *  `allPeople` is used to look up children and to resolve parent names
 *  even when `subjects` is a filtered subset (e.g. just one generation) so
 *  a child outside that filter still shows up correctly. */
export function buildMovementReport(subjects: Person[], allPeople: Person[]): string {
  const byId = new Map(allPeople.map((p) => [p.id, p]));
  const sorted = [...subjects].sort((a, b) =>
    fullNameWithSuffix(a, byId).localeCompare(fullNameWithSuffix(b, byId))
  );
  const lines: string[] = ['Family Movement Report', `Generated ${new Date().toLocaleDateString()}`, ''];
  for (const person of sorted) {
    const year = formatYear(person.birthDate);
    const bp = birthplaceLabel(person);
    const migration = migrationLabel(person, byId);
    lines.push(
      `${fullNameWithSuffix(person, byId)}${year ? ` (b. ${year})` : ''} — ${bp ?? 'birthplace unknown'}${
        migration ? ` (${migration})` : ''
      }`
    );
    const children = allPeople.filter((p) => p.fatherId === person.id || p.motherId === person.id);
    if (children.length > 0) {
      const parts = children.map((child) => {
        const childYear = formatYear(child.birthDate);
        const childBp = birthplaceLabel(child);
        const moved = bp && childBp ? (childBp === bp ? 'stayed' : 'moved') : undefined;
        return `${fullNameWithSuffix(child, byId)}${childYear ? ` (b. ${childYear})` : ''} — ${
          childBp ?? 'birthplace unknown'
        }${moved ? ` [${moved}]` : ''}`;
      });
      lines.push(`  Children: ${parts.join('; ')}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
