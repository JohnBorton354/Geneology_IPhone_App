const DEG2RAD = Math.PI / 180;

export interface Rotation {
  /** Longitude rotation (radians) — which meridian faces the viewer. */
  lambda: number;
  /** Latitude tilt (radians) — which parallel faces the viewer. */
  phi: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  /** False when the point is on the far side of the globe. */
  visible: boolean;
}

/** Orthographic projection of a geographic point onto a globe of the given
 *  pixel radius, viewed from the given rotation. Screen-space x/y are offsets
 *  from the globe's center (positive x = right, positive y = down). */
export function project(latDeg: number, lonDeg: number, rotation: Rotation, radius: number): ProjectedPoint {
  const phi = latDeg * DEG2RAD;
  const lambda = lonDeg * DEG2RAD;
  const dLambda = lambda - rotation.lambda;
  const phi0 = rotation.phi;

  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const cosPhi0 = Math.cos(phi0);
  const sinPhi0 = Math.sin(phi0);
  const cosDLambda = Math.cos(dLambda);
  const sinDLambda = Math.sin(dLambda);

  const x = cosPhi * sinDLambda;
  const y = cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosDLambda;
  const z = sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosDLambda;

  return { x: x * radius, y: -y * radius, visible: z > 0 };
}

/** Latitude/longitude grid lines, pre-clipped to the visible hemisphere and
 *  split into separate segments wherever the line dips out of view. */
export function graticuleSegments(rotation: Rotation, radius: number): { x: number; y: number }[][] {
  const segments: { x: number; y: number }[][] = [];

  function trace(points: [number, number][]) {
    let current: { x: number; y: number }[] = [];
    for (const [lat, lon] of points) {
      const p = project(lat, lon, rotation, radius);
      if (p.visible) {
        current.push({ x: p.x, y: p.y });
      } else if (current.length > 1) {
        segments.push(current);
        current = [];
      } else {
        current = [];
      }
    }
    if (current.length > 1) segments.push(current);
  }

  for (let lon = -180; lon < 180; lon += 30) {
    const points: [number, number][] = [];
    for (let lat = -80; lat <= 80; lat += 5) points.push([lat, lon]);
    trace(points);
  }

  for (let lat = -60; lat <= 60; lat += 30) {
    const points: [number, number][] = [];
    for (let lon = -180; lon <= 180; lon += 5) points.push([lat, lon]);
    trace(points);
  }

  return segments;
}
