import assert from 'node:assert/strict';

Deno.test('failed imports allow later pages and deletes without advancing the checkpoint', async () => {
  const database = Deno.env.get('TEST_DATABASE_URL');
  if (!database) throw new Error('Set TEST_DATABASE_URL to run this PostgreSQL test');
  let reject = true;
  const seen: string[] = [];
  const server = Deno.serve({ hostname: '127.0.0.1', port: 0 }, async (req) => {
    if (req.method === 'DELETE') {
      seen.push(new URL(req.url).searchParams.get('filter_by')!);
      return Response.json({ num_deleted: 1 });
    }
    const { id } = await req.json();
    seen.push(id);
    return new Response(JSON.stringify({ success: !(reject && id === '1') }));
  });
  Deno.env.set('DATABASE_URL', database);
  Deno.env.set('TYPESENSE_HOST', '127.0.0.1');
  Deno.env.set('TYPESENSE_PORT', String(server.addr.port));
  Deno.env.set('TYPESENSE_PROTOCOL', 'http');
  Deno.env.set('TYPESENSE_API_KEY', 'test');
  Deno.env.set('TYPESENSE_COLLECTION', 'books');
  Deno.env.set('SYNC_BATCH_SIZE', '1');
  const { sql } = await import('../config/database.ts');
  try {
    const { runFullSync, runIncrementalSync, getLastSyncTime } = await import('./sync.ts');
    await sql`CREATE TEMP TABLE books AS SELECT id, 'Test' AS title, now() AS updated_at,
      CASE WHEN id = 3 THEN now() END AS deleted_at FROM generate_series(1, 3) id`;
    const before = getLastSyncTime();
    const first = await runFullSync();
    assert.equal(first.failed, true);
    assert.equal(first.upserted, 1);
    assert.deepEqual(seen, ['1', '2', 'id:=[3]']);
    assert.equal(getLastSyncTime(), before);

    reject = false;
    assert.equal((await runIncrementalSync()).failed, false);
    assert.ok(getLastSyncTime() > before);
  } finally {
    await sql.end();
    await server.shutdown();
  }
});
