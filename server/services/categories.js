import definitions from '../../data/book-categories.json' with { type: 'json' };
import subcategories from '../../data/book-subcategories.json' with { type: 'json' };
import { audit, transaction } from '../db.js';
import { z } from 'zod';
import { validate } from '../validation.js';

export const categoryKey = (name) =>
  name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');

// Remember removals from the built-in JSON list across restarts.
const defaultParents = new Map([
  ...definitions.map(({ name }) => [name, null]),
  ...subcategories.flatMap(({ parentName, names }) => names.map((name) => [name, parentName])),
]);

export function listCategories(db, admin = false) {
  const saved = db.prepare('SELECT name, parent_name FROM categories ORDER BY created_at').all();
  const parents = new Map(defaultParents);
  const originalNames = new Map();
  for (const row of db.prepare('SELECT name, current_name FROM category_overrides').all()) {
    parents.delete(row.name);
    if (row.current_name) originalNames.set(row.current_name, row.name);
  }
  for (const row of saved) parents.set(row.name, row.parent_name);
  const names = new Set([
    ...parents.keys(),
    ...db
      .prepare('SELECT DISTINCT category FROM books WHERE active>=0')
      .all()
      .map((row) => row.category),
  ]);
  const counts = new Map(
    db
      .prepare(
        `SELECT category, COUNT(*) AS count FROM books WHERE ${admin ? 'active>=0' : 'active=1'} GROUP BY category`,
      )
      .all()
      .map((row) => [row.category, row.count]),
  );
  return [...names].map((name) => ({
    name,
    ...(originalNames.has(name) && { defaultName: originalNames.get(name) }),
    parentName: parents.get(name) || null,
    count: counts.get(name) || 0,
    totalCount:
      (counts.get(name) || 0) +
      [...names]
        .filter((child) => parents.get(child) === name)
        .reduce((sum, child) => sum + (counts.get(child) || 0), 0),
  }));
}

// The catalogue has two levels. Keeping parent validation in the transaction also
// prevents simultaneous changes from introducing cycles or a third level.
function checkedParent(categories, name, requested) {
  if (!requested) return null;
  const parent = categories.find((item) => categoryKey(item.name) === categoryKey(requested));
  const fail = (message) => {
    throw Object.assign(new Error(message), { status: 400 });
  };
  if (!parent) fail('Danh mục mẹ không tồn tại.');
  if (categoryKey(parent.name) === categoryKey(name))
    fail('Danh mục không thể là mẹ của chính nó.');
  if (parent.parentName) fail('Hãy chọn danh mục cấp gốc làm danh mục mẹ.');
  if (categories.some((item) => item.parentName === name))
    fail('Danh mục này đang có danh mục con. Hãy chuyển các danh mục con trước.');
  return parent.name;
}
const parentSchema = z.string().trim().max(80).nullable().optional();

const categoryName = z
  .string()
  .transform((value) => value.normalize('NFC').trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(2, 'Tên danh mục cần ít nhất 2 ký tự.')
      .max(80)
      .regex(/^[\p{L}\p{N} &(),.'’\/-]+$/u, 'Tên danh mục chỉ chứa chữ, số và dấu câu thông dụng.')
      .regex(/[\p{L}\p{N}]/u, 'Tên danh mục cần có chữ hoặc số.'),
  );

function saveCategory(db, name, parentName) {
  db.prepare(
    `INSERT INTO categories (name,name_key,created_at,parent_name) VALUES (?,?,?,?)
    ON CONFLICT(name) DO UPDATE SET parent_name=excluded.parent_name`,
  ).run(name, categoryKey(name), new Date().toISOString(), parentName);
}

function removeName(db, name, replacement = null) {
  db.prepare('DELETE FROM categories WHERE name=?').run(name);
  // Keep the original home-page cover and tabs through successive renames.
  const result = db
    .prepare('UPDATE category_overrides SET current_name=? WHERE current_name=?')
    .run(replacement, name);
  if (!result.changes && defaultParents.has(name))
    db.prepare('INSERT OR IGNORE INTO category_overrides (name,current_name) VALUES (?,?)').run(
      name,
      replacement,
    );
}

function checkDuplicate(categories, name, except) {
  if (
    categories.some((item) => item.name !== except && categoryKey(item.name) === categoryKey(name))
  )
    throw Object.assign(new Error('Danh mục này đã tồn tại.'), { status: 409 });
}

export function registerCategories(router, db) {
  router.get('/categories', (req, res) => res.json(listCategories(db, true)));
  router.post('/categories', (req, res) => {
    const { name, parentName: requested } = validate(
      z.object({ name: categoryName, parentName: parentSchema }),
      req.body,
    );
    transaction(db, () => {
      const categories = listCategories(db, true);
      checkDuplicate(categories, name);
      const parentName = checkedParent(categories, name, requested);
      saveCategory(db, name, parentName);
      audit(db, req.user.id, 'category.created', name, { name, parentName });
    });
    res.status(201).json(listCategories(db, true).find((item) => item.name === name));
  });
  router.patch('/categories/:name', (req, res) => {
    const changes = validate(
      z
        .object({ name: categoryName.optional(), parentName: parentSchema })
        .refine(
          (v) => v.name !== undefined || v.parentName !== undefined,
          'Chưa có thay đổi danh mục.',
        ),
      req.body,
    );
    const updated = transaction(db, () => {
      const categories = listCategories(db, true);
      const current = categories.find((item) => item.name === req.params.name);
      if (!current) return null;
      const name = changes.name ?? current.name;
      checkDuplicate(categories, name, current.name);
      const parentName =
        changes.parentName === undefined
          ? current.parentName
          : checkedParent(categories, current.name, changes.parentName);
      if (name !== current.name) {
        removeName(db, current.name, name);
        for (const child of categories.filter((item) => item.parentName === current.name))
          saveCategory(db, child.name, name);
        db.prepare(
          "UPDATE books SET category=?, data=json_set(data,'$.category',?), updated_at=? WHERE category=? AND active>=0",
        ).run(name, name, new Date().toISOString(), current.name);
        audit(db, req.user.id, 'category.renamed', name, { from: current.name, to: name });
      }
      saveCategory(db, name, parentName);
      if (current.parentName !== parentName)
        audit(db, req.user.id, 'category.parent_changed', name, {
          name,
          from: current.parentName,
          to: parentName,
        });
      return { ...current, name, parentName };
    });
    if (!updated) return res.status(404).json({ message: 'Không tìm thấy danh mục.' });
    res.json(updated);
  });
  router.delete('/categories/:name', (req, res) => {
    const { name } = req.params;
    const removed = transaction(db, () => {
      const categories = listCategories(db, true);
      const category = categories.find((item) => item.name === name);
      if (!category) return false;
      if (categories.some((item) => item.parentName === name))
        throw Object.assign(new Error('Hãy chuyển hoặc xóa các danh mục con trước.'), {
          status: 409,
        });
      if (category.count)
        throw Object.assign(
          new Error('Hãy chuyển toàn bộ sách, kể cả sách đang ẩn, sang danh mục khác trước.'),
          { status: 409 },
        );
      removeName(db, name);
      audit(db, req.user.id, 'category.deleted', name, { name, parentName: category.parentName });
      return true;
    });
    if (!removed) return res.status(404).json({ message: 'Không tìm thấy danh mục.' });
    res.json({ ok: true });
  });
}
