import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { createApp } from '../server/app.js';
import { audit, initializeDatabase, openDatabase } from '../server/db.js';

const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const seed = json('data/books.json');
const { books, counts } = json('data/book-expansion.json');
const groups = json('data/book-categories.json');
const galleries = json('data/book-galleries.json');

test('Fahasa expansion adds 200 distinct products with local covers across all 22 groups', () => {
  assert.equal(books.length, 200);
  const allBooks = [...seed, ...books];
  assert.equal(new Set(allBooks.map((book) => book.id)).size, 300);
  assert.equal(new Set(allBooks.map((book) => book.sourceUrl)).size, 300);
  assert.equal(Object.keys(counts).length, 22);
  for (const { name } of groups) {
    assert.ok(counts[name] > 0, name);
    assert.equal(counts[name], books.filter((book) => book.category === name).length);
  }
  for (const book of books) {
    assert.match(book.sourceUrl, /^https:\/\/www\.fahasa\.com\/[^/]+\.html$/i);
    assert.ok(book.price > 0 && book.originalPrice >= book.price);
    assert.match(book.image, /^\/covers\/fahasa-[a-f0-9]+\.webp$/);
    assert.ok(existsSync('public' + book.image), book.image);
    for (const entry of book.gallery) assert.ok(existsSync('public' + entry.image), entry.image);
  }
});

test('expansion import is idempotent and catalog IDs can access the full seed', async () => {
  const db = openDatabase(':memory:');
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    'fixture-admin',
    'Fixture',
    'fixture@example.test',
    'unused-password',
    'admin',
    new Date().toISOString(),
  );
  initializeDatabase(db);
  const hskId = '8938568423011';
  const komiId = '9786042422604';
  const memoirId = '9786320304653';
  const restoreLegacy = db.prepare(
    "UPDATE books SET data=json_remove(json_set(data,'$.description',?),'$.enrichedAt') WHERE id=?",
  );
  const legacy = books.find(({ id }) => id === hskId).description;
  restoreLegacy.run(legacy, hskId);
  restoreLegacy.run('Mô tả do cửa hàng biên tập.', komiId);
  const memoir = json('data/book-enrichment.json').entries[memoirId];
  restoreLegacy.run(memoir.replacesDescriptions[1], memoirId);
  audit(db, 'fixture-admin', 'book.updated', hskId, { changes: [{ field: 'price' }] });
  audit(db, 'fixture-admin', 'book.updated', komiId, { changes: [{ field: 'description' }] });
  const item = books.at(-1);
  db.prepare('UPDATE books SET title=?, stock=? WHERE id=?').run('Local title', 7, item.id);
  const before = db.prepare('SELECT count(*) AS total FROM inventory_movements').get().total;
  initializeDatabase(db);
  const kept = db.prepare('SELECT title, stock FROM books WHERE id=?').get(item.id);
  assert.equal(kept.title, 'Local title');
  assert.equal(kept.stock, 7);
  assert.equal(db.prepare('SELECT count(*) AS total FROM inventory_movements').get().total, before);

  const server = createApp(db).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const ids = [...seed, ...books].map((book) => book.id).join(',');
    const page = await fetch(
      origin + '/api/books?' + new URLSearchParams({ ids, limit: '300' }),
    ).then((response) => response.json());
    assert.equal(page.total, 300);
    assert.equal(page.items.length, 300);
    for (const item of page.items) {
      assert.ok(item.description?.trim(), item.id);
      const source = json('data/book-enrichment.json').entries[item.id];
      if (source?.descriptionComplete && item.id !== komiId)
        assert.equal(item.description, source.description, item.id);
    }
    assert.equal(page.items.find(({ id }) => id === memoirId).description, memoir.description);
    const categories = await fetch(origin + '/api/categories').then((response) => response.json());
    assert.equal(categories.filter((category) => !category.parentName).length, 22);
    assert.ok(categories.some((category) => category.parentName === 'Văn học'));
    assert.equal(
      categories.reduce((sum, category) => sum + category.count, 0),
      300,
    );

    const magazine = page.items.filter((book) => book.category === 'Manga - Comic');
    const mangaQuery = new URLSearchParams({
      category: 'Manga - Comic',
      facets: 'true',
      limit: '100',
    });
    const fetchManga = () =>
      fetch(origin + '/api/books?' + mangaQuery).then((response) => response.json());
    const unfiltered = await fetchManga();
    const suppliers = unfiltered.facets.supplier.slice(0, 2);
    assert.equal(suppliers.length, 2);
    for (const supplier of suppliers) mangaQuery.append('supplier', supplier);
    const choice = magazine.find((book) => suppliers.includes(book.supplier) && book.format);
    assert.ok(choice);
    mangaQuery.set('format', choice.format);
    const filtered = await fetchManga();
    assert.deepEqual(
      filtered.items.map(({ id }) => id).sort(),
      magazine
        .filter((book) => suppliers.includes(book.supplier) && book.format === choice.format)
        .map(({ id }) => id)
        .sort(),
    );

    const detail = await fetch(origin + '/api/books/' + hskId).then((response) => response.json());
    assert.deepEqual(detail.gallery, galleries.entries[hskId].images);
    assert.ok(detail.gallery.length >= 9);
    assert.ok(detail.gallery.every((entry) => existsSync('public' + entry.image)));
    assert.ok(detail.description.length > legacy.length);
    assert.equal(
      page.items.find(({ id }) => id === komiId).description,
      'Mô tả do cửa hàng biên tập.',
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
