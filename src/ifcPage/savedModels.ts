import type { BCFTopic } from '@ifc-lite/bcf';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { PropertyEdit, ReadAnswer } from './worker';

const DATABASE_NAME = 'viewtopia-ifc-page';
const DATABASE_VERSION = 1;
export const READ_ANSWER_VERSION = 2;

export interface SavedModel {
  key: string;
  name: string;
  bytes: number;
  savedAt: number;
  edits: PropertyEdit[];
}

interface SavedContents {
  original: File;
  answer: ReadAnswer;
  answerVersion: number;
}

interface IfcPageDatabase extends DBSchema {
  models: { key: string; value: SavedModel };
  contents: { key: string; value: SavedContents };
}

let opened: Promise<IDBPDatabase<IfcPageDatabase>> | null = null;

function database(): Promise<IDBPDatabase<IfcPageDatabase>> {
  opened ??= openDB<IfcPageDatabase>(DATABASE_NAME, DATABASE_VERSION, {
    upgrade(created) {
      created.createObjectStore('models', { keyPath: 'key' });
      created.createObjectStore('contents');
    },
  });
  return opened;
}

export function savedKeyOf(file: File): string {
  return `${file.name} ${file.size} ${file.lastModified}`;
}

export async function listSavedModels(): Promise<SavedModel[]> {
  const models = await (await database()).getAll('models');
  return models.sort((first, second) => second.savedAt - first.savedAt);
}

export async function saveModel(file: File, answer: ReadAnswer, edits: PropertyEdit[]): Promise<void> {
  const key = savedKeyOf(file);
  const transaction = (await database()).transaction(['models', 'contents'], 'readwrite');
  try {
    await Promise.all([
      transaction
        .objectStore('models')
        .put({ key, name: file.name, bytes: file.size, savedAt: Date.now(), edits }),
      transaction
        .objectStore('contents')
        .put({ original: file, answer, answerVersion: READ_ANSWER_VERSION }, key),
      transaction.done,
    ]);
  } catch (failure) {
    // a put that chromium refuses fails with AbortError, and only the transaction has the reason
    throw transaction.error ?? failure;
  }
}

export async function saveEdits(key: string, edits: PropertyEdit[]): Promise<void> {
  const transaction = (await database()).transaction('models', 'readwrite');
  const saved = await transaction.store.get(key);
  if (saved) await transaction.store.put({ ...saved, edits, savedAt: Date.now() });
  await transaction.done;
}

export async function loadSavedModel(key: string): Promise<(SavedContents & { edits: PropertyEdit[] }) | null> {
  const transaction = (await database()).transaction(['models', 'contents']);
  const [model, contents] = await Promise.all([
    transaction.objectStore('models').get(key),
    transaction.objectStore('contents').get(key),
  ]);
  return model && contents ? { ...contents, edits: model.edits } : null;
}

interface IssueDatabase extends DBSchema {
  issues: { key: string; value: BCFTopic[] };
}

let openedIssues: Promise<IDBPDatabase<IssueDatabase>> | null = null;

function issueDatabase(): Promise<IDBPDatabase<IssueDatabase>> {
  // browsers block a new database version while another tab has the old one open
  openedIssues ??= openDB<IssueDatabase>('viewtopia-ifc-issues', 1, {
    upgrade(created) {
      created.createObjectStore('issues');
    },
  });
  return openedIssues;
}

export async function saveIssues(key: string, issues: BCFTopic[]): Promise<void> {
  await (await issueDatabase()).put('issues', issues, key);
}

export async function loadIssues(key: string): Promise<BCFTopic[]> {
  return (await (await issueDatabase()).get('issues', key)) ?? [];
}

export async function deleteSavedModel(key: string): Promise<void> {
  const transaction = (await database()).transaction(['models', 'contents'], 'readwrite');
  await Promise.all([
    transaction.objectStore('models').delete(key),
    transaction.objectStore('contents').delete(key),
    transaction.done,
  ]);
  await (await issueDatabase()).delete('issues', key);
}
