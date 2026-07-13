import React, { createContext, useContext, useMemo } from 'react';
import { Person } from '../types/person';
import { FamilyTree } from '../types/forest';
import { makeId, reconcileSpouses } from './peopleStore';
import { useForest } from './ForestContext';

interface PeopleContextValue {
  /** Combined across every checked tree. With exactly one checked tree
   *  (the common case) these are plain, unprefixed ids exactly as before;
   *  with more than one, ids are prefixed `${treeId}:${realId}` so two
   *  trees' otherwise-coincidentally-equal ids can never collide. */
  people: Person[];
  loading: boolean;
  /** The tree(s) currently checked — exposed so Person Form can offer a
   *  "Save to" picker when there's more than one. */
  activeTrees: FamilyTree[];
  addPerson: (person: Omit<Person, 'id'>, targetTreeId?: string) => Promise<Person>;
  updatePerson: (person: Person) => Promise<void>;
  deletePerson: (id: string) => Promise<void>;
  getPerson: (id: string) => Person | undefined;
  /** Which tree a given (possibly tree-prefixed) id actually belongs to —
   *  Person Form uses this to scope its relationship pickers to the same
   *  tree as whoever is being edited. */
  getPersonTreeId: (id: string) => string | undefined;
  /** The plain, tree-local id behind a (possibly tree-prefixed) id — for
   *  comparing against a specific tree's own raw people list. */
  getPersonRealId: (id: string) => string;
  /** Builds whatever id format `people`/`updatePerson` currently expect for
   *  a person known to live in a specific tree — the inverse of
   *  `getPersonTreeId/getPersonRealId`, for screens (like Person Form) that
   *  work directly off a single tree's own raw people list. */
  getEditableId: (treeId: string, realId: string) => string;
  replaceAllPeople: (people: Person[]) => Promise<void>;
  mergePeople: (people: Person[]) => Promise<void>;
}

const PeopleContext = createContext<PeopleContextValue | undefined>(undefined);

/** Every add/edit/delete screen (List, Person Form/Detail, Share's
 *  import/export) reads and writes through this context exactly as before
 *  — it now just targets whichever tree(s) the Forest tab has checked,
 *  instead of a single flat store. The Tree tab reads directly from
 *  `useForest()` instead of this context, but ends up combining the same
 *  checked trees. */
export function PeopleProvider({ children }: { children: React.ReactNode }) {
  const { trees, selectedTreeIds, loading, setTreePeople } = useForest();
  const activeTrees = useMemo(() => trees.filter((t) => selectedTreeIds.includes(t.id)), [trees, selectedTreeIds]);
  const isMultiActive = activeTrees.length > 1;

  const people = useMemo<Person[]>(() => {
    if (!isMultiActive) return activeTrees[0]?.people ?? [];
    const merged: Person[] = [];
    for (const tree of activeTrees) {
      const prefix = `${tree.id}:`;
      for (const p of tree.people) {
        merged.push({
          ...p,
          id: prefix + p.id,
          fatherId: p.fatherId ? prefix + p.fatherId : undefined,
          motherId: p.motherId ? prefix + p.motherId : undefined,
          spouseId: p.spouseId ? prefix + p.spouseId : undefined,
        });
      }
    }
    return merged;
  }, [isMultiActive, activeTrees]);

  function splitId(id: string): { treeId: string; realId: string } {
    if (!isMultiActive) return { treeId: activeTrees[0]?.id ?? '', realId: id };
    const idx = id.indexOf(':');
    if (idx === -1) return { treeId: activeTrees[0]?.id ?? '', realId: id };
    return { treeId: id.slice(0, idx), realId: id.slice(idx + 1) };
  }

  function joinId(treeId: string, realId: string): string {
    return isMultiActive ? `${treeId}:${realId}` : realId;
  }

  function getPersonTreeId(id: string): string | undefined {
    const { treeId } = splitId(id);
    return treeId || undefined;
  }

  function getPersonRealId(id: string): string {
    return splitId(id).realId;
  }

  function getEditableId(treeId: string, realId: string): string {
    return joinId(treeId, realId);
  }

  async function addPerson(person: Omit<Person, 'id'>, targetTreeId?: string) {
    const treeId = targetTreeId ?? selectedTreeIds[0];
    const tree = trees.find((t) => t.id === treeId);
    if (!tree) throw new Error('No active tree to add this person to');
    const realPerson: Person = {
      ...person,
      id: makeId(),
      fatherId: person.fatherId ? splitId(person.fatherId).realId : undefined,
      motherId: person.motherId ? splitId(person.motherId).realId : undefined,
      spouseId: person.spouseId ? splitId(person.spouseId).realId : undefined,
    };
    await setTreePeople(treeId, reconcileSpouses(tree.people, realPerson));
    return { ...realPerson, id: joinId(treeId, realPerson.id) };
  }

  async function updatePerson(person: Person) {
    const { treeId, realId } = splitId(person.id);
    const tree = trees.find((t) => t.id === treeId);
    if (!tree) return;
    const realPerson: Person = {
      ...person,
      id: realId,
      fatherId: person.fatherId ? splitId(person.fatherId).realId : undefined,
      motherId: person.motherId ? splitId(person.motherId).realId : undefined,
      spouseId: person.spouseId ? splitId(person.spouseId).realId : undefined,
    };
    await setTreePeople(treeId, reconcileSpouses(tree.people, realPerson));
  }

  async function deletePerson(id: string) {
    const { treeId, realId } = splitId(id);
    const tree = trees.find((t) => t.id === treeId);
    if (!tree) return;
    const cleared = tree.people.map((p) =>
      p.fatherId === realId || p.motherId === realId || p.spouseId === realId
        ? {
            ...p,
            fatherId: p.fatherId === realId ? undefined : p.fatherId,
            motherId: p.motherId === realId ? undefined : p.motherId,
            spouseId: p.spouseId === realId ? undefined : p.spouseId,
          }
        : p
    );
    await setTreePeople(treeId, cleared.filter((p) => p.id !== realId));
  }

  function getPerson(id: string) {
    return people.find((p) => p.id === id);
  }

  async function replaceAllPeople(next: Person[]) {
    const treeId = selectedTreeIds[0];
    if (!treeId) return;
    await setTreePeople(treeId, next);
  }

  async function mergePeople(incoming: Person[]) {
    const treeId = selectedTreeIds[0];
    const tree = trees.find((t) => t.id === treeId);
    if (!tree) return;
    await setTreePeople(treeId, [...tree.people, ...incoming]);
  }

  return (
    <PeopleContext.Provider
      value={{
        people,
        loading,
        activeTrees,
        addPerson,
        updatePerson,
        deletePerson,
        getPerson,
        getPersonTreeId,
        getPersonRealId,
        getEditableId,
        replaceAllPeople,
        mergePeople,
      }}
    >
      {children}
    </PeopleContext.Provider>
  );
}

export function usePeople() {
  const ctx = useContext(PeopleContext);
  if (!ctx) throw new Error('usePeople must be used within a PeopleProvider');
  return ctx;
}
