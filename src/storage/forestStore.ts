import AsyncStorage from '@react-native-async-storage/async-storage';
import { FamilyTree } from '../types/forest';
import { Person } from '../types/person';
import { loadPeople } from './peopleStore';

const STORAGE_KEY = 'genealogy.forest.v1';

export interface ForestState {
  trees: FamilyTree[];
  /** Checked trees — combined together for viewing in the Tree/Map/Share
   *  tabs, and available to add/edit people into from the List tab. */
  selectedTreeIds: string[];
}

// A fixed, high-contrast palette cycled through as trees are created —
// distinct from the app's theme colors and from the tree tab's own fixed
// nature palette, so a tree's identity color reads clearly against both.
export const TREE_COLOR_PALETTE = [
  '#2E86AB', // blue
  '#C0392B', // red
  '#8E44AD', // purple
  '#D68910', // amber
  '#16A085', // teal
  '#C2185B', // magenta
  '#5D6D7E', // slate
  '#6E8B3D', // olive
];

export function colorForTreeIndex(index: number): string {
  return TREE_COLOR_PALETTE[index % TREE_COLOR_PALETTE.length];
}

export function makeTreeId(): string {
  return `tree-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function migrateFromLegacySinglePeopleStore(): Promise<ForestState | null> {
  const legacyPeople: Person[] = await loadPeople();
  if (legacyPeople.length === 0) return null;
  const tree: FamilyTree = {
    id: makeTreeId(),
    name: 'My Family',
    color: colorForTreeIndex(0),
    people: legacyPeople,
  };
  return { trees: [tree], selectedTreeIds: [tree.id] };
}

export async function loadForest(): Promise<ForestState> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (raw) {
    // A prior in-development version of this store had a separate
    // `activeTreeId(s)` field alongside `selectedTreeIds` — folded into
    // `selectedTreeIds` here so any local data saved under that shape still
    // loads with every tree it had marked either way included.
    const parsed = JSON.parse(raw) as ForestState & {
      activeTreeId?: string | null;
      activeTreeIds?: string[];
    };
    const merged = new Set<string>(parsed.selectedTreeIds ?? []);
    (parsed.activeTreeIds ?? []).forEach((id) => merged.add(id));
    if (parsed.activeTreeId) merged.add(parsed.activeTreeId);
    return { trees: parsed.trees ?? [], selectedTreeIds: Array.from(merged) };
  }
  // First run under the new forest-aware storage — if there's data left
  // over from before trees existed at all, adopt it as a single tree
  // rather than losing it.
  const migrated = await migrateFromLegacySinglePeopleStore();
  if (migrated) {
    await saveForest(migrated);
    return migrated;
  }
  return { trees: [], selectedTreeIds: [] };
}

export async function saveForest(state: ForestState): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
