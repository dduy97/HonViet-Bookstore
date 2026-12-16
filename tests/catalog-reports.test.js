import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { hash } from '../server/auth.js';
import { salesReport } from '../server/services/reports.js';
import { reviewTextReasons } from '../server/services/review-policy.js';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('category hierarchy migrates an existing database without losing categories', () => {
  const directory = mkdtempSync(join(tmpdir(), 'honviet-categories-'));
  const file = join(directory, 'legacy.sqlite');
  let db;
  try {
    db = new DatabaseSync(file);
    db.exec(
      "CREATE TABLE categories (name TEXT PRIMARY KEY, name_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL); INSERT INTO categories VALUES ('Legacy','legacy','2026-01-01');",
    );
    db.close();
    db = openDatabase(file);
    assert.equal(
      db.prepare('SELECT parent_name FROM categories WHERE name=?').get('Legacy').parent_name,
      null,
    );
    db.close();
    db = openDatabase(file);
    assert.equal(db.prepare('SELECT count(*) n FROM categories').get().n, 1);
  } finally {
    db?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('monthly sales use completion dates in Vietnam, quantity rankings and category snapshots', () => {
  const db = openDatabase(':memory:');
  try {
    const item = (id, category, quantity) => ({
      bookId: id,
      title: id,
      category,
      quantity,
      price: 100,
    });
    const order = (id, status, at, items, total) => ({
      id,
      status,
      updated_at: at,
      created_at: '2025-01-01T00:00:00Z',
      items: JSON.stringify(items),
      total,
    });
    const orders = [
      order('a', 'completed', '2026-01-31T16:59:59Z', [item('a', 'Fiction', 9)], 900),
      order(
        'b',
        'completed',
        '2026-01-31T17:00:00Z',
        [item('b', 'History', 2), item('c', 'Fiction', 1)],
        280,
      ),
      order('c', 'completed', '2026-02-28T16:59:59Z', [item('c', 'Fiction', 3)], 320),
      order('d', 'completed', '2026-02-28T17:00:00Z', [item('d', 'History', 50)], 5000),
      order('e', 'cancelled', '2026-02-10T00:00:00Z', [item('d', 'History', 50)], 5000),
      order('f', 'pending', '2026-02-10T00:00:00Z', [item('d', 'History', 50)], 5000),
    ];
    const report = salesReport(db, orders, { month: '2026-02' });
    assert.equal(report.days.length, 28);
    assert.equal(report.revenue, 600);
    assert.equal(report.days[0].revenue, 280);
    assert.equal(report.days.at(-1).revenue, 320);
    assert.equal(report.soldUnits, 6);
    assert.equal(report.completedOrders, 2);
    assert.equal(report.topBooks[0].id, 'c');
    assert.equal(report.topBooks[0].quantity, 4);
    assert.equal(report.categorySales[0].name, 'Fiction');
    assert.equal(report.categorySales[0].count, 4);
    assert.equal(salesReport(db, orders, { month: '2024-02' }).days.length, 29);
    assert.equal(salesReport(db, orders, { month: '2024-02' }).revenue, 0);
    assert.throws(() => salesReport(db, orders, { month: '2026-13' }), /không hợp lệ/);
  } finally {
    db.close();
  }
});

test('review text filters accents, invisible characters and obfuscation without blocking criticism', () => {
  for (const text of ['ĐỒ NGU', 'do ngu', 'đồ\u200b ngu', 'd.o n.g.u', 'FUCK YOU', 'd m m'])
    assert.ok(reviewTextReasons(text).length, text);
  for (const text of [
    'Giao hàng chậm. Sách bị rách, rất thất vọng.',
    'Cuốn sách về đồ dùng đẹp.',
    'Tôi không hài lòng, chỉ cho 1 sao.',
  ])
    assert.deepEqual(reviewTextReasons(text), []);
});

test('categories persist without books, reject duplicates and require catalog permission', async (t) => {
  const db = openDatabase(':memory:');
  for (const [id, role] of [
    ['owner', 'admin'],
    ['staff', 'admin'],
    ['reader', 'customer'],
  ]) {
    db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
      id,
      id,
      id + '@test.local',
      'unused',
      role,
      new Date().toISOString(),
    );
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(id), id, Date.now() + 60000);
  }
  db.prepare('INSERT INTO staff_access VALUES (?,?,?)').run('staff', '["inventory"]', 1);
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const request = (path, as, body, method) =>
    fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method: method || (body ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', Cookie: 'book_session=' + as },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  assert.equal(
    (await request('/admin/categories', 'reader', { name: 'Danh mục mới' })).status,
    403,
  );
  assert.equal((await request('/admin/categories', 'staff', { name: 'Danh mục mới' })).status, 403);
  assert.equal(
    (await request('/admin/categories', 'owner', { name: '  Sách nghề nghiệp  ' })).status,
    201,
  );
  assert.equal(
    (await request('/admin/categories', 'owner', { name: 'SÁCH  NGHỀ NGHIỆP' })).status,
    409,
  );
  assert.equal((await request('/admin/categories', 'owner', { name: 'Văn học' })).status, 409);
  assert.equal((await request('/admin/categories', 'owner', { name: '<script>' })).status, 400);
  const publicCategories = await (await request('/categories', 'reader')).json();
  assert.deepEqual(
    publicCategories.find((c) => c.name === 'Sách nghề nghiệp'),
    { name: 'Sách nghề nghiệp', count: 0, parentName: null, totalCount: 0 },
  );
  assert.equal(db.prepare('SELECT count(*) n FROM categories').get().n, 1);
  assert.equal(
    db.prepare("SELECT count(*) n FROM audit_logs WHERE action='category.created'").get().n,
    1,
  );
  assert.equal((await request('/admin/overview?month=2026-00', 'owner')).status, 400);
  const child = 'Tiểu thuyết thử nghiệm';
  assert.equal(
    (await request('/admin/categories', 'owner', { name: child, parentName: 'Văn học' })).status,
    201,
  );
  assert.equal(
    (await request('/admin/categories', 'owner', { name: 'Trinh thám', parentName: child })).status,
    400,
  );
  assert.equal(
    (
      await request('/admin/categories', 'owner', {
        name: 'Danh mục lỗi',
        parentName: 'Không tồn tại',
      })
    ).status,
    400,
  );
  const edit = (name, parentName, as = 'owner') =>
    request('/admin/categories/' + encodeURIComponent(name), as, { parentName }, 'PATCH');
  assert.equal((await edit(child, child)).status, 400);
  assert.equal((await edit('Văn học', child)).status, 400);
  assert.equal((await edit('Văn học', 'Kinh tế')).status, 400);
  assert.equal((await edit(child, null, 'staff')).status, 403);
  assert.equal((await edit(child, null, 'reader')).status, 403);
  for (const [id, category, active] of [
    ['parent-book', 'Văn học', 1],
    ['child-book', child, 1],
    ['hidden-book', child, 0],
  ]) {
    db.prepare('INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?)').run(
      id,
      id,
      category,
      100,
      100,
      5,
      active,
      0,
      '{}',
      new Date().toISOString(),
    );
  }
  const results = async (category) =>
    (await (await request('/books?' + new URLSearchParams({ category }), 'reader')).json()).items
      .map((book) => book.id)
      .sort();
  assert.deepEqual(await results('Văn học'), ['child-book', 'parent-book']);
  assert.deepEqual(await results(child), ['child-book']);
  const tree = await (await request('/categories', 'reader')).json();
  assert.equal(tree.find((item) => item.name === 'Văn học').totalCount, 2);
  assert.equal(tree.find((item) => item.name === 'Văn học').count, 1);
  assert.equal(tree.find((item) => item.name === child).parentName, 'Văn học');
  assert.equal((await edit(child, 'Kinh tế')).status, 200);
  assert.deepEqual(await results('Văn học'), ['parent-book']);
  assert.deepEqual(await results('Kinh tế'), ['child-book']);
  assert.equal((await edit(child, null)).status, 200);
  assert.deepEqual(await results('Kinh tế'), []);
  assert.equal(
    db.prepare('SELECT category FROM books WHERE id=?').get('child-book').category,
    child,
  );
  assert.equal(
    db.prepare("SELECT count(*) n FROM audit_logs WHERE action='category.parent_changed'").get().n,
    2,
  );

  const pathFor = (name) => '/admin/categories/' + encodeURIComponent(name);
  const rename = (from, name) => request(pathFor(from), 'owner', { name }, 'PATCH');
  const remove = (name, as = 'owner') => request(pathFor(name), as, undefined, 'DELETE');
  const categories = async () => (await request('/categories', 'reader')).json();

  await t.test(
    'rename updates default and custom children, hidden books and public filtering',
    async () => {
      assert.equal((await rename(child, ' KINH  TẾ ')).status, 409);
      assert.equal((await rename(child, '  ')).status, 400);
      assert.equal((await edit(child, 'Văn học')).status, 200);
      assert.equal((await rename('Văn học', 'Văn học Việt')).status, 200);
      const rows = await categories();
      assert.ok(!rows.some((item) => item.name === 'Văn học'));
      assert.equal(rows.find((item) => item.name === 'Văn học Việt').defaultName, 'Văn học');
      for (const name of [child, 'Tiểu thuyết'])
        assert.equal(rows.find((item) => item.name === name).parentName, 'Văn học Việt');
      assert.equal((await rename(child, 'Tiểu thuyết mới')).status, 200);
      assert.deepEqual(await results('Văn học Việt'), ['child-book', 'parent-book']);
      for (const id of ['child-book', 'hidden-book']) {
        const row = db.prepare('SELECT category,data FROM books WHERE id=?').get(id);
        assert.equal(row.category, 'Tiểu thuyết mới');
        assert.equal(JSON.parse(row.data).category, row.category);
      }
      assert.equal((await remove('Tiểu thuyết mới')).status, 409);
      assert.equal((await remove('Kinh tế')).status, 409);
    },
  );
  await t.test(
    'only authorized staff can delete empty categories, including defaults',
    async () => {
      for (const name of ['Sách nghề nghiệp', 'Tiểu thuyết']) {
        assert.equal((await remove(name, 'staff')).status, 403);
        assert.equal((await remove(name)).status, 200);
        assert.equal((await remove(name)).status, 404);
        assert.ok(!(await categories()).some((item) => item.name === name));
      }
      assert.equal(
        (await request('/admin/categories', 'owner', { name: 'Tiểu thuyết' })).status,
        201,
      );
      assert.equal(
        (await categories()).find((item) => item.name === 'Tiểu thuyết').parentName,
        null,
      );
      for (const action of ['category.renamed', 'category.deleted'])
        assert.equal(
          db.prepare('SELECT count(*) n FROM audit_logs WHERE action=?').get(action).n,
          2,
        );
    },
  );
  await t.test(
    'book inputs are validated on create and update without partial writes',
    async () => {
      const book = {
        title: 'Sách kiểm thử',
        category: 'Văn học Việt',
        image: '/covers/book.webp',
        price: 50000,
        originalPrice: 70000,
        cost: 0,
        threshold: 1,
        publicationYear: '02/2014',
        pages: '180',
        weight: '220',
        dimensions: '21 x 15,5 x 1 cm',
      };
      const created = await request('/admin/books', 'owner', book);
      assert.equal(created.status, 201);
      const { id } = await created.json();
      for (const bad of [
        { title: '   ' },
        { price: -1 },
        { price: 2.5 },
        { originalPrice: 40000 },
        { threshold: 0 },
        { threshold: null },
        { cost: -1 },
        { pages: '-3' },
        { pages: '1e3' },
        { weight: '0' },
        { weight: '3.4' },
        { publicationYear: '13/2014' },
        { publicationYear: '9999' },
        { dimensions: '20 x -15 cm' },
        { category: 'Văn học' },
      ]) {
        assert.equal(
          (await request('/admin/books', 'owner', { ...book, ...bad })).status,
          400,
          JSON.stringify(bad),
        );
        assert.equal(
          (
            await request(
              '/admin/books/' + id,
              'owner',
              { ...book, title: 'Đã sửa', ...bad },
              'PUT',
            )
          ).status,
          400,
          JSON.stringify(bad),
        );
      }
      assert.equal(
        db.prepare('SELECT count(*) n FROM books WHERE category=?').get(book.category).n,
        2,
      );
      assert.equal(db.prepare('SELECT title FROM books WHERE id=?').get(id).title, book.title);
    },
  );
});
