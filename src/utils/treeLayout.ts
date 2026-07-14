import { Person } from '../types/person';
import { parseIsoDate } from './date';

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
  /** 'coParent' is two people who share a child on file but aren't (or are
   *  no longer) each other's spouse — e.g. divorced, or never married. */
  kind: 'spouse' | 'coParent';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** A flow-chart-style parent→children connector: one trunk line down from
 *  the parent(s), a horizontal bus, and one drop line per child — instead of
 *  drawing a separate diagonal line from each parent to each child, which
 *  turns into an illegible tangle once a couple has more than two or three
 *  kids. */
export interface FamilyConnector {
  id: string;
  trunkX: number;
  trunkTopY: number;
  busY: number;
  children: { x: number; y: number }[];
  /** Each recorded parent's own actual node-center position — 1 entry if
   *  only one parent is on file, 2 if both are. Kept separate from
   *  `trunkX` (their midpoint) so a branch can be drawn from *each*
   *  parent's real position to the trunk, rather than just one trunk line
   *  sprouting from wherever the midpoint happens to land — the two can be
   *  far apart in the row (e.g. a divorced couple who each remarried and
   *  now sit next to their new spouse instead of each other), and without
   *  a branch reaching all the way to each one individually, the trunk
   *  reads as connected to whichever node it happens to land near instead
   *  of to both actual parents. */
  parentPoints: { x: number; y: number }[];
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

/** Summary of one generation row — its vertical center and, from whoever in
 *  it has a recorded birth date, the span of birth years and how many
 *  people are on the row. Drives the age-range/count label shown alongside
 *  the tree. */
export interface GenerationLabel {
  gen: number;
  y: number;
  count: number;
  minYear?: number;
  maxYear?: number;
}

/** The actual horizontal extent (not the full canvas width) that one
 *  generation row's nodes occupy — used to trace a contour around the
 *  tree's real silhouette instead of a generic rectangle. */
export interface RowSpan {
  y: number;
  minX: number;
  maxX: number;
}

export interface TreeLayout {
  nodes: TreeNode[];
  edges: TreeEdge[];
  connectors: FamilyConnector[];
  brackets: TreeBracket[];
  generationLabels: GenerationLabel[];
  rowSpans: RowSpan[];
  width: number;
  height: number;
  nodeWidth: number;
  nodeHeight: number;
}

/** IDs of everyone relevant to a "focus on this person" view: the person
 *  themselves, their full ancestor and descendant lines, their siblings,
 *  and spouses (the focused person's own, plus whichever spouse completes
 *  each ancestor/descendant pair so those still render as a full couple
 *  rather than a lone, disconnected parent). */
export function computeFocusedPeopleIds(focusedId: string, people: Person[]): Set<string> {
  const byId = new Map(people.map((p) => [p.id, p]));
  const visible = new Set<string>();

  function addWithSpouse(id: string) {
    if (visible.has(id)) return;
    visible.add(id);
    const spouseId = byId.get(id)?.spouseId;
    if (spouseId) visible.add(spouseId);
  }

  const focused = byId.get(focusedId);
  if (!focused) return visible;
  addWithSpouse(focusedId);

  const ancestorVisited = new Set<string>();
  function addAncestors(id: string) {
    if (ancestorVisited.has(id)) return;
    ancestorVisited.add(id);
    const p = byId.get(id);
    if (!p) return;
    if (p.fatherId) {
      addWithSpouse(p.fatherId);
      addAncestors(p.fatherId);
    }
    if (p.motherId) {
      addWithSpouse(p.motherId);
      addAncestors(p.motherId);
    }
  }
  addAncestors(focusedId);

  const descendantVisited = new Set<string>();
  function addDescendants(id: string) {
    if (descendantVisited.has(id)) return;
    descendantVisited.add(id);
    for (const p of people) {
      if (p.fatherId === id || p.motherId === id) {
        addWithSpouse(p.id);
        addDescendants(p.id);
      }
    }
  }
  addDescendants(focusedId);

  for (const p of people) {
    if (p.id === focusedId) continue;
    const sharesParent =
      (!!focused.fatherId && p.fatherId === focused.fatherId) ||
      (!!focused.motherId && p.motherId === focused.motherId);
    if (sharesParent) addWithSpouse(p.id);
  }

  return visible;
}

/** Minimal union-find (disjoint-set) over person IDs, used to group everyone
 *  who is hard-required to land on the same generation row. */
class GenerationUnionFind {
  private parent = new Map<string, string>();

  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    let cur = x;
    while (this.parent.get(cur) !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

const DEFAULT_YEARS_PER_GENERATION = 28;

/** Estimates a generation number from a birth year by fitting a line
 *  (birth year vs. generation) through whatever already-anchored
 *  generation/year pairs exist in the tree, then reading off where this
 *  year falls on it. Falls back to a fixed 28-years-per-generation rule of
 *  thumb when there isn't enough anchored data to fit a real line. */
function estimateGenerationFromYear(targetYear: number, referencePoints: { gen: number; year: number }[]): number {
  if (referencePoints.length === 0) return 0;
  const n = referencePoints.length;
  const meanG = referencePoints.reduce((s, r) => s + r.gen, 0) / n;
  const meanY = referencePoints.reduce((s, r) => s + r.year, 0) / n;
  let covariance = 0;
  let varianceG = 0;
  for (const r of referencePoints) {
    covariance += (r.gen - meanG) * (r.year - meanY);
    varianceG += (r.gen - meanG) * (r.gen - meanG);
  }
  const fittedYearsPerGen = varianceG > 0 ? covariance / varianceG : 0;
  // Guard against a degenerate (flat, negative, or noise-dominated) fit —
  // birth years should increase with generation, so anything at or below
  // zero isn't a usable slope.
  const yearsPerGen = fittedYearsPerGen > 1 ? fittedYearsPerGen : DEFAULT_YEARS_PER_GENERATION;
  return Math.max(0, Math.round(meanG + (targetYear - meanY) / yearsPerGen));
}

/** Assigns every person a generation (row) number under a strict
 *  genealogical model: spouses, co-parents, and siblings (full or half —
 *  sharing at least one recorded parent) are always on the same
 *  generation; a child is always exactly one generation below their
 *  parents; cousins fall out of those two rules automatically once their
 *  parents (who are themselves siblings) are unified. Anyone with no
 *  relational path to the rest of the tree at all — no recorded parent,
 *  child, spouse, or co-parent — is placed by interpolating their birth
 *  year against everyone else's known generation/birth-year pairs, rather
 *  than defaulting them to some arbitrary row. */
export function computeGenerations(people: Person[]): Map<string, number> {
  const byId = new Map(people.map((p) => [p.id, p]));
  const uf = new GenerationUnionFind();
  for (const p of people) uf.find(p.id);

  for (const p of people) {
    if (p.spouseId && byId.has(p.spouseId)) uf.union(p.id, p.spouseId);
  }
  // Full/half-siblings: anyone sharing a recorded father, or a recorded
  // mother, are unioned together regardless of what's on the other side.
  const byFather = new Map<string, Person[]>();
  const byMother = new Map<string, Person[]>();
  for (const p of people) {
    if (p.fatherId) {
      if (!byFather.has(p.fatherId)) byFather.set(p.fatherId, []);
      byFather.get(p.fatherId)!.push(p);
    }
    if (p.motherId) {
      if (!byMother.has(p.motherId)) byMother.set(p.motherId, []);
      byMother.get(p.motherId)!.push(p);
    }
  }
  for (const siblings of byFather.values()) {
    for (let i = 1; i < siblings.length; i++) uf.union(siblings[0].id, siblings[i].id);
  }
  for (const siblings of byMother.values()) {
    for (let i = 1; i < siblings.length; i++) uf.union(siblings[0].id, siblings[i].id);
  }
  // Both parents of any child are peers on the same row whether or not
  // they're each other's recorded spouse (covers co-parents too).
  for (const p of people) {
    if (p.fatherId && p.motherId && byId.has(p.fatherId) && byId.has(p.motherId)) {
      uf.union(p.fatherId, p.motherId);
    }
  }

  const classOf = new Map<string, string>();
  for (const p of people) classOf.set(p.id, uf.find(p.id));

  // Class-level parent -> child edges (deduped — a class can have many
  // members but only needs one edge to another class it's linked to).
  const childClassesOf = new Map<string, Set<string>>();
  const parentClassesOf = new Map<string, Set<string>>();
  for (const p of people) {
    const childClass = classOf.get(p.id)!;
    const parentIds = [p.fatherId, p.motherId].filter((id): id is string => !!id && byId.has(id));
    for (const parentId of parentIds) {
      const parentClass = classOf.get(parentId)!;
      if (parentClass === childClass) continue;
      if (!childClassesOf.has(parentClass)) childClassesOf.set(parentClass, new Set());
      childClassesOf.get(parentClass)!.add(childClass);
      if (!parentClassesOf.has(childClass)) parentClassesOf.set(childClass, new Set());
      parentClassesOf.get(childClass)!.add(parentClass);
    }
  }

  const classIds = Array.from(new Set(classOf.values()));

  // How many generations exist below each class (0 for one with no
  // recorded children anywhere in it), computed bottom-up — used to seed
  // "root" classes (no parent class) by how deep their own descendants go
  // rather than uniformly at generation 0. Different lineages in the same
  // tree are rarely researched back the same number of generations, so
  // anchoring every root at the top would pair together ancestors from
  // wildly different real-world eras just because each is the earliest
  // person their branch happened to have on file.
  const depthBelow = new Map<string, number>();
  classIds.forEach((c) => depthBelow.set(c, 0));
  for (let pass = 0; pass < classIds.length + 1; pass++) {
    let changed = false;
    for (const c of classIds) {
      const childClasses = childClassesOf.get(c);
      if (!childClasses || childClasses.size === 0) continue;
      const required = Math.max(...Array.from(childClasses).map((cc) => depthBelow.get(cc) ?? 0)) + 1;
      if ((depthBelow.get(c) ?? 0) < required) {
        depthBelow.set(c, required);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const maxDepth = classIds.reduce((m, c) => Math.max(m, depthBelow.get(c) ?? 0), 0);

  // A class is only truly "unknown" — unanchored by any relationship at
  // all — when it has neither a parent class nor a child class. Everyone
  // else gets a real seed: children start at 0 and get pushed down below
  // their parent class below; roots-with-descendants seed from their own
  // depth, same as before.
  const isolatedClasses = new Set<string>();
  const classGen = new Map<string, number>();
  for (const c of classIds) {
    const hasParentClass = (parentClassesOf.get(c)?.size ?? 0) > 0;
    const hasChildClass = (childClassesOf.get(c)?.size ?? 0) > 0;
    if (!hasParentClass && !hasChildClass) {
      isolatedClasses.add(c);
      continue;
    }
    classGen.set(c, hasParentClass ? 0 : maxDepth - (depthBelow.get(c) ?? 0));
  }

  // Push every class below its parent class(es) until stable (bounded by
  // class count to tolerate any bad/cyclic data). Since both parents of any
  // child are already unified into one class, this is a single clean
  // "child = parent + 1" constraint per edge, not a max-of-two guess.
  for (let pass = 0; pass < classIds.length + 1; pass++) {
    let changed = false;
    for (const c of classIds) {
      if (isolatedClasses.has(c)) continue;
      const parentClasses = parentClassesOf.get(c);
      if (!parentClasses || parentClasses.size === 0) continue;
      const required = Math.max(...Array.from(parentClasses).map((pc) => classGen.get(pc) ?? 0)) + 1;
      if ((classGen.get(c) ?? 0) < required) {
        classGen.set(c, required);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Isolated classes (no relational anchor at all): interpolate from
  // everyone else's known generation vs. birth year, rather than an
  // arbitrary default row.
  if (isolatedClasses.size > 0) {
    const classMembersOf = new Map<string, Person[]>();
    for (const p of people) {
      const c = classOf.get(p.id)!;
      if (!classMembersOf.has(c)) classMembersOf.set(c, []);
      classMembersOf.get(c)!.push(p);
    }
    const referencePoints: { gen: number; year: number }[] = [];
    for (const [c, gen] of classGen) {
      for (const p of classMembersOf.get(c) ?? []) {
        const year = parseIsoDate(p.birthDate)?.year;
        if (year !== undefined) referencePoints.push({ gen, year });
      }
    }
    for (const c of isolatedClasses) {
      const years = (classMembersOf.get(c) ?? [])
        .map((p) => parseIsoDate(p.birthDate)?.year)
        .filter((y): y is number => y !== undefined);
      if (years.length === 0) {
        classGen.set(c, 0);
        continue;
      }
      const avgYear = years.reduce((s, y) => s + y, 0) / years.length;
      classGen.set(c, estimateGenerationFromYear(avgYear, referencePoints));
    }
  }

  const generation = new Map<string, number>();
  for (const p of people) generation.set(p.id, classGen.get(classOf.get(p.id)!) ?? 0);
  return generation;
}

function parentPairKey(p: Person): string | null {
  if (!p.fatherId && !p.motherId) return null;
  return `${p.fatherId ?? '_'}|${p.motherId ?? '_'}`;
}

/** Maps a person to their child's other parent, when that other parent is
 *  NOT their spouse (divorced, or never married) — used to keep unmarried
 *  co-parents positioned next to each other and to mark the relationship
 *  with its own symbol rather than the spouse one. */
function computeCoParentMap(people: Person[], byId: Map<string, Person>): Map<string, string> {
  const map = new Map<string, string>();
  for (const child of people) {
    if (!child.fatherId || !child.motherId) continue;
    const father = byId.get(child.fatherId);
    const mother = byId.get(child.motherId);
    if (!father || !mother) continue;
    const areSpouses = father.spouseId === mother.id || mother.spouseId === father.id;
    if (areSpouses) continue;
    if (!map.has(father.id)) map.set(father.id, mother.id);
    if (!map.has(mother.id)) map.set(mother.id, father.id);
  }
  return map;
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

interface RawConnector {
  id: string;
  trunkX: number;
  trunkTopY: number;
  parentPoints: { x: number; y: number }[];
  childTopY: number;
  children: { x: number; y: number }[];
  spanMinX: number;
  spanMaxX: number;
}

function clampFraction(f: number): number {
  return Math.min(0.85, Math.max(0.2, f));
}

// How far below the parents' own row the trunk actually starts — leaves
// room for a short branch from each parent's *own* position (not just the
// midpoint between them) to merge into the trunk, so the connector still
// visibly reaches both of them even when they're sitting far apart.
const PARENT_BUS_DROP = 12;

function computeFamilyConnectors(
  people: Person[],
  positions: Map<string, { x: number; y: number }>,
  nodeWidth: number,
  nodeHeight: number
): FamilyConnector[] {
  const groups = new Map<string, Person[]>();
  for (const p of people) {
    const key = parentPairKey(p);
    if (!key || !positions.has(p.id)) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }

  const raw: RawConnector[] = [];
  for (const [key, kids] of groups) {
    const [fatherId, motherId] = key.split('|').map((id) => (id === '_' ? undefined : id));
    const fatherPos = fatherId ? positions.get(fatherId) : undefined;
    const motherPos = motherId ? positions.get(motherId) : undefined;
    if (!fatherPos && !motherPos) continue;

    const parentPoints = [fatherPos, motherPos]
      .filter((p): p is { x: number; y: number } => !!p)
      .map((p) => ({ x: p.x + nodeWidth / 2, y: p.y + nodeHeight }));
    const trunkX = parentPoints.reduce((sum, c) => sum + c.x, 0) / parentPoints.length;
    const trunkTopY = Math.max(...parentPoints.map((c) => c.y)) + PARENT_BUS_DROP;

    const children = kids
      .map((k) => positions.get(k.id))
      .filter((p): p is { x: number; y: number } => !!p)
      .map((p) => ({ x: p.x + nodeWidth / 2, y: p.y }));
    if (children.length === 0) continue;

    const childTopY = Math.min(...children.map((c) => c.y));
    const xs = [trunkX, ...parentPoints.map((p) => p.x), ...children.map((c) => c.x)];
    raw.push({
      id: `fam-${key}`,
      trunkX,
      trunkTopY,
      parentPoints,
      childTopY,
      children,
      spanMinX: Math.min(...xs),
      spanMaxX: Math.max(...xs),
    });
  }

  // Two families' parent→children spans can overlap horizontally — most
  // commonly when a child from one family marries a child from another,
  // pulling their nodes next to each other so both families' trunks/buses
  // land close together. Rather than let both bus lines sit at the same
  // height and cross through each other, connectors that share a parent
  // generation (so they're eligible to collide at all) and whose spans
  // overlap get staggered onto different "lanes", each bus drawn at a
  // different fraction of the gap to the next row.
  const byRow = new Map<number, RawConnector[]>();
  for (const c of raw) {
    if (!byRow.has(c.trunkTopY)) byRow.set(c.trunkTopY, []);
    byRow.get(c.trunkTopY)!.push(c);
  }

  const laneById = new Map<string, number>();
  for (const rowConnectors of byRow.values()) {
    rowConnectors.sort((a, b) => a.spanMinX - b.spanMinX);
    const laneEnds: number[] = [];
    for (const c of rowConnectors) {
      let lane = laneEnds.findIndex((end) => end < c.spanMinX);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(c.spanMaxX);
      } else {
        laneEnds[lane] = c.spanMaxX;
      }
      laneById.set(c.id, lane);
    }
  }

  return raw.map((c) => {
    const lane = laneById.get(c.id) ?? 0;
    const gap = c.childTopY - c.trunkTopY;
    const fraction = clampFraction(0.35 + lane * 0.18);
    const busY = c.trunkTopY + Math.max(8, gap * fraction);
    return {
      id: c.id,
      trunkX: c.trunkX,
      trunkTopY: c.trunkTopY,
      parentPoints: c.parentPoints,
      busY,
      children: c.children,
    };
  });
}

function computeBrackets(
  orderedRows: Person[][],
  positions: Map<string, { x: number; y: number }>,
  byId: Map<string, Person>,
  nodeWidth: number,
  nodeHeight: number
): TreeBracket[] {
  const brackets: TreeBracket[] = [];
  const midY = nodeHeight / 2;

  for (const ordered of orderedRows) {
    // One short segment per adjacent pair, sitting directly between the two
    // node boxes at mid-height (side-to-side, like the spouse line) rather
    // than spanning the whole run above the row — that space now belongs to
    // the parent→children trunk/bus connector.
    for (let i = 0; i + 1 < ordered.length; i++) {
      const a = ordered[i];
      const b = ordered[i + 1];
      const posA = positions.get(a.id)!;
      const posB = positions.get(b.id)!;

      const siblingKeyA = parentPairKey(a);
      const isSiblingPair = siblingKeyA !== null && siblingKeyA === parentPairKey(b);

      const isCousinPair =
        !isSiblingPair && cousinKeys(a, byId).some((k) => cousinKeys(b, byId).includes(k));

      if (!isSiblingPair && !isCousinPair) continue;

      const [leftPos, rightPos] = posA.x < posB.x ? [posA, posB] : [posB, posA];
      brackets.push({
        id: `${isSiblingPair ? 'sib' : 'cou'}-${a.id}-${b.id}`,
        kind: isSiblingPair ? 'sibling' : 'cousin',
        y: leftPos.y + midY,
        x1: leftPos.x + nodeWidth,
        x2: rightPos.x,
      });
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
    return {
      nodes: [],
      edges: [],
      connectors: [],
      brackets: [],
      generationLabels: [],
      rowSpans: [],
      width: 0,
      height: 0,
      nodeWidth,
      nodeHeight,
    };
  }

  const generation = computeGenerations(people);
  const byId = new Map(people.map((p) => [p.id, p]));
  const coParentMap = computeCoParentMap(people, byId);
  // Everyone who is someone else's recorded parent — used below to find
  // people who are both childless *and* parentless, who get pushed out to
  // the edges of their row instead of interspersed with real families.
  const parentIds = new Set<string>();
  for (const p of people) {
    if (p.fatherId) parentIds.add(p.fatherId);
    if (p.motherId) parentIds.add(p.motherId);
  }

  const rows = new Map<number, Person[]>();
  for (const p of people) {
    const gen = generation.get(p.id) ?? 0;
    if (!rows.has(gen)) rows.set(gen, []);
    rows.get(gen)!.push(p);
  }

  const positions = new Map<string, { x: number; y: number }>();
  const gensAscending = Array.from(rows.keys()).sort((a, b) => a - b);
  // Rows are laid out from the deepest (most recent) generation UP to the
  // oldest, not the other way around. A person's known ancestors rarely go
  // back the same number of generations as their known descendants go
  // forward, so anchoring each generation to where its own parents already
  // landed (top-down) forces whichever lineage happens to be researched
  // less deeply to sit centered under whatever the deeper lineage left
  // behind — usually nowhere near the truth. Anchoring bottom-up instead —
  // each generation centered under the actual span of its own children,
  // who were already placed the pass before — keeps parents pulled toward
  // their real children and lets older generations spread out to make room
  // for them, rather than the reverse.
  const rowOrderedByGen = new Map<number, Person[]>();
  const rowY = new Map<number, number>();
  let maxWidth = 0;

  for (const gen of [...gensAscending].reverse()) {
    const rowPeople = rows.get(gen)!;

    // Group full siblings (same parentPairKey) together first — without
    // this, a plain alphabetical sort scatters a family's children across
    // the row whenever another family with a different last name is also
    // on this generation, forcing that family's trunk/bus connector to
    // stretch across unrelated nodes instead of sitting under its own
    // parents.
    const groups: { fatherId?: string; motherId?: string; members: Person[] }[] = [];
    const groupByKey = new Map<string, { fatherId?: string; motherId?: string; members: Person[] }>();
    for (const p of rowPeople) {
      const key = parentPairKey(p);
      if (!key) {
        groups.push({ members: [p] });
        continue;
      }
      let group = groupByKey.get(key);
      if (!group) {
        group = { fatherId: p.fatherId, motherId: p.motherId, members: [] };
        groupByKey.set(key, group);
        groups.push(group);
      }
      group.members.push(p);
    }

    // Center x of a group's own children — generations are processed
    // bottom-up, so a group's children (if any were recorded) already have
    // positions by the time the group's own row is laid out. Uses the
    // midpoint of the children's full span (leftmost to rightmost), not the
    // population-weighted average of every individual child's x — a mean
    // would pull a couple's position toward whichever of their kids happens
    // to have more children of their own recorded (dragging the whole
    // ancestor line toward whichever branch is better-documented instead of
    // sitting centered over the full width their descendants actually
    // occupy), which is exactly the "leans left/right instead of centered"
    // drift this is meant to avoid.
    function childrenCenterX(g: { members: Person[] }): number | null {
      const memberIds = new Set(g.members.map((m) => m.id));
      const xs: number[] = [];
      for (const child of people) {
        const hit =
          (child.fatherId && memberIds.has(child.fatherId)) || (child.motherId && memberIds.has(child.motherId));
        if (!hit) continue;
        const pos = positions.get(child.id);
        if (pos) xs.push(pos.x + nodeWidth / 2);
      }
      return xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : null;
    }

    // Order each sibling group by where each sibling's *own* children (if
    // any) already landed below, not alphabetically — a sibling whose kids
    // ended up on the left sits on the left, one whose kids ended up on the
    // right sits on the right, so that sibling's personal trunk down to
    // their own family doesn't have to reach across a brother or sister's
    // branch to get there. Childless siblings (no position to anchor on)
    // fall back to alphabetical order, and sort after any siblings that do
    // have an anchor so they don't land between two anchored siblings and
    // force a detour around them. A sibling's spouse/co-parent (pulled in
    // right beside them below) rides along with this same order for free.
    for (const g of groups) {
      g.members.sort((a, b) => {
        const ax = childrenCenterX({ members: [a] });
        const bx = childrenCenterX({ members: [b] });
        if (ax !== null && bx !== null) return ax - bx;
        if (ax !== null) return -1;
        if (bx !== null) return 1;
        return `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`);
      });
    }

    groups.sort((a, b) => {
      const ax = childrenCenterX(a);
      const bx = childrenCenterX(b);
      if (ax !== null && bx !== null) return ax - bx;
      if (ax !== null) return -1;
      if (bx !== null) return 1;
      return `${a.members[0].lastName}${a.members[0].firstName}`.localeCompare(
        `${b.members[0].lastName}${b.members[0].firstName}`
      );
    });

    // A person with no recorded father, mother, *or* children has nothing
    // to anchor their position to — they'd otherwise land wherever they
    // happen to fall alphabetically, breaking up the visual flow of the
    // real families around them. Pulled out and pushed to this row's own
    // left/right edges instead (alternating sides), so the connected family
    // structure stays contiguous through the middle of the row.
    const mainGroups: typeof groups = [];
    const strandedGroups: typeof groups = [];
    for (const g of groups) {
      const solo = g.members.length === 1 ? g.members[0] : undefined;
      const isStranded = !!solo && !solo.fatherId && !solo.motherId && !parentIds.has(solo.id);
      (isStranded ? strandedGroups : mainGroups).push(g);
    }
    const leftExtras: typeof groups = [];
    const rightExtras: typeof groups = [];
    strandedGroups.forEach((g, i) => (i % 2 === 0 ? leftExtras : rightExtras).push(g));
    groups.length = 0;
    groups.push(...leftExtras, ...mainGroups, ...rightExtras);

    // Group members (plus any spouse/co-parent pulled in adjacent to them)
    // into contiguous blocks, one per sibling group, in the
    // children-x-sorted order above.
    const blocks: { members: Person[]; anchorX: number | null }[] = [];
    const seen = new Set<string>();
    for (const group of groups) {
      const blockMembers: Person[] = [];
      for (const p of group.members) {
        if (seen.has(p.id)) continue;
        blockMembers.push(p);
        seen.add(p.id);
        const spouse = p.spouseId ? byId.get(p.spouseId) : undefined;
        if (spouse && !seen.has(spouse.id) && (generation.get(spouse.id) ?? 0) === gen) {
          blockMembers.push(spouse);
          seen.add(spouse.id);
        }
        const coParentId = coParentMap.get(p.id);
        const coParent = coParentId ? byId.get(coParentId) : undefined;
        if (coParent && !seen.has(coParent.id) && (generation.get(coParent.id) ?? 0) === gen) {
          blockMembers.push(coParent);
          seen.add(coParent.id);
        }
      }
      // A group can end up empty if all its members were already pulled in
      // as someone else's spouse/co-parent by an earlier block.
      if (blockMembers.length > 0) {
        blocks.push({ members: blockMembers, anchorX: childrenCenterX(group) });
      }
    }
    rowOrderedByGen.set(gen, blocks.flatMap((b) => b.members));

    // Place each block centered under its own children's span — not at a
    // bare sequential index — so a family's parents sit close over their
    // own kids instead of drifting away whenever other families share the
    // row. A first left-to-right sweep only pushes a block right of where
    // the previous (already-placed) block ends, which is the minimum shove
    // needed to avoid overlap; blocks with no known children (the deepest
    // generation, or a childless record) fall back to sitting right after
    // whatever came before.
    let cursorEndX = padding - columnGap;
    const y = padding + gen * (nodeHeight + rowGap);
    rowY.set(gen, y);
    const idealStarts: number[] = [];
    const forwardStarts: number[] = [];
    const blockWidths: number[] = [];
    for (const block of blocks) {
      const n = block.members.length;
      const blockWidth = n * nodeWidth + Math.max(0, n - 1) * columnGap;
      const naturalStart = block.anchorX !== null ? block.anchorX - blockWidth / 2 : cursorEndX + columnGap;
      const start = Math.max(naturalStart, cursorEndX + columnGap, padding);
      idealStarts.push(naturalStart);
      forwardStarts.push(start);
      blockWidths.push(blockWidth);
      cursorEndX = start + blockWidth;
    }

    const rowWidth = cursorEndX + padding;
    maxWidth = Math.max(maxWidth, rowWidth);

    // The forward sweep above only ever shoves a block rightward to dodge a
    // wide neighbor, which can leave it sitting well right of its own
    // children's center once that neighbor's overlap is behind it. A
    // reverse sweep pulls each block back toward that ideal center as far
    // as its neighbor to the right allows — but a single such pass only
    // uses the *left* neighbor's original, still-inflated forward position
    // as the floor, so a chain of three or more blocks that all got shoved
    // right by one wide block early in the row only lets the last (rightmost)
    // one snap back; the ones in the middle stay stuck against their
    // not-yet-corrected neighbor even though there's clearly room once that
    // neighbor also pulls back. Repeating the sweep, each time reading the
    // *previous* sweep's positions instead of the original forward ones,
    // lets that freed-up room propagate down the whole chain — it converges
    // in at most one pass per block, and every intermediate state still
    // respects the first pass's non-overlap/total-width guarantee (each
    // sweep only ever pulls a block further left, never past its own ideal
    // center or right of where it started).
    // Bounded rather than run out to `blocks.length` passes — convergence
    // in practice happens within a handful of sweeps, and capping it keeps
    // a very wide row (many sibling groups sharing one generation, as a
    // combined multi-tree view can produce) from costing O(n²) on every
    // layout recompute.
    const MAX_CENTERING_PASSES = 24;
    let finalStarts = forwardStarts.slice();
    for (let pass = 0; pass < Math.min(blocks.length, MAX_CENTERING_PASSES); pass++) {
      const next = finalStarts.slice();
      let rightFinalStart = Infinity;
      let changed = false;
      for (let i = blocks.length - 1; i >= 0; i--) {
        const leftBound = i === 0 ? padding : finalStarts[i - 1] + blockWidths[i - 1] + columnGap;
        let start = Math.max(idealStarts[i], leftBound);
        if (rightFinalStart !== Infinity) start = Math.min(start, rightFinalStart - columnGap - blockWidths[i]);
        start = Math.min(start, forwardStarts[i]);
        if (Math.abs(start - next[i]) > 0.01) changed = true;
        next[i] = start;
        rightFinalStart = start;
      }
      finalStarts = next;
      if (!changed) break;
    }

    blocks.forEach((block, i) => {
      block.members.forEach((p, j) => {
        positions.set(p.id, { x: finalStarts[i] + j * (nodeWidth + columnGap), y });
      });
    });
  }

  // Each row above was independently centered over its own children, which
  // keeps adjacent generations well-aligned with each other but doesn't
  // guarantee the tree as a whole sits centered in its canvas — a wide
  // generation several rows down can end up positioned further right than
  // a narrow one above it, so the tree's true bounding box doesn't
  // necessarily start at the same left edge every row was swept from. Snap
  // the whole tree's tightest bounding box to start at `padding` (instead
  // of trusting whichever row happened to be leftmost already) and size the
  // canvas to exactly that box, so the tree expands symmetrically from its
  // own center rather than reading as pinned to the left edge.
  if (positions.size > 0) {
    let minX = Infinity;
    let maxX = -Infinity;
    for (const pos of positions.values()) {
      minX = Math.min(minX, pos.x);
      maxX = Math.max(maxX, pos.x + nodeWidth);
    }
    const shiftX = padding - minX;
    if (shiftX !== 0) {
      for (const [id, pos] of positions) {
        positions.set(id, { x: pos.x + shiftX, y: pos.y });
      }
    }
    maxWidth = (maxX - minX) + padding * 2;
  }

  const orderedRows: Person[][] = gensAscending.map((g) => rowOrderedByGen.get(g)!);

  const nodes: TreeNode[] = people.map((p) => ({
    person: p,
    ...(positions.get(p.id) ?? { x: padding, y: padding }),
  }));

  const edges: TreeEdge[] = [];
  const addedSpouseEdges = new Set<string>();

  for (const p of people) {
    const pos = positions.get(p.id);
    if (!pos) continue;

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

    const coParentId = coParentMap.get(p.id);
    if (coParentId) {
      const key = [p.id, coParentId].sort().join('-');
      if (!addedSpouseEdges.has(key)) {
        const coParentPos = positions.get(coParentId);
        if (coParentPos) {
          const [leftPos, rightPos] = pos.x < coParentPos.x ? [pos, coParentPos] : [coParentPos, pos];
          edges.push({
            id: `coparent-${key}`,
            kind: 'coParent',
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

  const brackets = computeBrackets(orderedRows, positions, byId, nodeWidth, nodeHeight);
  const connectors = computeFamilyConnectors(people, positions, nodeWidth, nodeHeight);

  const generationLabels: GenerationLabel[] = gensAscending.map((gen) => {
    const rowPeople = rows.get(gen) ?? [];
    const years = rowPeople
      .map((p) => parseIsoDate(p.birthDate)?.year)
      .filter((y): y is number => y !== undefined);
    return {
      gen,
      y: (rowY.get(gen) ?? padding) + nodeHeight / 2,
      count: rowPeople.length,
      minYear: years.length ? Math.min(...years) : undefined,
      maxYear: years.length ? Math.max(...years) : undefined,
    };
  });

  const rowSpans: RowSpan[] = gensAscending.map((gen) => {
    const rowPeople = rows.get(gen) ?? [];
    const xs = rowPeople.map((p) => positions.get(p.id)?.x).filter((x): x is number => x !== undefined);
    return {
      y: (rowY.get(gen) ?? padding) + nodeHeight / 2,
      minX: xs.length ? Math.min(...xs) : padding,
      maxX: xs.length ? Math.max(...xs) + nodeWidth : padding,
    };
  });

  const height = padding * 2 + gensAscending.length * nodeHeight + Math.max(0, gensAscending.length - 1) * rowGap;

  return {
    nodes,
    edges,
    connectors,
    brackets,
    generationLabels,
    rowSpans,
    width: maxWidth,
    height,
    nodeWidth,
    nodeHeight,
  };
}
