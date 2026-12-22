import { Op } from 'sequelize';
import { Book } from '../models/Book';
import { typesenseClient } from './client';
import { BOOKS_COLLECTION_NAME } from './collections';

export let lastSyncTime = new Date(0);
const BATCH_SIZE = 1000;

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

  const changes = since ? {
    [Op.or]: [
      { updated_at: { [Op.gt]: since } },
      { deleted_at: { [Op.gt]: since } },
    ],
  } : {};

  const collection = typesenseClient.collections(BOOKS_COLLECTION_NAME);
  let lastId = 0;
  let totalProcessed = 0;

  while (true) {
    const books = await Book.findAll({
      where: { id: { [Op.gt]: lastId }, ...changes },
      limit: BATCH_SIZE,
      order: [['id', 'ASC']],
      paranoid: false, // Include soft-deleted books so we can remove them from Typesense.
    });
    if (books.length === 0) break;

    const documents = books.filter(b => !b.deleted_at).map(b => ({
      id: b.id.toString(),
      title: b.title,
      authors: b.authors,
      publication_year: b.publication_year || 0,
      average_rating: b.average_rating || 0.0,
      image_url: b.image_url || '',
      ratings_count: b.ratings_count || 0,
    }));

    if (documents.length > 0) {
      await collection.documents().import(documents, { action: 'upsert' });
    }

    for (const book of books) {
      if (!book.deleted_at) continue;
      try {
        await collection.documents(book.id.toString()).delete();
      } catch (err) {
        // A real-time delete may have already removed this book.
        if ((err as { httpStatus?: number }).httpStatus !== 404) throw err;
      }
    }

    lastId = books[books.length - 1].id;
    totalProcessed += books.length;
    console.log(`${label}: Processed ${totalProcessed} books.`);
  }

  // Only advance after all pages succeed. Pick up concurrent writes on the next run.
  lastSyncTime = startedAt;
  console.log(`${label} completed.`);
}
