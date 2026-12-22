import { prisma } from '../config/database';
import { typesenseClient } from './client';
import { BOOKS_COLLECTION_NAME } from './collections';
import type { Book } from '@prisma/client';

export let lastSyncTime: Date = new Date(0);

const BATCH_SIZE = 1000;

const mapBookToTypesense = (b: Book) => ({
  id: b.id.toString(),
  title: b.title,
  authors: (Array.isArray(b.authors) ? b.authors : [b.authors]) as string[],
  publication_year: b.publication_year || 0,
  average_rating: b.average_rating ? Number(b.average_rating) : 0,
  image_url: b.image_url || '',
  ratings_count: b.ratings_count || 0,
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

  while (true) {
    const books = await prisma.book.findMany({
      where: {
        id: { gt: lastId },
        OR: since ? [
          { updated_at: { gt: since } },
          { deleted_at: { gt: since } },
        ] : undefined,
      },
      take: BATCH_SIZE,
      orderBy: { id: 'asc' },
    });
    if (books.length === 0) break;

    const documents = books.filter(b => !b.deleted_at).map(mapBookToTypesense);
    if (documents.length > 0) {
      await collection.documents().import(documents, { action: 'upsert' });
    }

    const deletedIds = books.filter(b => b.deleted_at).map(b => b.id);
    if (deletedIds.length > 0) {
      await collection.documents().delete({
        filter_by: `id:=[${deletedIds.join(',')}]`,
      });
    }

    lastId = books[books.length - 1].id;
    totalProcessed += books.length;
    console.log(`${label}: Processed ${totalProcessed} books.`);
  }

  // Only advance after all pages succeed. Pick up concurrent writes on the next run.
  lastSyncTime = startedAt;
  console.log(`${label} completed.`);
}
