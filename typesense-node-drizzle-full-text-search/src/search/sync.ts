import { db } from '../config/database';
import { books, type Book } from '../db/schema';
import { typesenseClient } from './client';
import { BOOKS_COLLECTION_NAME } from './collections';
import { and, gt, or } from 'drizzle-orm';

export let lastSyncTime: Date = new Date(0);

const BATCH_SIZE = 1000;

export const mapBookToTypesense = (b: Book) => ({
  id: b.id.toString(),
  title: b.title,
  authors: (Array.isArray(b.authors) ? b.authors : [b.authors]) as string[],
  publication_year: b.publicationYear || 0,
  average_rating: b.averageRating ? Number(b.averageRating) : 0,
  image_url: b.imageUrl || '',
  ratings_count: b.ratingsCount || 0,
});

export function runFullSync() {
  return syncBooks();
}

export function runIncrementalSync() {
  return syncBooks(lastSyncTime);
}

async function syncBooks(since?: Date) {
  const startedAt = new Date();
  const label = since ? 'Incremental sync' : 'Full sync';
  console.log(since ? `Running incremental sync since ${since.toISOString()}...` : 'Running full sync...');

  const collection = typesenseClient.collections(BOOKS_COLLECTION_NAME);
  let lastId = 0;
  let totalProcessed = 0;
  let importFailed = false;

  const changes = since
    ? or(gt(books.updatedAt, since), gt(books.deletedAt, since))
    : undefined;

  while (true) {
    const page = await db.select()
      .from(books)
      .where(and(gt(books.id, lastId), changes))
      .orderBy(books.id)
      .limit(BATCH_SIZE);
    if (page.length === 0) break;

    const documents = page.filter(b => !b.deletedAt).map(mapBookToTypesense);
    if (documents.length > 0) {
      try {
        const results = await collection.documents().import(documents, { action: 'upsert' });
        if (results.length !== documents.length || results.some(result => !result.success)) {
          throw new Error('Incomplete or rejected import');
        }
      } catch (error) {
        // Keep processing later pages and deletes, but retry this window next time.
        importFailed = true;
        const results = (error as { importResults?: { success: boolean }[] } | null)?.importResults;
        const ids = documents.filter((_, i) => !results?.[i]?.success).map(doc => doc.id);
        console.error('Import failed for book IDs', ids, error instanceof Error ? error.message : error);
      }
    }

    const deletedIds = page.filter(b => b.deletedAt).map(b => b.id);
    if (deletedIds.length > 0) {
      await collection.documents().delete({
        filter_by: `id:=[${deletedIds.join(',')}]`,
      });
    }

    lastId = page[page.length - 1].id;
    totalProcessed += page.length;
    console.log(`${label}: Processed ${totalProcessed} books.`);
  }

  if (importFailed) throw new Error('Book import failed. Keeping the previous sync time.');

  // Only advance after all pages succeed. Pick up concurrent writes on the next run.
  lastSyncTime = startedAt;
  console.log(`${label} completed.`);
}
