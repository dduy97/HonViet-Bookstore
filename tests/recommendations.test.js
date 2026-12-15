import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';

test('recommendations prioritize available matching books, exclude the current and archived books, and support slugs', async () => {
  const db = openDatabase(':memory:');
  const now = new Date().toISOString();
  const insert = (id, category, author, stock = 10, active = 1) =>
    db
      .prepare('INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(
        id,
        id,
        category,
        100000,
        120000,
        stock,
        active,
        0,
        JSON.stringify({ image: '/covers/test.jpg', slug: id + '-slug', author }),
        now,
      );
  insert('current', 'Literature', 'Author A');
  insert('same-author', 'Literature', 'Author A');
  insert('same-topic', 'Literature', 'Author B');
  insert('other-topic', 'Economics', 'Author C');
  insert('archived', 'Literature', 'Author A', 10, 0);
  insert('unavailable', 'Literature', 'Author A', 0);
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  try {
    const response = await fetch(base + '/books/current/recommendations');
    assert.equal(response.status, 200);
    const books = await response.json();
    assert.deepEqual(
      books.map((book) => book.id),
      ['same-author', 'same-topic', 'other-topic', 'unavailable'],
    );
    assert.equal(new Set(books.map((book) => book.id)).size, books.length);
    assert.ok(books.every((book) => book.price === 100000 && book.image));
    assert.deepEqual(
      (await fetch(base + '/books/current-slug/recommendations').then((r) => r.json())).map(
        (book) => book.id,
      ),
      books.map((book) => book.id),
    );
    assert.equal((await fetch(base + '/books/archived/recommendations')).status, 404);
    assert.equal((await fetch(base + '/books/missing/recommendations')).status, 404);
    for (const id of ['literature-a', 'literature-b', 'literature-c'])
      insert(id, 'Literature', 'Author A');
    insert('another-topic', 'History', 'Author D');
    const detail = await fetch(base + '/books/current/recommendations?layout=detail').then((r) =>
      r.json(),
    );
    assert.equal(detail.related.length, 5);
    assert.deepEqual(
      new Set(detail.discover.slice(0, 2).map(({ category }) => category)),
      new Set(['Economics', 'History']),
    );
    const all = [...detail.related, ...detail.discover];
    assert.equal(new Set(all.map(({ id }) => id)).size, all.length);
    assert.ok(all.every(({ id, stock }) => id !== 'current' && stock > 0));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
