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
});
