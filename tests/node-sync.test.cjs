// Run from any of the three compiled Node book samples with node --test ../tests/node-sync.test.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const app = createRequire(path.resolve('dist/server.js'));

// Replace only the database and Typesense boundaries. Exercise the actual routes and worker logic.
function stub(name, exports) {
  const filename = app.resolve(name);
  require.cache[filename] = { filename, loaded: true, exports };
}

const isDrizzle = require('node:fs').existsSync('dist/db/schema.js');
if (isDrizzle) {
  test('Drizzle stores sync timestamps as instants across database time zones', () => {
    const { books } = app('./db/schema');
    for (const column of [books.createdAt, books.updatedAt, books.deletedAt]) {
      assert.equal(column.getSQLType(), 'timestamp with time zone');
    }
  });
}

const pages = [];
const read = async () => {
  assert.ok(pages.length, 'unexpected page requested');
  return pages.shift();
};
const query = { from: () => query, where: () => query, orderBy: () => query, limit: read };
stub('./config/database', { prisma: { book: { findMany: read } }, db: { select: () => query } });
if (require('node:fs').existsSync('dist/models/Book.js')) {
  stub('./models/Book', { Book: { findAll: read } });
}
const documents = {};
stub('./search/client', { typesenseClient: { collections: () => ({ documents: () => documents }) } });
stub('./search/collections', { BOOKS_COLLECTION_NAME: 'books' });
const sync = app('./search/sync');

test('a rejected import leaves the checkpoint intact but allows deletes and later pages', async () => {
  const first = { id: 1, title: 'First', authors: 'Solo' };
  const deleted = { id: 2, deletedAt: new Date(), deleted_at: new Date() };
  const last = { id: 3, title: 'Last', authors: ['Ann'] };
  const imported = [];
  const removed = [];
  let reject = true;
  documents.import = async ([doc]) => {
    imported.push(doc);
    if (reject && doc.id === '1') throw new Error('Invalid document');
    return [{ success: true }];
  };
  documents.delete = async params => removed.push(params.filter_by);
  const before = sync.lastSyncTime;
  pages.push([first, deleted], [last], []);
  await assert.rejects(sync.runFullSync());
  assert.equal(sync.lastSyncTime, before);
  assert.deepEqual(imported.map(doc => doc.id), ['1', '3']);
  assert.deepEqual(imported[0].authors, ['Solo']);
  assert.deepEqual(removed, ['id:=[2]']);

  reject = false;
  pages.push([first, deleted], [last], []);
  await sync.runIncrementalSync();
  assert.ok(sync.lastSyncTime > before);
  assert.equal(pages.length, 0);
});

test('startup and committed deletes tolerate a Typesense outage', async t => {
  let deleted = false;
  const remove = async () => { deleted = true; };
  const book = { id: 4, deletedAt: null, destroy: remove };
  const { db, prisma } = app('./config/database');
  prisma.$connect = async () => {};
  prisma.book.findUnique = async () => book;
  prisma.book.update = remove;
  db.update = () => ({ set: () => ({ where: remove }) });
  app('./config/database').sequelize = { authenticate: async () => {}, sync: async () => {} };
  if (require('node:fs').existsSync('dist/models/Book.js')) {
    app('./models/Book').Book.findByPk = async () => book;
  }
  documents.import = documents.delete = async () => { throw new Error('Unavailable'); };
  pages.push([{ id: 4, authors: ['Ann'] }], []);
  app('./search/collections').initializeTypesense = async () => {};
  stub('./config/env', { env: { PORT: 0 } });
  let workerStarted = false;
  stub('./search/worker', { startBackgroundSyncWorker: () => { workerStarted = true; } });
  const express = app('express');
  const { promise, resolve } = Promise.withResolvers();
  const listen = express.application.listen;
  t.mock.method(express.application, 'listen', function () {
    const server = listen.call(this, 0, '127.0.0.1', () => resolve(server));
  });
  app('./server');
  const server = await promise;
  t.after(() => server.close());
  assert.ok(workerStarted);
  assert.equal(pages.length, 0);
  db.select = () => ({ from: () => ({ where: async () => [book] }) });
  const url = 'http://127.0.0.1:' + server.address().port + '/books';
  const invalid = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Bad', authors: [{ name: 'Ann' }] }),
  });
  assert.equal(invalid.status, 400);
  if (isDrizzle) {
    // Drizzle accepts arrays as bulk inserts, but this route indexes one book.
    for (const method of ['POST', 'PUT']) {
      const batch = await fetch(method === 'POST' ? url : url + '/4', {
        method, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([{ title: 'First' }, { title: 'Bad', authors: [{ name: 'Ann' }] }]),
      });
      assert.equal(batch.status, 400);
      assert.equal((await batch.json()).error, 'Expected a single book object');
    }
  }
  const response = await fetch(url + '/4', { method: 'DELETE' });
  assert.equal(response.status, 204);
  assert.ok(deleted);
});
