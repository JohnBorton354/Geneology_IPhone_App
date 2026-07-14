import { CityEntry } from './cityCentroids';
import { US_TOWNS_PACKED_BASE64 } from './usTownsPacked';

// Index into this array is what each packed record's 1-byte state index
// refers to — order must match the generation script exactly.
const STATE_NAMES = [
  'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware', 'florida',
  'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky', 'louisiana', 'maine',
  'maryland', 'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska',
  'nevada', 'new hampshire', 'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio',
  'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota', 'tennessee', 'texas',
  'utah', 'vermont', 'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming', 'district of columbia',
];

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// A dependency-free base64 decoder — Hermes doesn't reliably expose a
// global `atob`, and pulling in a polyfill just for this one-time decode
// isn't worth the extra dependency.
function base64ToBytes(base64: string): Uint8Array {
  const chars = base64.replace(/=+$/, '');
  const byteLength = Math.floor((chars.length * 6) / 8);
  const bytes = new Uint8Array(byteLength);
  let byteIndex = 0;
  let buffer = 0;
  let bitsInBuffer = 0;
  for (let i = 0; i < chars.length; i++) {
    const value = BASE64_CHARS.indexOf(chars[i]);
    if (value === -1) continue;
    buffer = (buffer << 6) | value;
    bitsInBuffer += 6;
    if (bitsInBuffer >= 8) {
      bitsInBuffer -= 8;
      bytes[byteIndex++] = (buffer >> bitsInBuffer) & 0xff;
    }
  }
  return bytes;
}

// Packed layout (little-endian), generated offline from GeoNames' cities1000
// dump filtered to US populated places with population >= 10,000 (plus every
// state capital regardless of population):
//   [4 bytes] uint32 recordCount
//   [4 bytes] uint32 nameBlobLength
//   recordCount * 11-byte records:
//     [4 bytes] float32 lat
//     [4 bytes] float32 lon
//     [1 byte]  state index (low 6 bits, into STATE_NAMES) + pop tier
//               (high 2 bits — see CityEntry.popTier)
//     [2 bytes] uint16 offset into the name blob below
//   nameBlobLength bytes: every name, ASCII, NUL-terminated, concatenated
//
// A plain array of {name, state, lat, lon} objects for ~4,700 towns would
// run several hundred KB of JSON; this fixed-width binary form (decoded
// once here, at import time) holds the same data in under 100KB. The state
// index only needs 51 of a byte's 256 values, so the population tier rides
// along in the same byte's unused high bits for free instead of needing its
// own 12th byte per record.
function decodeTowns(): CityEntry[] {
  const bytes = base64ToBytes(US_TOWNS_PACKED_BASE64);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const recordCount = view.getUint32(0, true);
  const nameBlobLength = view.getUint32(4, true);
  const recordsStart = 8;
  const recordSize = 11;
  const nameBlobStart = recordsStart + recordCount * recordSize;
  const towns: CityEntry[] = new Array(recordCount);
  for (let i = 0; i < recordCount; i++) {
    const base = recordsStart + i * recordSize;
    const lat = view.getFloat32(base, true);
    const lon = view.getFloat32(base + 4, true);
    const packed = view.getUint8(base + 8);
    const stateIndex = packed & 0x3f;
    const popTier = ((packed >> 6) & 0x3) as 0 | 1 | 2;
    const nameOffset = view.getUint16(base + 9, true);
    let end = nameOffset;
    while (bytes[nameBlobStart + end] !== 0) end++;
    let name = '';
    for (let j = nameBlobStart + nameOffset; j < nameBlobStart + end; j++) name += String.fromCharCode(bytes[j]);
    towns[i] = { name, state: STATE_NAMES[stateIndex], country: 'united states', lat, lon, popTier };
  }
  return towns;
}

/** Every US town/city with population >= 10,000, decoded once from the
 *  packed binary blob above. */
export const US_TOWNS: CityEntry[] = decodeTowns();

/** A handful of well-known places typed the way people actually write them,
 *  where the GeoNames source name wouldn't match (e.g. it only lists the
 *  combined census-designated-place name). Looked up alongside US_TOWNS,
 *  never replacing it. */
export const US_TOWN_ALIASES: CityEntry[] = [
  { name: 'Moorestown', state: 'new jersey', country: 'united states', lat: 39.9687, lon: -74.9485, popTier: 2 },
];
