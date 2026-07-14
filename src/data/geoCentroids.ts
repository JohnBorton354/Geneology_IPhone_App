import { Person } from '../types/person';
import { GeoLabel } from './oceanLabels';
import { CITIES } from './cityCentroids';
import { US_TOWNS, US_TOWN_ALIASES } from './usTowns';

export interface Coordinate {
  lat: number;
  lon: number;
}

// Approximate centroids (mostly capital-city-based) for common countries.
// Good enough to place a birthplace pin on a small globe; not survey-grade.
const COUNTRY_CENTROIDS: Record<string, Coordinate> = {
  'united states': { lat: 39.8283, lon: -98.5795 },
  canada: { lat: 61.0666, lon: -107.9917 },
  mexico: { lat: 19.4326, lon: -99.1332 },
  guatemala: { lat: 15.7835, lon: -90.2308 },
  cuba: { lat: 21.5218, lon: -77.7812 },
  jamaica: { lat: 18.1096, lon: -77.2975 },
  haiti: { lat: 18.9712, lon: -72.2852 },
  'dominican republic': { lat: 18.7357, lon: -70.1627 },
  'puerto rico': { lat: 18.2208, lon: -66.5901 },
  panama: { lat: 8.538, lon: -80.7821 },
  'costa rica': { lat: 9.7489, lon: -83.7534 },
  honduras: { lat: 15.2, lon: -86.2419 },
  'el salvador': { lat: 13.7942, lon: -88.8965 },
  nicaragua: { lat: 12.8654, lon: -85.2072 },
  belize: { lat: 17.1899, lon: -88.4976 },
  brazil: { lat: -14.235, lon: -51.9253 },
  argentina: { lat: -38.4161, lon: -63.6167 },
  chile: { lat: -35.6751, lon: -71.543 },
  peru: { lat: -9.19, lon: -75.0152 },
  colombia: { lat: 4.5709, lon: -74.2973 },
  venezuela: { lat: 6.4238, lon: -66.5897 },
  ecuador: { lat: -1.8312, lon: -78.1834 },
  bolivia: { lat: -16.2902, lon: -63.5887 },
  paraguay: { lat: -23.4425, lon: -58.4438 },
  uruguay: { lat: -32.5228, lon: -55.7658 },
  guyana: { lat: 4.8604, lon: -58.9302 },
  'united kingdom': { lat: 54.0, lon: -2.0 },
  england: { lat: 52.3555, lon: -1.1743 },
  scotland: { lat: 56.4907, lon: -4.2026 },
  wales: { lat: 52.1307, lon: -3.7837 },
  'northern ireland': { lat: 54.7877, lon: -6.4923 },
  ireland: { lat: 53.1424, lon: -7.6921 },
  france: { lat: 46.6034, lon: 1.8883 },
  germany: { lat: 51.1657, lon: 10.4515 },
  spain: { lat: 40.4637, lon: -3.7492 },
  portugal: { lat: 39.3999, lon: -8.2245 },
  italy: { lat: 41.8719, lon: 12.5674 },
  netherlands: { lat: 52.1326, lon: 5.2913 },
  belgium: { lat: 50.5039, lon: 4.4699 },
  switzerland: { lat: 46.8182, lon: 8.2275 },
  austria: { lat: 47.5162, lon: 14.5501 },
  poland: { lat: 51.9194, lon: 19.1451 },
  'czech republic': { lat: 49.8175, lon: 15.473 },
  slovakia: { lat: 48.669, lon: 19.699 },
  hungary: { lat: 47.1625, lon: 19.5033 },
  romania: { lat: 45.9432, lon: 24.9668 },
  bulgaria: { lat: 42.7339, lon: 25.4858 },
  greece: { lat: 39.0742, lon: 21.8243 },
  sweden: { lat: 60.1282, lon: 18.6435 },
  norway: { lat: 60.472, lon: 8.4689 },
  denmark: { lat: 56.2639, lon: 9.5018 },
  finland: { lat: 61.9241, lon: 25.7482 },
  iceland: { lat: 64.9631, lon: -19.0208 },
  russia: { lat: 61.524, lon: 105.3188 },
  ukraine: { lat: 48.3794, lon: 31.1656 },
  belarus: { lat: 53.7098, lon: 27.9534 },
  lithuania: { lat: 55.1694, lon: 23.8813 },
  latvia: { lat: 56.8796, lon: 24.6032 },
  estonia: { lat: 58.5953, lon: 25.0136 },
  croatia: { lat: 45.1, lon: 15.2 },
  serbia: { lat: 44.0165, lon: 21.0059 },
  bosnia: { lat: 43.9159, lon: 17.6791 },
  slovenia: { lat: 46.1512, lon: 14.9955 },
  albania: { lat: 41.1533, lon: 20.1683 },
  'north macedonia': { lat: 41.6086, lon: 21.7453 },
  moldova: { lat: 47.4116, lon: 28.3699 },
  luxembourg: { lat: 49.8153, lon: 6.1296 },
  malta: { lat: 35.9375, lon: 14.3754 },
  cyprus: { lat: 35.1264, lon: 33.4299 },
  turkey: { lat: 38.9637, lon: 35.2433 },
  'south africa': { lat: -30.5595, lon: 22.9375 },
  egypt: { lat: 26.8206, lon: 30.8025 },
  nigeria: { lat: 9.082, lon: 8.6753 },
  kenya: { lat: -0.0236, lon: 37.9062 },
  morocco: { lat: 31.7917, lon: -7.0926 },
  ethiopia: { lat: 9.145, lon: 40.4897 },
  ghana: { lat: 7.9465, lon: -1.0232 },
  algeria: { lat: 28.0339, lon: 1.6596 },
  tunisia: { lat: 33.8869, lon: 9.5375 },
  libya: { lat: 26.3351, lon: 17.2283 },
  zimbabwe: { lat: -19.0154, lon: 29.1549 },
  tanzania: { lat: -6.369, lon: 34.8888 },
  uganda: { lat: 1.3733, lon: 32.2903 },
  senegal: { lat: 14.4974, lon: -14.4524 },
  "cote d'ivoire": { lat: 7.5399, lon: -5.5471 },
  cameroon: { lat: 7.3697, lon: 12.3547 },
  angola: { lat: -11.2027, lon: 17.8739 },
  congo: { lat: -4.0383, lon: 21.7587 },
  sudan: { lat: 12.8628, lon: 30.2176 },
  somalia: { lat: 5.1521, lon: 46.1996 },
  zambia: { lat: -13.1339, lon: 27.8493 },
  namibia: { lat: -22.9576, lon: 18.4904 },
  botswana: { lat: -22.3285, lon: 24.6849 },
  mozambique: { lat: -18.6657, lon: 35.5296 },
  madagascar: { lat: -18.7669, lon: 46.8691 },
  israel: { lat: 31.0461, lon: 34.8516 },
  lebanon: { lat: 33.8547, lon: 35.8623 },
  syria: { lat: 34.8021, lon: 38.9968 },
  jordan: { lat: 30.5852, lon: 36.2384 },
  iraq: { lat: 33.2232, lon: 43.6793 },
  iran: { lat: 32.4279, lon: 53.688 },
  'saudi arabia': { lat: 23.8859, lon: 45.0792 },
  yemen: { lat: 15.5527, lon: 48.5164 },
  'united arab emirates': { lat: 23.4241, lon: 53.8478 },
  kuwait: { lat: 29.3117, lon: 47.4818 },
  qatar: { lat: 25.3548, lon: 51.1839 },
  oman: { lat: 21.4735, lon: 55.9754 },
  palestine: { lat: 31.9522, lon: 35.2332 },
  china: { lat: 35.8617, lon: 104.1954 },
  japan: { lat: 36.2048, lon: 138.2529 },
  'south korea': { lat: 35.9078, lon: 127.7669 },
  'north korea': { lat: 40.3399, lon: 127.5101 },
  india: { lat: 20.5937, lon: 78.9629 },
  pakistan: { lat: 30.3753, lon: 69.3451 },
  bangladesh: { lat: 23.685, lon: 90.3563 },
  'sri lanka': { lat: 7.8731, lon: 80.7718 },
  nepal: { lat: 28.3949, lon: 84.124 },
  vietnam: { lat: 14.0583, lon: 108.2772 },
  thailand: { lat: 15.87, lon: 100.9925 },
  cambodia: { lat: 12.5657, lon: 104.991 },
  laos: { lat: 19.8563, lon: 102.4955 },
  myanmar: { lat: 21.9162, lon: 95.956 },
  philippines: { lat: 12.8797, lon: 121.774 },
  indonesia: { lat: -0.7893, lon: 113.9213 },
  malaysia: { lat: 4.2105, lon: 101.9758 },
  singapore: { lat: 1.3521, lon: 103.8198 },
  taiwan: { lat: 23.6978, lon: 120.9605 },
  mongolia: { lat: 46.8625, lon: 103.8467 },
  kazakhstan: { lat: 48.0196, lon: 66.9237 },
  uzbekistan: { lat: 41.3775, lon: 64.5853 },
  afghanistan: { lat: 33.9391, lon: 67.71 },
  armenia: { lat: 40.0691, lon: 45.0382 },
  georgia: { lat: 42.3154, lon: 43.3569 },
  azerbaijan: { lat: 40.1431, lon: 47.5769 },
  australia: { lat: -25.2744, lon: 133.7751 },
  'new zealand': { lat: -40.9006, lon: 174.886 },
  fiji: { lat: -17.7134, lon: 178.065 },
  'papua new guinea': { lat: -6.3149, lon: 143.9555 },
};

// Aliases that resolve to a canonical key above.
const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'united states',
  us: 'united states',
  'u.s.a': 'united states',
  'u.s': 'united states',
  'united states of america': 'united states',
  america: 'united states',
  uk: 'united kingdom',
  britain: 'united kingdom',
  'great britain': 'united kingdom',
  holland: 'netherlands',
  czechia: 'czech republic',
  burma: 'myanmar',
  'ivory coast': "cote d'ivoire",
  'democratic republic of the congo': 'congo',
  drc: 'congo',
  'republic of ireland': 'ireland',
  'republic of korea': 'south korea',
  korea: 'south korea',
  uae: 'united arab emirates',
  macedonia: 'north macedonia',
};

const US_STATE_CENTROIDS: Record<string, Coordinate> = {
  alabama: { lat: 32.8067, lon: -86.7911 },
  alaska: { lat: 61.3707, lon: -152.4044 },
  arizona: { lat: 33.7298, lon: -111.4312 },
  arkansas: { lat: 34.9697, lon: -92.3731 },
  california: { lat: 36.1162, lon: -119.6816 },
  colorado: { lat: 39.0598, lon: -105.3111 },
  connecticut: { lat: 41.5978, lon: -72.7554 },
  delaware: { lat: 39.3185, lon: -75.5071 },
  florida: { lat: 27.7663, lon: -81.6868 },
  georgia: { lat: 33.0406, lon: -83.6431 },
  hawaii: { lat: 21.0943, lon: -157.4983 },
  idaho: { lat: 44.2405, lon: -114.4788 },
  illinois: { lat: 40.3495, lon: -88.9861 },
  indiana: { lat: 39.8494, lon: -86.2583 },
  iowa: { lat: 42.0115, lon: -93.2105 },
  kansas: { lat: 38.5266, lon: -96.7265 },
  kentucky: { lat: 37.6681, lon: -84.6701 },
  louisiana: { lat: 31.1695, lon: -91.8678 },
  maine: { lat: 44.6939, lon: -69.3819 },
  maryland: { lat: 39.0639, lon: -76.8021 },
  massachusetts: { lat: 42.2302, lon: -71.5301 },
  michigan: { lat: 43.3266, lon: -84.5361 },
  minnesota: { lat: 45.6945, lon: -93.9002 },
  mississippi: { lat: 32.7416, lon: -89.6787 },
  missouri: { lat: 38.4561, lon: -92.2884 },
  montana: { lat: 46.9219, lon: -110.4544 },
  nebraska: { lat: 41.1254, lon: -98.2681 },
  nevada: { lat: 38.3135, lon: -117.0554 },
  'new hampshire': { lat: 43.4525, lon: -71.5639 },
  'new jersey': { lat: 40.2989, lon: -74.521 },
  'new mexico': { lat: 34.8405, lon: -106.2485 },
  'new york': { lat: 42.1657, lon: -74.9481 },
  'north carolina': { lat: 35.6301, lon: -79.8064 },
  'north dakota': { lat: 47.5289, lon: -99.784 },
  ohio: { lat: 40.3888, lon: -82.7649 },
  oklahoma: { lat: 35.5653, lon: -96.9289 },
  oregon: { lat: 44.572, lon: -122.0709 },
  pennsylvania: { lat: 40.5908, lon: -77.2098 },
  'rhode island': { lat: 41.6809, lon: -71.5118 },
  'south carolina': { lat: 33.8569, lon: -80.945 },
  'south dakota': { lat: 44.2998, lon: -99.4388 },
  tennessee: { lat: 35.7478, lon: -86.6923 },
  texas: { lat: 31.0545, lon: -97.5635 },
  utah: { lat: 40.15, lon: -111.8624 },
  vermont: { lat: 44.0459, lon: -72.7107 },
  virginia: { lat: 37.7693, lon: -78.17 },
  washington: { lat: 47.4009, lon: -121.4905 },
  'west virginia': { lat: 38.4912, lon: -80.9545 },
  wisconsin: { lat: 44.2685, lon: -89.6165 },
  wyoming: { lat: 42.7559, lon: -107.3025 },
  'district of columbia': { lat: 38.9072, lon: -77.0369 },
};

const US_STATE_ABBREVIATIONS: Record<string, string> = {
  al: 'alabama',
  ak: 'alaska',
  az: 'arizona',
  ar: 'arkansas',
  ca: 'california',
  co: 'colorado',
  ct: 'connecticut',
  de: 'delaware',
  fl: 'florida',
  ga: 'georgia',
  hi: 'hawaii',
  id: 'idaho',
  il: 'illinois',
  in: 'indiana',
  ia: 'iowa',
  ks: 'kansas',
  ky: 'kentucky',
  la: 'louisiana',
  me: 'maine',
  md: 'maryland',
  ma: 'massachusetts',
  mi: 'michigan',
  mn: 'minnesota',
  ms: 'mississippi',
  mo: 'missouri',
  mt: 'montana',
  ne: 'nebraska',
  nv: 'nevada',
  nh: 'new hampshire',
  nj: 'new jersey',
  nm: 'new mexico',
  ny: 'new york',
  nc: 'north carolina',
  nd: 'north dakota',
  oh: 'ohio',
  ok: 'oklahoma',
  or: 'oregon',
  pa: 'pennsylvania',
  ri: 'rhode island',
  sc: 'south carolina',
  sd: 'south dakota',
  tn: 'tennessee',
  tx: 'texas',
  ut: 'utah',
  vt: 'vermont',
  va: 'virginia',
  wa: 'washington',
  wv: 'west virginia',
  wi: 'wisconsin',
  wy: 'wyoming',
  dc: 'district of columbia',
};

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\./g, '');
}

function resolveCountryKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  const key = normalize(raw);
  if (COUNTRY_CENTROIDS[key]) return key;
  return COUNTRY_ALIASES[key];
}

function resolveUsStateKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  const key = normalize(raw);
  if (US_STATE_CENTROIDS[key]) return key;
  return US_STATE_ABBREVIATIONS[key];
}

// Non-US cities (hand-curated) + every US town/city with population >=
// 10,000 (bulk-generated, see usTowns.ts) + a handful of manual aliases for
// well-known places the bulk dataset's source names don't quite match.
const ALL_CITIES = [...CITIES, ...US_TOWN_ALIASES, ...US_TOWNS];

const CITIES_BY_NAME = new Map<string, typeof ALL_CITIES>();
for (const city of ALL_CITIES) {
  const key = normalize(city.name);
  if (!CITIES_BY_NAME.has(key)) CITIES_BY_NAME.set(key, []);
  CITIES_BY_NAME.get(key)!.push(city);
}

/** Looks up a person's typed `birthCity` (free text) against the curated
 *  city table. Several cities share a name (e.g. "Springfield"), so when a
 *  name matches more than one entry, the person's recorded state/country is
 *  used to disambiguate; with no disambiguator (or none of the candidates
 *  match it) the first entry wins rather than resolving nothing. */
function resolveCityCoordinate(
  person: Person,
  countryKey: string | undefined,
  stateKey: string | undefined
): Coordinate | undefined {
  if (!person.birthCity) return undefined;
  const candidates = CITIES_BY_NAME.get(normalize(person.birthCity));
  if (!candidates || candidates.length === 0) return undefined;
  if (candidates.length === 1) return candidates[0];

  if (stateKey) {
    const match = candidates.find((c) => c.state === stateKey);
    if (match) return match;
  }
  if (countryKey) {
    const match = candidates.find((c) => c.country === countryKey);
    if (match) return match;
  }
  return candidates[0];
}

/** Resolves a person's birthplace to an approximate coordinate. Tries the
 *  curated city table first (most precise — tracks roughly where *within*
 *  a state/country someone was from), then the state-level centroid for US
 *  birthplaces, then the country centroid, then undefined. All offline, no
 *  network calls. */
export function resolveBirthCoordinates(person: Person): Coordinate | undefined {
  const countryKey = resolveCountryKey(person.birthCountry);
  const stateKey = countryKey === 'united states' ? resolveUsStateKey(person.birthState) : undefined;

  const cityCoord = resolveCityCoordinate(person, countryKey, stateKey);
  if (cityCoord) return cityCoord;

  if (stateKey) return US_STATE_CENTROIDS[stateKey];
  if (countryKey) return COUNTRY_CENTROIDS[countryKey];

  // No country given (or unrecognized) — a US state name alone is still useful.
  const fallbackStateKey = resolveUsStateKey(person.birthState);
  if (fallbackStateKey) return US_STATE_CENTROIDS[fallbackStateKey];

  return undefined;
}

// A handful of names that naive title-casing gets wrong.
const DISPLAY_NAME_OVERRIDES: Record<string, string> = {
  "cote d'ivoire": "Côte d'Ivoire",
  usa: 'United States',
};

export function titleCase(key: string): string {
  if (DISPLAY_NAME_OVERRIDES[key]) return DISPLAY_NAME_OVERRIDES[key];
  return key
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Properly-cased country names for use in a picker — United States first
 *  (most common for this app's users), then the rest alphabetically. */
export const COUNTRY_NAMES: string[] = Object.keys(COUNTRY_CENTROIDS)
  .map(titleCase)
  .sort((a, b) => {
    if (a === 'United States') return -1;
    if (b === 'United States') return 1;
    return a.localeCompare(b);
  });

/** Properly-cased US state (+ DC) names for use in a picker, sorted alphabetically. */
export const US_STATE_NAMES: string[] = Object.keys(US_STATE_CENTROIDS)
  .map(titleCase)
  .sort((a, b) => a.localeCompare(b));

/** Country name + centroid, for labeling the globe. */
export const COUNTRY_LABEL_POINTS: GeoLabel[] = Object.entries(COUNTRY_CENTROIDS).map(
  ([key, coord]) => ({ name: titleCase(key), lat: coord.lat, lon: coord.lon })
);

/** US state name + centroid, for labeling the globe. */
export const US_STATE_LABEL_POINTS: GeoLabel[] = Object.entries(US_STATE_CENTROIDS).map(
  ([key, coord]) => ({ name: titleCase(key), lat: coord.lat, lon: coord.lon })
);

export interface CityLabel extends GeoLabel {
  /** Properly-cased US state name (matches US_STATE_LABEL_POINTS' `name`),
   *  when the city is in one — used to gate the label on how much of the
   *  view that specific state currently occupies. */
  state?: string;
  /** See CityEntry.popTier — carried through so MapScreen can require more
   *  zoom for a small town's label than a state capital or major city's. */
  popTier: 0 | 1 | 2;
}

/** City/town name + coordinate, for labeling the globe once zoomed in
 *  close — MapScreen is responsible for only showing a small, non-
 *  overlapping subset of these at any one time (~4,800 points total once
 *  every US town is included, far too many to ever render at once). */
export const CITY_LABEL_POINTS: CityLabel[] = ALL_CITIES.map((city) => ({
  name: city.name,
  lat: city.lat,
  lon: city.lon,
  state: city.state ? titleCase(city.state) : undefined,
  popTier: city.popTier ?? 0,
}));
