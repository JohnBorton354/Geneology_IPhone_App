import { Gender, Person } from '../types/person';
import { makeId } from '../storage/peopleStore';

// Columns that round-trip on import. Order defines the export column order.
const DATA_COLUMNS = [
  'id',
  'firstName',
  'middleName',
  'lastName',
  'maidenName',
  'gender',
  'birthDate',
  'birthCity',
  'birthState',
  'birthCountry',
  'deathDate',
  'notes',
  'fatherId',
  'motherId',
  'spouseId',
] as const;

// Appended for readability when opened in a spreadsheet; ignored on import
// since the *Id columns above are the source of truth for relationships.
const READONLY_COLUMNS = ['fatherName', 'motherName', 'spouseName'] as const;

function csvField(value: string | undefined): string {
  const v = value ?? '';
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function displayName(p?: Person): string {
  if (!p) return '';
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
}

export function peopleToCsv(people: Person[]): string {
  const byId = new Map(people.map((p) => [p.id, p]));
  const header = [...DATA_COLUMNS, ...READONLY_COLUMNS];
  const lines = [header.join(',')];

  for (const p of people) {
    const values: string[] = [
      p.id,
      p.firstName,
      p.middleName ?? '',
      p.lastName,
      p.maidenName ?? '',
      p.gender,
      p.birthDate ?? '',
      p.birthCity ?? '',
      p.birthState ?? '',
      p.birthCountry ?? '',
      p.deathDate ?? '',
      p.notes ?? '',
      p.fatherId ?? '',
      p.motherId ?? '',
      p.spouseId ?? '',
      displayName(p.fatherId ? byId.get(p.fatherId) : undefined),
      displayName(p.motherId ? byId.get(p.motherId) : undefined),
      displayName(p.spouseId ? byId.get(p.spouseId) : undefined),
    ];
    lines.push(values.map(csvField).join(','));
  }

  return lines.join('\r\n');
}

/** Minimal RFC4180-style parser: handles quoted fields containing commas,
 *  quotes (doubled), and embedded newlines. */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r') {
      // skip, \n (or end of input) handles the row break
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

function toGender(raw: string): Gender {
  return raw === 'male' || raw === 'female' ? raw : 'unspecified';
}

export function csvToPeople(text: string): Person[] {
  const rows = parseCsvRows(text);
  if (rows.length === 0) return [];

  const header = rows[0].map((h) => h.trim());
  const columnIndex = new Map(header.map((name, i) => [name, i]));
  const get = (row: string[], column: string) => {
    const i = columnIndex.get(column);
    return i === undefined ? '' : (row[i] ?? '').trim();
  };

  return rows.slice(1).map((row) => {
    const firstName = get(row, 'firstName');
    const lastName = get(row, 'lastName');
    if (!firstName || !lastName) {
      throw new Error('Each row needs at least a firstName and lastName column filled in.');
    }

    const person: Person = {
      id: get(row, 'id') || makeId(),
      firstName,
      middleName: get(row, 'middleName') || undefined,
      lastName,
      maidenName: get(row, 'maidenName') || undefined,
      gender: toGender(get(row, 'gender')),
      birthDate: get(row, 'birthDate') || undefined,
      birthCity: get(row, 'birthCity') || undefined,
      birthState: get(row, 'birthState') || undefined,
      birthCountry: get(row, 'birthCountry') || undefined,
      deathDate: get(row, 'deathDate') || undefined,
      notes: get(row, 'notes') || undefined,
      fatherId: get(row, 'fatherId') || undefined,
      motherId: get(row, 'motherId') || undefined,
      spouseId: get(row, 'spouseId') || undefined,
    };
    return person;
  });
}
