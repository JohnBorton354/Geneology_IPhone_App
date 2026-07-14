import { project, Rotation } from './orthographic';
import { GeoLabel } from '../data/oceanLabels';

export interface Region {
  name: string;
  /** Rings of [lat, lon] pairs. */
  rings: [number, number][][];
}

export interface ProjectedRegionRing {
  key: string;
  points: { x: number; y: number }[];
}

/**
 * Projects each ring of each region onto the globe and returns only the
 * rings that are fully on the visible hemisphere. A ring straddling the
 * horizon is dropped entirely rather than partially drawn — partial rings
 * would need proper spherical polygon clipping to fill correctly, which is
 * overkill for a small illustrative globe. In practice this means very
 * large countries (Russia, Canada, USA...) occasionally disappear for a
 * frame near the terminator; everything else renders normally.
 */
export function projectRegions(
  regions: Region[],
  rotation: Rotation,
  radius: number
): ProjectedRegionRing[] {
  const result: ProjectedRegionRing[] = [];
  for (const region of regions) {
    region.rings.forEach((ring, ringIndex) => {
      const projected = ring.map(([lat, lon]) => project(lat, lon, rotation, radius));
      if (projected.length < 3 || !projected.every((p) => p.visible)) return;
      result.push({
        key: `${region.name}-${ringIndex}`,
        points: projected.map((p) => ({ x: p.x, y: p.y })),
      });
    });
  }
  return result;
}

export interface ProjectedLabel {
  name: string;
  x: number;
  y: number;
}

/** Projects each label's lat/lon to screen x/y, dropping any not on the
 *  visible hemisphere — generic so callers like CityLabel (which tacks on
 *  `state`/`popTier` beyond the base name/lat/lon) get those extra fields
 *  carried through onto the projected result instead of losing them. */
export function projectLabels<T extends GeoLabel>(
  labels: T[],
  rotation: Rotation,
  radius: number
): (Omit<T, 'lat' | 'lon'> & { x: number; y: number })[] {
  const result: (Omit<T, 'lat' | 'lon'> & { x: number; y: number })[] = [];
  for (const label of labels) {
    const p = project(label.lat, label.lon, rotation, radius);
    if (!p.visible) continue;
    const { lat: _lat, lon: _lon, ...rest } = label;
    result.push({ ...rest, x: p.x, y: p.y } as Omit<T, 'lat' | 'lon'> & { x: number; y: number });
  }
  return result;
}

/** Drops labels that would land within `minDistance` px of an
 *  already-placed one. Orthographic projection compresses points together
 *  near the horizon (the "edge" of the visible globe), and small countries
 *  clustered close together (e.g. Central America) end up with their
 *  projected label points nearly on top of each other — this greedily keeps
 *  the label closest to the globe's center (least foreshortened, so most
 *  "in view") out of each cluster and drops the rest rather than rendering
 *  illegible overlapping text. Generic for the same reason as projectLabels
 *  above. `reserved` (already-placed points from a *different*, higher-
 *  priority label set — e.g. person pins) are treated as permanently
 *  "kept" obstacles: candidates too close to one are dropped too, but
 *  reserved points are never themselves returned. */
export function dropOverlappingLabels<T extends { x: number; y: number }>(
  labels: T[],
  minDistance: number,
  reserved: { x: number; y: number }[] = []
): T[] {
  const sorted = [...labels].sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  const kept: { x: number; y: number }[] = [...reserved];
  const result: T[] = [];
  for (const label of sorted) {
    const collides = kept.some((k) => Math.hypot(k.x - label.x, k.y - label.y) < minDistance);
    if (!collides) {
      kept.push(label);
      result.push(label);
    }
  }
  return result;
}

/** Keeps only the projected points that actually land within the on-screen
 *  viewport (plus a small margin) — orthographic projection's "visible"
 *  flag only means "on the front-facing hemisphere," which at a high zoom
 *  covers a screen-space area far bigger than the actual phone screen, so
 *  without this a deep zoom still walks every off-screen point in that
 *  hemisphere for nothing. */
export function filterOnScreen<T extends { x: number; y: number }>(
  points: T[],
  halfWidth: number,
  halfHeight: number,
  margin = 40
): T[] {
  return points.filter((p) => Math.abs(p.x) <= halfWidth + margin && Math.abs(p.y) <= halfHeight + margin);
}

function shoelaceArea(points: { x: number; y: number }[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    sum += p1.x * p2.y - p2.x * p1.y;
  }
  return Math.abs(sum) / 2;
}

/** Raw screen-space pixel area of each region (summed across its rings).
 *  Grows as the globe is zoomed in — unlike a fraction of the visible
 *  circle's area, which stays roughly constant with zoom since both the
 *  region and the circle scale together — so gating labels on this lets
 *  zooming in reveal progressively smaller regions. */
export function computeRegionAreas(rings: ProjectedRegionRing[]): Map<string, number> {
  const areaByName = new Map<string, number>();
  for (const ring of rings) {
    const name = ring.key.slice(0, ring.key.lastIndexOf('-'));
    areaByName.set(name, (areaByName.get(name) ?? 0) + shoelaceArea(ring.points));
  }
  return areaByName;
}

/** Screen-space area of each region (summed across its rings) as a fraction
 *  of `totalArea`. */
export function computeRegionAreaFractions(
  rings: ProjectedRegionRing[],
  totalArea: number
): Map<string, number> {
  const areaByName = computeRegionAreas(rings);
  if (totalArea <= 0) return areaByName;
  const fractions = new Map<string, number>();
  areaByName.forEach((area, name) => fractions.set(name, area / totalArea));
  return fractions;
}
