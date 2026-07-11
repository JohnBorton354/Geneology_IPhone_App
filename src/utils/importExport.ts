import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { Person } from '../types/person';
import { makeId } from '../storage/peopleStore';
import { peopleToCsv, csvToPeople } from './csv';

export type ExportFormat = 'json' | 'csv';

const MIME_TYPES: Record<ExportFormat, string> = {
  json: 'application/json',
  csv: 'text/csv',
};

function exportFileName(format: ExportFormat) {
  const stamp = new Date().toISOString().slice(0, 10);
  return `genealogy-export-${stamp}.${format}`;
}

async function shareOrDownload(content: string, filename: string, mimeType: string): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  const fileUri = FileSystem.cacheDirectory + filename;
  await FileSystem.writeAsStringAsync(fileUri, content, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(fileUri, { mimeType, dialogTitle: 'Export Family Tree' });
  } else {
    throw new Error(`Sharing is not available. File saved to ${fileUri}`);
  }
}

export async function exportPeople(people: Person[], format: ExportFormat): Promise<void> {
  const content = format === 'csv' ? peopleToCsv(people) : JSON.stringify(people, null, 2);
  await shareOrDownload(content, exportFileName(format), MIME_TYPES[format]);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const byteChars = atob(base64);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) byteNumbers[i] = byteChars.charCodeAt(i);
  return new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
}

/** Shares (native) or downloads (web) a PNG given as raw base64 data (no
 *  "data:image/png;base64," prefix — matching what react-native-svg's
 *  `Svg.toDataURL` callback returns on both platforms). */
export async function exportImage(base64Png: string, filenameHint = 'family-tree'): Promise<void> {
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `${filenameHint}-${stamp}.png`;

  if (Platform.OS === 'web') {
    const blob = base64ToBlob(base64Png, 'image/png');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  const fileUri = FileSystem.cacheDirectory + filename;
  await FileSystem.writeAsStringAsync(fileUri, base64Png, {
    encoding: FileSystem.EncodingType.Base64,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(fileUri, { mimeType: 'image/png', dialogTitle: 'Share Family Tree Image' });
  } else {
    throw new Error(`Sharing is not available. File saved to ${fileUri}`);
  }
}

function isPerson(value: unknown): value is Person {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return typeof p.id === 'string' && typeof p.firstName === 'string' && typeof p.lastName === 'string';
}

export function parsePeopleJson(raw: string): Person[] {
  const data = JSON.parse(raw);
  if (!Array.isArray(data) || !data.every(isPerson)) {
    throw new Error('This file does not contain valid family tree data.');
  }
  return data as Person[];
}

/** Regenerates ids for an imported batch and remaps relationship links within
 *  that same batch, so importing never collides with existing records. Links
 *  to people outside the imported batch are dropped. */
export function remapImportedIds(people: Person[]): Person[] {
  const idMap = new Map(people.map((p) => [p.id, makeId()]));
  return people.map((p) => ({
    ...p,
    id: idMap.get(p.id)!,
    fatherId: p.fatherId ? idMap.get(p.fatherId) : undefined,
    motherId: p.motherId ? idMap.get(p.motherId) : undefined,
    spouseId: p.spouseId ? idMap.get(p.spouseId) : undefined,
  }));
}

export interface PickedFile {
  name: string;
  people: Person[];
}

/** Opens the file picker (Files app on iPhone, or the OS file dialog on web),
 *  parses JSON or CSV based on the file extension, and returns the parsed
 *  contents, or null if the user canceled. */
export async function pickPeopleFile(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [MIME_TYPES.json, MIME_TYPES.csv, 'text/comma-separated-values'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || result.assets.length === 0) return null;

  const asset = result.assets[0];
  const response = await fetch(asset.uri);
  const raw = await response.text();
  const isCsv = asset.name.toLowerCase().endsWith('.csv') || !!asset.mimeType?.includes('csv');
  const people = isCsv ? csvToPeople(raw) : parsePeopleJson(raw);
  return { name: asset.name, people };
}
