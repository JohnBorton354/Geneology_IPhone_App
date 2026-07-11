export type Gender = 'female' | 'male' | 'unspecified';

export interface Person {
  id: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  maidenName?: string;
  gender: Gender;
  birthDate?: string;
  birthCity?: string;
  birthState?: string;
  birthCountry?: string;
  deathDate?: string;
  notes?: string;
  fatherId?: string;
  motherId?: string;
  spouseId?: string;
}
