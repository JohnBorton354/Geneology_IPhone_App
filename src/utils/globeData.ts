import { Person } from '../types/person';
import { resolveBirthCoordinates } from '../data/geoCentroids';
import { haversineMiles } from './geo';

const DEG2RAD = Math.PI / 180;
// Small on purpose — this is a "don't perfectly overlap" nudge, not a real
// offset. At 1.5° (the old value), narrow coastal states/countries (e.g.
// New Jersey) could jitter a pin clean across their own coastline and out
// over open water, since 1.5° of longitude is wider than the state itself
// in places. 0.35° keeps the same visual decluttering without being able
// to cross a typical coastline.
const JITTER_DEGREES = 0.35;
export const LONG_DISTANCE_MILES = 250;

export interface ResolvedPerson {
  person: Person;
  lat: number;
  lon: number;
  /** Coordinate before decluttering jitter is applied — used for distance math. */
  originalLat: number;
  originalLon: number;
  generation: number;
}

export interface LineageLine {
  id: string;
  from: ResolvedPerson;
  to: ResolvedPerson;
  longDistance: boolean;
}

/** Resolves every person's birthplace to a coordinate (skipping those that
 *  don't resolve), jittering people who share the exact same centroid apart
 *  a little so their pins don't perfectly overlap. */
export function resolveGlobePeople(
  people: Person[],
  generations: Map<string, number>
): ResolvedPerson[] {
  const withCoords = people
    .map((person) => ({ person, coord: resolveBirthCoordinates(person) }))
    .filter((x): x is { person: Person; coord: { lat: number; lon: number } } => !!x.coord);

  const groups = new Map<string, { person: Person; coord: { lat: number; lon: number } }[]>();
  for (const item of withCoords) {
    const key = `${item.coord.lat.toFixed(3)},${item.coord.lon.toFixed(3)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  const result: ResolvedPerson[] = [];
  for (const group of groups.values()) {
    group.forEach((item, i) => {
      const generation = generations.get(item.person.id) ?? 0;
      if (group.length === 1) {
        result.push({
          person: item.person,
          lat: item.coord.lat,
          lon: item.coord.lon,
          originalLat: item.coord.lat,
          originalLon: item.coord.lon,
          generation,
        });
        return;
      }
      const angle = (2 * Math.PI * i) / group.length;
      const cosLat = Math.max(Math.cos(item.coord.lat * DEG2RAD), 0.15);
      result.push({
        person: item.person,
        lat: item.coord.lat + JITTER_DEGREES * Math.sin(angle),
        lon: item.coord.lon + (JITTER_DEGREES * Math.cos(angle)) / cosLat,
        originalLat: item.coord.lat,
        originalLon: item.coord.lon,
        generation,
      });
    });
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
      const miles = haversineMiles(parent.originalLat, parent.originalLon, r.originalLat, r.originalLon);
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
