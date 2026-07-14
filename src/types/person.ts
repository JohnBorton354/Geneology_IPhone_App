export type Gender = 'female' | 'male' | 'unspecified';

export interface Person {
  id: string;
  firstName: string;
  middleName?: string;
  lastName: string;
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
  /** Data URIs (already resized/compressed — see `utils/photos.ts`), up to
   *  `MAX_PHOTOS_PER_PERSON`. The first entry is the designated profile
   *  picture; there's no separate id/index field for it since "move it to
   *  the front" is simpler to keep correct than a reference that could
   *  point past the end of the array once a photo is removed. */
  photos?: string[];
}
