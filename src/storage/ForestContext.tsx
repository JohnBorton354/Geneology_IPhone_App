import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { FamilyTree } from '../types/forest';
import { Person } from '../types/person';
import { loadForest, saveForest, makeTreeId, colorForTreeIndex, ForestState } from './forestStore';
import { remapImportedIds } from '../utils/importExport';

/** A chosen person's full lineage — every ancestor, every descendant, and
 *  each of their spouses — used by `splitTree` to decide who gets copied
 *  into the new tree alongside them. */
function computeLineageBranch(rootId: string, people: Person[]): Set<string> {
  const byId = new Map(people.map((p) => [p.id, p]));
  const included = new Set<string>();
  function addWithSpouse(id: string) {
    if (included.has(id)) return;
    included.add(id);
    const spouseId = byId.get(id)?.spouseId;
    if (spouseId) included.add(spouseId);
  }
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
  addWithSpouse(rootId);
  addAncestors(rootId);
  addDescendants(rootId);
  return included;
}

interface ForestContextValue {
  trees: FamilyTree[];
  /** Checked trees — combined in the Tree/Map/Share tabs, and available to
   *  add/edit people into from the List tab. */
  selectedTreeIds: string[];
  loading: boolean;
  createTree: (name: string) => Promise<string>;
  renameTree: (id: string, name: string) => Promise<void>;
  deleteTree: (id: string) => Promise<void>;
  toggleTreeSelected: (id: string) => Promise<void>;
  /** Combines every currently-checked tree's people into one new tree
   *  (with fresh, collision-free ids) and removes the source trees. */
  mergeTrees: (treeIds: string[], newName: string) => Promise<string>;
  /** Copies a person — plus their spouse, every ancestor, and every
   *  descendant (and each of those spouses) — into a brand-new tree. The
   *  source tree is left completely untouched. */
  splitTree: (sourceTreeId: string, rootPersonId: string, newName: string) => Promise<string | null>;
  /** Replaces one tree's people list — the mutation surface PeopleContext
   *  is built on. */
  setTreePeople: (treeId: string, people: Person[]) => Promise<void>;
  /** Replaces *everything* — every tree, every person, every photo, and
   *  which trees are checked — with a previously exported backup. */
  restoreForest: (next: ForestState) => Promise<void>;
}

const ForestContext = createContext<ForestContextValue | undefined>(undefined);

export function ForestProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ForestState>({ trees: [], selectedTreeIds: [] });
  const [loading, setLoading] = useState(true);
  // Persisted state is read once up front; every mutator below reads/writes
  // through this ref-backed `persist` so callers never race a stale
  // closure of `state` against a rapid sequence of edits.
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    loadForest().then(async (loaded) => {
      // A brand-new install (no legacy data to migrate either) would
      // otherwise start with zero trees — give it one so every other
      // screen always has somewhere to save a person, instead of needing
      // its own "no tree" empty state.
      if (loaded.trees.length === 0) {
        const tree: FamilyTree = { id: makeTreeId(), name: 'My Family', color: colorForTreeIndex(0), people: [] };
        loaded = { trees: [tree], selectedTreeIds: [tree.id] };
        await saveForest(loaded);
      }
      stateRef.current = loaded;
      setState(loaded);
      setLoading(false);
    });
  }, []);

  async function persist(next: ForestState) {
    stateRef.current = next;
    setState(next);
    await saveForest(next);
  }

  async function createTree(name: string) {
    const current = stateRef.current;
    const tree: FamilyTree = {
      id: makeTreeId(),
      name: name.trim() || 'Untitled Tree',
      color: colorForTreeIndex(current.trees.length),
      people: [],
    };
    await persist({
      trees: [...current.trees, tree],
      selectedTreeIds: [...current.selectedTreeIds, tree.id],
    });
    return tree.id;
  }

  async function renameTree(id: string, name: string) {
    const current = stateRef.current;
    await persist({
      ...current,
      trees: current.trees.map((t) => (t.id === id ? { ...t, name: name.trim() || t.name } : t)),
    });
  }

  async function deleteTree(id: string) {
    const current = stateRef.current;
    await persist({
      trees: current.trees.filter((t) => t.id !== id),
      selectedTreeIds: current.selectedTreeIds.filter((tid) => tid !== id),
    });
  }

  async function toggleTreeSelected(id: string) {
    const current = stateRef.current;
    const isSelected = current.selectedTreeIds.includes(id);
    const selectedTreeIds = isSelected
      ? current.selectedTreeIds.filter((tid) => tid !== id)
      : [...current.selectedTreeIds, id];
    await persist({ ...current, selectedTreeIds });
  }

  async function mergeTrees(treeIds: string[], newName: string) {
    const current = stateRef.current;
    const toMerge = current.trees.filter((t) => treeIds.includes(t.id));
    // Different trees' people were id'd independently — remapped to fresh
    // ids (each tree's own relationships are self-contained, so remapping
    // per tree and concatenating is enough to rule out any collision).
    const mergedPeople = toMerge.flatMap((t) => remapImportedIds(t.people));
    const newTree: FamilyTree = {
      id: makeTreeId(),
      name: newName.trim() || 'Merged Tree',
      color: colorForTreeIndex(current.trees.length),
      people: mergedPeople,
    };
    const remainingTrees = current.trees.filter((t) => !treeIds.includes(t.id));
    const remainingSelected = current.selectedTreeIds.filter((id) => !treeIds.includes(id));
    await persist({
      trees: [...remainingTrees, newTree],
      selectedTreeIds: [...remainingSelected, newTree.id],
    });
    return newTree.id;
  }

  async function splitTree(sourceTreeId: string, rootPersonId: string, newName: string) {
    const current = stateRef.current;
    const source = current.trees.find((t) => t.id === sourceTreeId);
    if (!source) return null;
    const lineageIds = computeLineageBranch(rootPersonId, source.people);

    // A pure copy — the source tree is untouched. Anyone at the edge of
    // this lineage slice (e.g. an ancestor's own un-included sibling's
    // spouse) would otherwise leave a dangling reference in the copy, so
    // any link pointing outside the slice is cleared there.
    const copiedPeople = source.people
      .filter((p) => lineageIds.has(p.id))
      .map((p) => ({
        ...p,
        fatherId: p.fatherId && lineageIds.has(p.fatherId) ? p.fatherId : undefined,
        motherId: p.motherId && lineageIds.has(p.motherId) ? p.motherId : undefined,
        spouseId: p.spouseId && lineageIds.has(p.spouseId) ? p.spouseId : undefined,
      }));

    const newTree: FamilyTree = {
      id: makeTreeId(),
      name: newName.trim() || 'Split Tree',
      color: colorForTreeIndex(current.trees.length),
      people: copiedPeople,
    };
    await persist({
      trees: [...current.trees, newTree],
      selectedTreeIds: [...current.selectedTreeIds, newTree.id],
    });
    return newTree.id;
  }

  async function setTreePeople(treeId: string, people: Person[]) {
    const current = stateRef.current;
    await persist({
      ...current,
      trees: current.trees.map((t) => (t.id === treeId ? { ...t, people } : t)),
    });
  }

  async function restoreForest(next: ForestState) {
    await persist(next);
  }

  return (
    <ForestContext.Provider
      value={{
        trees: state.trees,
        selectedTreeIds: state.selectedTreeIds,
        loading,
        createTree,
        renameTree,
        deleteTree,
        toggleTreeSelected,
        mergeTrees,
        splitTree,
        setTreePeople,
        restoreForest,
      }}
    >
      {children}
    </ForestContext.Provider>
  );
}

export function useForest() {
  const ctx = useContext(ForestContext);
  if (!ctx) throw new Error('useForest must be used within a ForestProvider');
  return ctx;
}
