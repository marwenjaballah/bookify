import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { BookDocument, ConversionJob, TypographyPreset } from '@/types/book';
import { BUILT_IN_PRESETS } from './presets';

interface BookifyDB extends DBSchema {
  books: {
    key: string;
    value: BookDocument;
    indexes: { 'by-updated': number };
  };
  presets: {
    key: string;
    value: TypographyPreset;
  };
  settings: {
    key: string;
    value: { key: string; value: string };
  };
  jobs: {
    key: string;
    value: ConversionJob;
  };
}

const DB_NAME = 'bookify-local-db';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<BookifyDB>> | null = null;

function getDb(): Promise<IDBPDatabase<BookifyDB>> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('IndexedDB is only available in the browser.'));
  }
  if (!dbPromise) {
    dbPromise = openDB<BookifyDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('books')) {
          const bookStore = db.createObjectStore('books', { keyPath: 'id' });
          bookStore.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('presets')) {
          const presetStore = db.createObjectStore('presets', { keyPath: 'id' });
          for (const preset of BUILT_IN_PRESETS) {
            presetStore.put(preset);
          }
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('jobs')) {
          db.createObjectStore('jobs', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveBook(book: BookDocument): Promise<void> {
  const db = await getDb();
  await db.put('books', {
    ...book,
    updatedAt: Date.now(),
  });
}

export async function getBook(id: string): Promise<BookDocument | undefined> {
  const db = await getDb();
  return db.get('books', id);
}

export async function listBooks(): Promise<BookDocument[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex('books', 'by-updated');
  return all.reverse();
}

export async function deleteBook(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('books', id);
}

export async function updateBookPreset(id: string, presetId: string): Promise<BookDocument | undefined> {
  const db = await getDb();
  const existing = await db.get('books', id);
  if (!existing) return undefined;
  const updated: BookDocument = {
    ...existing,
    presetId,
    updatedAt: Date.now(),
  };
  await db.put('books', updated);
  return updated;
}

export async function updateBookReadingProgress(
  id: string,
  currentReaderPage: number,
  readingProgress: number
): Promise<BookDocument | undefined> {
  const db = await getDb();
  const existing = await db.get('books', id);
  if (!existing) return undefined;
  const updated: BookDocument = {
    ...existing,
    currentReaderPage,
    readingProgress,
    updatedAt: Date.now(),
  };
  await db.put('books', updated);
  return updated;
}

export async function listPresets(): Promise<TypographyPreset[]> {
  const db = await getDb();
  const stored = await db.getAll('presets');
  if (stored.length === 0) {
    for (const preset of BUILT_IN_PRESETS) {
      await db.put('presets', preset);
    }
    return BUILT_IN_PRESETS;
  }
  return stored;
}

export async function savePreset(preset: TypographyPreset): Promise<void> {
  const db = await getDb();
  await db.put('presets', preset);
}

export async function getSetting(key: string): Promise<string | undefined> {
  const db = await getDb();
  const row = await db.get('settings', key);
  return row?.value;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.put('settings', { key, value });
}

export async function getStorageEstimate(): Promise<{ usageBytes: number; quotaBytes: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null;
  }
  const estimate = await navigator.storage.estimate();
  return {
    usageBytes: estimate.usage ?? 0,
    quotaBytes: estimate.quota ?? 0,
  };
}

export async function saveConversionJob(job: ConversionJob): Promise<void> {
  const db = await getDb();
  await db.put('jobs', { ...job, updatedAt: Date.now() });
}

export async function listConversionJobs(): Promise<ConversionJob[]> {
  const db = await getDb();
  return db.getAll('jobs');
}

export async function deleteConversionJob(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('jobs', id);
}
