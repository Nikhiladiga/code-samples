import { env } from '../config/env.ts';
import {
  type Book,
  dbNow,
  fetchActiveBooksAfterId,
  fetchBooksDeletedSince,
  fetchBooksUpdatedSince,
} from '../db/books.ts';
import { typesenseClient } from './client.ts';
import { BOOKS_COLLECTION_NAME, getCollectionDocumentCount } from './collections.ts';

export interface BookDocument {
  id: string;
  title: string;
  authors: string[];
  publication_year: number;
  average_rating: number;
  image_url: string;
  ratings_count: number;
}

export interface SyncResult {
  startedAt: Date;
  upserted: number;
  deleted: number;
  failed: boolean;
}

const BATCH_SIZE = env.SYNC_BATCH_SIZE;
const EPOCH = new Date(0);

let lastSyncTime: Date = EPOCH;

export function getLastSyncTime(): Date {
  return lastSyncTime;
}

export function mapBookToDocument(book: Book): BookDocument {
  return {
    id: String(book.id),
    title: book.title,
    authors: book.authors ?? [],
    publication_year: book.publication_year ?? 0,
    average_rating: book.average_rating === null ? 0 : Number(book.average_rating),
    image_url: book.image_url ?? '',
    ratings_count: book.ratings_count ?? 0,
  };
}

export async function upsertBookDocument(book: Book): Promise<void> {
  await typesenseClient
    .collections<BookDocument>(BOOKS_COLLECTION_NAME)
    .documents()
    .upsert(mapBookToDocument(book));
}

export async function deleteBookDocument(id: number): Promise<void> {
  try {
    await typesenseClient.collections(BOOKS_COLLECTION_NAME).documents(String(id)).delete();
  } catch (error) {
    if ((error as { httpStatus?: number }).httpStatus === 404) return;
    throw error;
  }
}

async function importBatch(documents: BookDocument[]): Promise<number> {
  const results = await typesenseClient
    .collections<BookDocument>(BOOKS_COLLECTION_NAME)
    .documents()
    .import(documents, { action: 'upsert', throwOnFail: false });

  if (results.length !== documents.length) throw new Error('Incomplete Typesense import response');
  let imported = 0;
  for (const [i, result] of results.entries()) {
    if (result.success) imported++;
    else console.error('Import rejected book', documents[i].id, result.error);
  }
  return imported;
}

export function runFullSync(): Promise<SyncResult> {
  return syncBooks();
}

export function runIncrementalSync(): Promise<SyncResult> {
  return syncBooks(lastSyncTime);
}

async function syncBooks(since?: Date): Promise<SyncResult> {
  const startedAt = await dbNow();
  if (since) {
    console.log(`Incremental sync started for changes after ${since.toISOString()}`);
  } else {
    console.log(`Full sync started, stamped ${startedAt.toISOString()}`);
  }

  let upserted = 0;
  let deleted = 0;
  let failed = false;
  try {
    let lastId = 0;
    while (true) {
      const batch = since
        ? await fetchBooksUpdatedSince(since, lastId, BATCH_SIZE)
        : await fetchActiveBooksAfterId(lastId, BATCH_SIZE);
      if (batch.length === 0) break;

      try {
        const imported = await importBatch(batch.map(mapBookToDocument));
        upserted += imported;
        if (imported !== batch.length) failed = true;
      } catch (error) {
        failed = true;
        console.error('Import failed for batch starting at book', batch[0].id, error);
      }
      lastId = batch[batch.length - 1].id;
      if (!since) console.log(`Full sync: ${upserted} books indexed so far.`);
    }

    // A full sync must also remove books that were soft-deleted in PostgreSQL.
    let lastDeleteId = 0;
    while (true) {
      const batch = await fetchBooksDeletedSince(since ?? EPOCH, lastDeleteId, BATCH_SIZE);
      if (batch.length === 0) break;

      const ids = batch.map((row) => row.id);
      const result = await typesenseClient.collections(BOOKS_COLLECTION_NAME).documents().delete({
        filter_by: `id:=[${ids.join(',')}]`,
      });
      deleted += result.num_deleted;
      lastDeleteId = batch[batch.length - 1].id;
    }
  } catch (error) {
    console.error('Sync failed. Keeping the previous sync time for the next retry.', error);
    return { startedAt, upserted, deleted, failed: true };
  }

  if (failed) return { startedAt, upserted, deleted, failed };
  lastSyncTime = startedAt;
  if (since) {
    console.log(`Incremental sync completed: ${upserted} upserted, ${deleted} deleted.`);
  } else {
    console.log(`Full sync completed: ${upserted} books indexed.`);
  }
  return { startedAt, upserted, deleted, failed: false };
}

export async function determineAndRunStartupSync(): Promise<void> {
  const documentCount = await getCollectionDocumentCount();

  if (documentCount === 0) {
    console.log('Typesense collection is empty — running a full sync.');
    await runFullSync();
    return;
  }

  console.log(`Typesense collection holds ${documentCount} documents — catching up from epoch.`);
  lastSyncTime = EPOCH;
  await runIncrementalSync();
}
