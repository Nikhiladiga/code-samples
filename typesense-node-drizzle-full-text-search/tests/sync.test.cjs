const { test } = require('node:test');
const assert = require('node:assert/strict');

// Replace only the database and Typesense boundaries. Exercise the actual routes and worker logic.
function stub(name, exports) {
  const filename = require.resolve(name);
  require.cache[filename] = { filename, loaded: true, exports };
}

test('Drizzle stores sync timestamps as instants across database time zones', () => {
  const { books } = require('../dist/db/schema');
  for (const column of [books.createdAt, books.updatedAt, books.deletedAt]) {
    assert.equal(column.getSQLType(), 'timestamp with time zone');
  }
});

const pages = [];
const read = async () => {
  assert.ok(pages.length, 'unexpected page requested');
  return pages.shift();
};
const query = { from: () => query, where: () => query, orderBy: () => query, limit: read };
const db = { select: () => query };
stub('../dist/config/database', { db });
const documents = {};
stub('../dist/search/client', { typesenseClient: { collections: () => ({ documents: () => documents }) } });
stub('../dist/search/collections', { BOOKS_COLLECTION_NAME: 'books' });
const sync = require('../dist/search/sync');

test('a rejected import leaves the checkpoint intact but allows deletes and later pages', async () => {
  const first = { id: 1, title: 'First', authors: 'Solo' };
  const deleted = { id: 2, deletedAt: new Date() };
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
  const book = { id: 4, deletedAt: null };
  db.update = () => ({ set: () => ({ where: remove }) });
  documents.import = documents.delete = async () => { throw new Error('Unavailable'); };
  pages.push([{ id: 4, authors: ['Ann'] }], []);
  require('../dist/search/collections').initializeTypesense = async () => {};
  stub('../dist/config/env', { env: { PORT: 0 } });
  let workerStarted = false;
  stub('../dist/search/worker', { startBackgroundSyncWorker: () => { workerStarted = true; } });
  const express = require('express');
  const listen = express.application.listen;
  const ready = new Promise(resolve => {
    t.mock.method(express.application, 'listen', function () {
      const server = listen.call(this, 0, '127.0.0.1', () => resolve(server));
      return server;
    });
  });
  require('../dist/server');
  const server = await ready;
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
  // Drizzle accepts arrays as bulk inserts, but this route indexes one book.
  for (const method of ['POST', 'PUT']) {
    const batch = await fetch(method === 'POST' ? url : url + '/4', {
      method, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{ title: 'First' }, { title: 'Bad', authors: [{ name: 'Ann' }] }]),
    });
    assert.equal(batch.status, 400);
    assert.equal((await batch.json()).error, 'Expected a single book object');
  }
  const response = await fetch(url + '/4', { method: 'DELETE' });
  assert.equal(response.status, 204);
  assert.ok(deleted);
});
