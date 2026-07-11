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

export function projectLabels(labels: GeoLabel[], rotation: Rotation, radius: number): ProjectedLabel[] {
  const result: ProjectedLabel[] = [];
  for (const label of labels) {
    const p = project(label.lat, label.lon, rotation, radius);
    if (p.visible) result.push({ name: label.name, x: p.x, y: p.y });
  }
  return result;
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

/** Screen-space area of each region (summed across its rings) as a fraction
 *  of `totalArea` — used to decide whether a region is visually big enough
 *  on screen right now to be worth labeling. */
export function computeRegionAreaFractions(
  rings: ProjectedRegionRing[],
  totalArea: number
): Map<string, number> {
  const areaByName = new Map<string, number>();
  for (const ring of rings) {
    const name = ring.key.slice(0, ring.key.lastIndexOf('-'));
    areaByName.set(name, (areaByName.get(name) ?? 0) + shoelaceArea(ring.points));
  }
  if (totalArea <= 0) return areaByName;
  const fractions = new Map<string, number>();
  areaByName.forEach((area, name) => fractions.set(name, area / totalArea));
  return fractions;
}
