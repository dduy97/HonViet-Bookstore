import definitions from '../../data/book-categories.json' with { type: 'json' };
import subcategories from '../../data/book-subcategories.json' with { type: 'json' };
import { audit, transaction } from '../db.js';
import { z } from 'zod';
import { validate } from '../validation.js';

export const categoryKey = (name) =>
  name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');

export function listCategories(db, admin = false) {
  const saved = db.prepare('SELECT name, parent_name FROM categories ORDER BY created_at').all();
  const defaults = subcategories.flatMap(({ parentName, names }) =>
    names.map((name) => ({ name, parentName })),
  );
  const names = new Set([
    ...definitions.map(({ name }) => name),
    ...defaults.map(({ name }) => name),
    ...saved.map((row) => row.name),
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
  const parents = new Map([
    ...defaults.map((row) => [row.name, row.parentName]),
    ...saved.map((row) => [row.name, row.parent_name]),
  ]);
  return [...names].map((name) => ({
    name,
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

export function registerCategories(router, db) {
  router.get('/categories', (req, res) => res.json(listCategories(db, true)));
  router.post('/categories', (req, res) => {
    const { name: raw, parentName: requested } = validate(
      z.object({
        parentName: parentSchema,
        name: z
          .string()
          .trim()
          .min(2)
          .max(80)
          .regex(
            /^[\p{L}\p{N}\s&(),.'’\/-]+$/u,
            'Tên danh mục chỉ chứa chữ, số và dấu câu thông dụng.',
          ),
      }),
      req.body,
    );
    const name = raw.normalize('NFC').replace(/\s+/g, ' ');
    const created = transaction(db, () => {
      if (
        listCategories(db, true).some(
          (category) => categoryKey(category.name) === categoryKey(name),
        )
      )
        return false;
      const parentName = checkedParent(listCategories(db, true), name, requested);
      db.prepare(
        'INSERT INTO categories (name,name_key,created_at,parent_name) VALUES (?,?,?,?)',
      ).run(name, categoryKey(name), new Date().toISOString(), parentName);
      audit(db, req.user.id, 'category.created', name, { name, parentName });
      return true;
    });
    if (!created) return res.status(409).json({ message: 'Danh mục này đã tồn tại.' });
    res.status(201).json(listCategories(db, true).find((item) => item.name === name));
  });
  router.patch('/categories/:name', (req, res) => {
    const { parentName: requested } = validate(
      z.object({ parentName: z.string().trim().max(80).nullable() }),
      req.body,
    );
    const updated = transaction(db, () => {
      const categories = listCategories(db, true);
      const category = categories.find((item) => item.name === req.params.name);
      if (!category) return null;
      const parentName = checkedParent(categories, category.name, requested);
      db.prepare(
        `INSERT INTO categories (name,name_key,created_at,parent_name) VALUES (?,?,?,?)
        ON CONFLICT(name) DO UPDATE SET parent_name=excluded.parent_name`,
      ).run(category.name, categoryKey(category.name), new Date().toISOString(), parentName);
      if (category.parentName !== parentName)
        audit(db, req.user.id, 'category.parent_changed', category.name, {
          name: category.name,
          from: category.parentName,
          to: parentName,
        });
      return { ...category, parentName };
    });
    if (!updated) return res.status(404).json({ message: 'Không tìm thấy danh mục.' });
    res.json(updated);
  });
}
