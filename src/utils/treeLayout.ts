import { Person } from '../types/person';

export const NODE_WIDTH = 140;
export const NODE_HEIGHT = 64;
export const COLUMN_GAP = 24;
export const ROW_GAP = 90;
export const PADDING = 40;

export interface TreeLayoutOptions {
  nodeWidth?: number;
  nodeHeight?: number;
  columnGap?: number;
  rowGap?: number;
  padding?: number;
}

export interface TreeNode {
  person: Person;
  x: number;
  y: number;
}

export interface TreeEdge {
  id: string;
  kind: 'parent' | 'spouse';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** A horizontal marker spanning a contiguous run of related nodes within a
 *  generation row — siblings (share both parents on file) or first cousins
 *  (their parents are siblings of each other). Only contiguous runs are
 *  bracketed; if a spouse node splits a sibling group in the row ordering,
 *  that group just doesn't get a bracket rather than drawing a misleading
 *  line across unrelated nodes. */
export interface TreeBracket {
  id: string;
  kind: 'sibling' | 'cousin';
  y: number;
  x1: number;
  x2: number;
}

export interface TreeLayout {
  nodes: TreeNode[];
  edges: TreeEdge[];
  brackets: TreeBracket[];
  width: number;
  height: number;
  nodeWidth: number;
  nodeHeight: number;
}

export function computeGenerations(people: Person[]): Map<string, number> {
  const byId = new Map(people.map((p) => [p.id, p]));
  const generation = new Map<string, number>();

  people.forEach((p) => generation.set(p.id, 0));

  // Iteratively push people below their known parents until stable
  // (bounded by population size to tolerate any bad/cyclic data).
  for (let pass = 0; pass < people.length + 1; pass++) {
    let changed = false;
    for (const p of people) {
      const father = p.fatherId ? byId.get(p.fatherId) : undefined;
      const mother = p.motherId ? byId.get(p.motherId) : undefined;
      const parentGens = [father, mother]
        .filter((x): x is Person => !!x)
        .map((x) => generation.get(x.id) ?? 0);
      if (parentGens.length === 0) continue;
      const minRequired = Math.max(...parentGens) + 1;
      if ((generation.get(p.id) ?? 0) < minRequired) {
        generation.set(p.id, minRequired);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Keep spouses on the same generation as their partner when possible.
  for (const p of people) {
    if (!p.spouseId) continue;
    const spouseGen = generation.get(p.spouseId);
    const ownGen = generation.get(p.id) ?? 0;
    if (spouseGen !== undefined && spouseGen > ownGen) {
      generation.set(p.id, spouseGen);
    }
  }

  return generation;
}

function parentPairKey(p: Person): string | null {
  if (!p.fatherId && !p.motherId) return null;
  return `${p.fatherId ?? '_'}|${p.motherId ?? '_'}`;
}

/** The parent-pair key(s) of a person's own parents — i.e. which sibling
 *  group each of their parents belongs to. Two people are first cousins if
 *  either of these overlaps, regardless of whether the connecting parent is
 *  a father on one side and a mother (their sibling) on the other. */
function cousinKeys(p: Person, byId: Map<string, Person>): string[] {
  const keys: string[] = [];
  const father = p.fatherId ? byId.get(p.fatherId) : undefined;
  const mother = p.motherId ? byId.get(p.motherId) : undefined;
  const fatherKey = father ? parentPairKey(father) : null;
  const motherKey = mother ? parentPairKey(mother) : null;
  if (fatherKey) keys.push(fatherKey);
  if (motherKey) keys.push(motherKey);
  return keys;
}

function computeBrackets(
  orderedRows: Person[][],
  positions: Map<string, { x: number; y: number }>,
  byId: Map<string, Person>,
  nodeWidth: number
): TreeBracket[] {
  const brackets: TreeBracket[] = [];

  for (const ordered of orderedRows) {
    // Sibling runs: consecutive nodes sharing the exact same parent pair.
    let i = 0;
    while (i < ordered.length) {
      const key = parentPairKey(ordered[i]);
      if (!key) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < ordered.length && parentPairKey(ordered[j + 1]) === key) j++;
      if (j > i) {
        const p1 = positions.get(ordered[i].id)!;
        const p2 = positions.get(ordered[j].id)!;
        brackets.push({
          id: `sib-${ordered[i].id}`,
          kind: 'sibling',
          y: p1.y - 7,
          x1: p1.x + nodeWidth / 2,
          x2: p2.x + nodeWidth / 2,
        });
      }
      i = j + 1;
    }

    // First-cousin runs: chain of adjacent nodes whose parents are siblings
    // of each other (but who are not themselves full siblings).
    i = 0;
    while (i < ordered.length) {
      let j = i;
      while (j + 1 < ordered.length) {
        const curKeys = cousinKeys(ordered[j], byId);
        const nextKeys = cousinKeys(ordered[j + 1], byId);
        const shared = curKeys.some((k) => nextKeys.includes(k));
        const areSiblings =
          parentPairKey(ordered[j]) !== null && parentPairKey(ordered[j]) === parentPairKey(ordered[j + 1]);
        if (shared && !areSiblings) {
          j++;
        } else {
          break;
        }
      }
      if (j > i) {
        const p1 = positions.get(ordered[i].id)!;
        const p2 = positions.get(ordered[j].id)!;
        brackets.push({
          id: `cou-${ordered[i].id}`,
          kind: 'cousin',
          y: p1.y - 14,
          x1: p1.x + nodeWidth / 2,
          x2: p2.x + nodeWidth / 2,
        });
      }
      i = Math.max(j, i) + 1;
    }
  }

  return brackets;
}

export function buildTreeLayout(people: Person[], options: TreeLayoutOptions = {}): TreeLayout {
  const nodeWidth = options.nodeWidth ?? NODE_WIDTH;
  const nodeHeight = options.nodeHeight ?? NODE_HEIGHT;
  const columnGap = options.columnGap ?? COLUMN_GAP;
  const rowGap = options.rowGap ?? ROW_GAP;
  const padding = options.padding ?? PADDING;

  if (people.length === 0) {
    return { nodes: [], edges: [], brackets: [], width: 0, height: 0, nodeWidth, nodeHeight };
  }

  const generation = computeGenerations(people);
  const byId = new Map(people.map((p) => [p.id, p]));

  const rows = new Map<number, Person[]>();
  for (const p of people) {
    const gen = generation.get(p.id) ?? 0;
    if (!rows.has(gen)) rows.set(gen, []);
    rows.get(gen)!.push(p);
  }

  const positions = new Map<string, { x: number; y: number }>();
  const sortedGens = Array.from(rows.keys()).sort((a, b) => a - b);
  const orderedRows: Person[][] = [];
  let maxWidth = 0;

  for (const gen of sortedGens) {
    const rowPeople = rows.get(gen)!;
    rowPeople.sort((a, b) => `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`));

    // Keep spouse pairs adjacent within the row.
    const ordered: Person[] = [];
    const seen = new Set<string>();
    for (const p of rowPeople) {
      if (seen.has(p.id)) continue;
      ordered.push(p);
      seen.add(p.id);
      const spouse = p.spouseId ? byId.get(p.spouseId) : undefined;
      if (spouse && !seen.has(spouse.id) && (generation.get(spouse.id) ?? 0) === gen) {
        ordered.push(spouse);
        seen.add(spouse.id);
      }
    }
    orderedRows.push(ordered);

    ordered.forEach((p, index) => {
      const x = padding + index * (nodeWidth + columnGap);
      const y = padding + gen * (nodeHeight + rowGap);
      positions.set(p.id, { x, y });
    });

    const rowWidth = padding * 2 + ordered.length * nodeWidth + Math.max(0, ordered.length - 1) * columnGap;
    maxWidth = Math.max(maxWidth, rowWidth);
  }

  const nodes: TreeNode[] = people.map((p) => ({
    person: p,
    ...(positions.get(p.id) ?? { x: padding, y: padding }),
  }));

  const edges: TreeEdge[] = [];
  const addedSpouseEdges = new Set<string>();

  for (const p of people) {
    const pos = positions.get(p.id);
    if (!pos) continue;

    for (const parentId of [p.fatherId, p.motherId]) {
      if (!parentId) continue;
      const parentPos = positions.get(parentId);
      if (!parentPos) continue;
      edges.push({
        id: `parent-${parentId}-${p.id}`,
        kind: 'parent',
        x1: parentPos.x + nodeWidth / 2,
        y1: parentPos.y + nodeHeight,
        x2: pos.x + nodeWidth / 2,
        y2: pos.y,
      });
    }

    if (p.spouseId) {
      const key = [p.id, p.spouseId].sort().join('-');
      if (!addedSpouseEdges.has(key)) {
        const spousePos = positions.get(p.spouseId);
        if (spousePos) {
          const [leftPos, rightPos] = pos.x < spousePos.x ? [pos, spousePos] : [spousePos, pos];
          edges.push({
            id: `spouse-${key}`,
            kind: 'spouse',
            x1: leftPos.x + nodeWidth,
            y1: leftPos.y + nodeHeight / 2,
            x2: rightPos.x,
            y2: rightPos.y + nodeHeight / 2,
          });
        }
        addedSpouseEdges.add(key);
      }
    }
  }

  const brackets = computeBrackets(orderedRows, positions, byId, nodeWidth);

  const height = padding * 2 + sortedGens.length * nodeHeight + Math.max(0, sortedGens.length - 1) * rowGap;

  return { nodes, edges, brackets, width: maxWidth, height, nodeWidth, nodeHeight };
}
