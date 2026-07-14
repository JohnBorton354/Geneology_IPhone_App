import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import * as MailComposer from 'expo-mail-composer';
import { Person } from '../types/person';
import { FamilyTree } from '../types/forest';
import { ForestState } from '../storage/forestStore';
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

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function shareOrDownload(content: string, filename: string, mimeType: string): Promise<void> {
  if (Platform.OS === 'web') {
    downloadBlob(new Blob([content], { type: mimeType }), filename);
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
    downloadBlob(base64ToBlob(base64Png, 'image/png'), filename);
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

/** Composes one email with every given file already attached (native), so
 *  sending several related exports to someone — an image plus a text
 *  report, say — is one action instead of one share-sheet round-trip per
 *  file. Falls back to sharing each file one at a time (still every file,
 *  just more taps) when there's no mail account configured, and to
 *  separate downloads on web, where there's no native mail composer at
 *  all. */
async function shareFiles(fileUris: string[], dialogTitle: string, subject: string, body: string): Promise<void> {
  if (await MailComposer.isAvailableAsync()) {
    await MailComposer.composeAsync({ subject, body, attachments: fileUris });
    return;
  }
  if (await Sharing.isAvailableAsync()) {
    for (const uri of fileUris) {
      await Sharing.shareAsync(uri, { dialogTitle });
    }
  } else {
    throw new Error(`Sharing is not available. Files saved to ${fileUris.join(', ')}`);
  }
}

/** Shares (native) or downloads (web) a birthplace-globe snapshot together
 *  with a plain-text report describing each shown person's birthplace and
 *  where their children were born — expo-sharing can only hand off one
 *  file per call, so unlike the single-file `exportImage`, this needs its
 *  own multi-file path (see `shareFiles`). */
export async function exportGlobeShare(base64Png: string, reportText: string, filenameHint = 'birthplaces'): Promise<void> {
  const stamp = new Date().toISOString().slice(0, 10);
  const imageFilename = `${filenameHint}-${stamp}.png`;
  const reportFilename = `${filenameHint}-movement-${stamp}.txt`;

  if (Platform.OS === 'web') {
    downloadBlob(base64ToBlob(base64Png, 'image/png'), imageFilename);
    downloadBlob(new Blob([reportText], { type: 'text/plain' }), reportFilename);
    return;
  }

  const imageUri = FileSystem.cacheDirectory + imageFilename;
  await FileSystem.writeAsStringAsync(imageUri, base64Png, { encoding: FileSystem.EncodingType.Base64 });
  const reportUri = FileSystem.cacheDirectory + reportFilename;
  await FileSystem.writeAsStringAsync(reportUri, reportText, { encoding: FileSystem.EncodingType.UTF8 });

  await shareFiles(
    [imageUri, reportUri],
    'Share Birthplaces',
    'Birthplaces',
    'Attached: a snapshot of the birthplace globe, and a text report describing each person\'s birthplace and where their children were born.'
  );
}

export interface FamilyPackageFiles {
  peopleJson: string;
  treePngBase64?: string;
  globePngBase64?: string;
  movementReport?: string;
}

/** Emails (native) or downloads (web) the full "send this to someone else"
 *  bundle in one go: the JSON data export, a tree snapshot, a birthplaces
 *  globe snapshot, and the movement report — whichever of the last three
 *  the caller actually has (a tree with no resolvable birthplaces, for
 *  instance, has no globe image or report to include). */
export async function emailFamilyPackage(pkg: FamilyPackageFiles): Promise<void> {
  const stamp = new Date().toISOString().slice(0, 10);

  if (Platform.OS === 'web') {
    downloadBlob(new Blob([pkg.peopleJson], { type: 'application/json' }), `genealogy-export-${stamp}.json`);
    if (pkg.treePngBase64) downloadBlob(base64ToBlob(pkg.treePngBase64, 'image/png'), `family-tree-${stamp}.png`);
    if (pkg.globePngBase64) downloadBlob(base64ToBlob(pkg.globePngBase64, 'image/png'), `birthplaces-${stamp}.png`);
    if (pkg.movementReport) {
      downloadBlob(new Blob([pkg.movementReport], { type: 'text/plain' }), `birthplaces-movement-${stamp}.txt`);
    }
    return;
  }

  const attachments: string[] = [];

  const jsonUri = FileSystem.cacheDirectory + `genealogy-export-${stamp}.json`;
  await FileSystem.writeAsStringAsync(jsonUri, pkg.peopleJson, { encoding: FileSystem.EncodingType.UTF8 });
  attachments.push(jsonUri);

  if (pkg.treePngBase64) {
    const uri = FileSystem.cacheDirectory + `family-tree-${stamp}.png`;
    await FileSystem.writeAsStringAsync(uri, pkg.treePngBase64, { encoding: FileSystem.EncodingType.Base64 });
    attachments.push(uri);
  }
  if (pkg.globePngBase64) {
    const uri = FileSystem.cacheDirectory + `birthplaces-${stamp}.png`;
    await FileSystem.writeAsStringAsync(uri, pkg.globePngBase64, { encoding: FileSystem.EncodingType.Base64 });
    attachments.push(uri);
  }
  if (pkg.movementReport) {
    const uri = FileSystem.cacheDirectory + `birthplaces-movement-${stamp}.txt`;
    await FileSystem.writeAsStringAsync(uri, pkg.movementReport, { encoding: FileSystem.EncodingType.UTF8 });
    attachments.push(uri);
  }

  await shareFiles(
    attachments,
    'Share Family Tree',
    'Family Tree',
    `Attached: the family data (JSON, reopen with "Import from File")${pkg.treePngBase64 ? ', a family tree image' : ''}${pkg.globePngBase64 ? ', a birthplaces globe image' : ''}${pkg.movementReport ? ', and a movement report' : ''}.`
  );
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

function isFamilyTree(value: unknown): value is FamilyTree {
  if (!value || typeof value !== 'object') return false;
  const t = value as Record<string, unknown>;
  return (
    typeof t.id === 'string' &&
    typeof t.name === 'string' &&
    Array.isArray(t.people) &&
    t.people.every(isPerson)
  );
}

function parseForestBackup(raw: string): ForestState {
  const data = JSON.parse(raw);
  if (
    !data ||
    typeof data !== 'object' ||
    !Array.isArray(data.trees) ||
    !data.trees.every(isFamilyTree) ||
    !Array.isArray(data.selectedTreeIds)
  ) {
    throw new Error('This file does not look like a Genealogy backup.');
  }
  return data as ForestState;
}

/** Backs up literally everything — every tree, every person in each, and
 *  (since they're stored inline on the person record) every photo — to one
 *  JSON file. The same shape this app persists to its own storage, so a
 *  restore is a straight replace with no merging/remapping needed. */
export async function exportForestBackup(state: ForestState): Promise<void> {
  const stamp = new Date().toISOString().slice(0, 10);
  const content = JSON.stringify(state, null, 2);
  await shareOrDownload(content, `genealogy-backup-${stamp}.json`, MIME_TYPES.json);
}

export interface PickedForestBackup {
  name: string;
  state: ForestState;
}

/** Opens the file picker for a previously exported backup and returns its
 *  parsed, validated contents, or null if the user canceled. */
export async function pickForestBackup(): Promise<PickedForestBackup | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [MIME_TYPES.json],
    copyToCacheDirectory: true,
  });
  if (result.canceled || result.assets.length === 0) return null;

  const asset = result.assets[0];
  const response = await fetch(asset.uri);
  const raw = await response.text();
  const state = parseForestBackup(raw);
  return { name: asset.name, state };
}
