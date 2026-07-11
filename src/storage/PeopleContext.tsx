import React, { createContext, useContext, useEffect, useState } from 'react';
import { Person } from '../types/person';
import { loadPeople, savePeople, makeId, reconcileSpouses } from './peopleStore';

interface PeopleContextValue {
  people: Person[];
  loading: boolean;
  addPerson: (person: Omit<Person, 'id'>) => Promise<Person>;
  updatePerson: (person: Person) => Promise<void>;
  deletePerson: (id: string) => Promise<void>;
  getPerson: (id: string) => Person | undefined;
  replaceAllPeople: (people: Person[]) => Promise<void>;
  mergePeople: (people: Person[]) => Promise<void>;
}

const PeopleContext = createContext<PeopleContextValue | undefined>(undefined);

export function PeopleProvider({ children }: { children: React.ReactNode }) {
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadPeople().then((loaded) => {
      setPeople(loaded);
      setLoading(false);
    });
  }, []);

  async function persist(next: Person[]) {
    setPeople(next);
    await savePeople(next);
  }

  async function addPerson(person: Omit<Person, 'id'>) {
    const newPerson: Person = { ...person, id: makeId() };
    await persist(reconcileSpouses(people, newPerson));
    return newPerson;
  }

  async function updatePerson(person: Person) {
    await persist(reconcileSpouses(people, person));
  }

  async function deletePerson(id: string) {
    const cleared = people.map((p) =>
      p.fatherId === id || p.motherId === id || p.spouseId === id
        ? {
            ...p,
            fatherId: p.fatherId === id ? undefined : p.fatherId,
            motherId: p.motherId === id ? undefined : p.motherId,
            spouseId: p.spouseId === id ? undefined : p.spouseId,
          }
        : p
    );
    await persist(cleared.filter((p) => p.id !== id));
  }

  function getPerson(id: string) {
    return people.find((p) => p.id === id);
  }

  async function replaceAllPeople(next: Person[]) {
    await persist(next);
  }

  async function mergePeople(incoming: Person[]) {
    await persist([...people, ...incoming]);
  }

  return (
    <PeopleContext.Provider
      value={{
        people,
        loading,
        addPerson,
        updatePerson,
        deletePerson,
        getPerson,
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
