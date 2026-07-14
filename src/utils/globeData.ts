import { Person } from '../types/person';
import { resolveBirthCoordinates } from '../data/geoCentroids';
import { haversineMiles } from './geo';

export const LONG_DISTANCE_MILES = 250;

export interface ResolvedPerson {
  person: Person;
  lat: number;
  lon: number;
  generation: number;
}

export interface LineageLine {
  id: string;
  from: ResolvedPerson;
  to: ResolvedPerson;
  longDistance: boolean;
}

/** Resolves every person's birthplace to a coordinate, skipping those that
 *  don't resolve. People who share the exact same birthplace are *not*
 *  spread apart — MapScreen groups them back together by coordinate and
 *  shows a single representative pin for the group instead. */
export function resolveGlobePeople(
  people: Person[],
  generations: Map<string, number>
): ResolvedPerson[] {
  const result: ResolvedPerson[] = [];
  for (const person of people) {
    const coord = resolveBirthCoordinates(person);
    if (!coord) continue;
    result.push({ person, lat: coord.lat, lon: coord.lon, generation: generations.get(person.id) ?? 0 });
  }
  return result;
}

/** Parent→child birthplace lines for the given visible people, flagged when
 *  the great-circle move was over LONG_DISTANCE_MILES. */
export function computeLineageLines(
  resolvedAll: ResolvedPerson[],
  visiblePeople: ResolvedPerson[]
): LineageLine[] {
  const byId = new Map(resolvedAll.map((r) => [r.person.id, r]));
  const lines: LineageLine[] = [];
  for (const r of visiblePeople) {
    const father = r.person.fatherId ? byId.get(r.person.fatherId) : undefined;
    const mother = r.person.motherId ? byId.get(r.person.motherId) : undefined;
    for (const parent of [father, mother]) {
      if (!parent) continue;
      const miles = haversineMiles(parent.lat, parent.lon, r.lat, r.lon);
      lines.push({
        id: `${parent.person.id}-${r.person.id}`,
        from: parent,
        to: r,
        longDistance: miles > LONG_DISTANCE_MILES,
      });
    }
  }
  return lines;
}
