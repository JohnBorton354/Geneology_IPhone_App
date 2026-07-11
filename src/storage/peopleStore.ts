import AsyncStorage from '@react-native-async-storage/async-storage';
import { Person } from '../types/person';

const STORAGE_KEY = 'genealogy.people.v1';

export async function loadPeople(): Promise<Person[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  return JSON.parse(raw) as Person[];
}

export async function savePeople(people: Person[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(people));
}

export function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Keeps spouse links mutual and exclusive: setting A's spouse to B also sets
 * B's spouse to A, and unlinks whoever A or B were previously paired with.
 */
export function reconcileSpouses(list: Person[], updated: Person): Person[] {
  const byId = new Map(list.map((p) => [p.id, { ...p }]));
  byId.set(updated.id, { ...updated });

  const self = byId.get(updated.id)!;
  const newSpouseId = self.spouseId;

  for (const p of byId.values()) {
    if (p.id !== self.id && p.spouseId === self.id && newSpouseId !== p.id) {
      p.spouseId = undefined;
    }
  }

  if (newSpouseId) {
    const newSpouse = byId.get(newSpouseId);
    if (newSpouse) {
      if (newSpouse.spouseId && newSpouse.spouseId !== self.id) {
        const oldPartner = byId.get(newSpouse.spouseId);
        if (oldPartner) oldPartner.spouseId = undefined;
      }
      newSpouse.spouseId = self.id;
    }
  }

  return Array.from(byId.values());
}
