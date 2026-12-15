import { listCategories } from '../services/categories.js';
import { Router } from 'express';
import { productViews } from '../services/merchandising.js';
import { filterCatalogFacets } from '../services/catalog-facets.js';
import { deliveryOptions } from '../services/checkout.js';
import { registerReviews } from './reviews.js';
import categories from '../../data/book-categories.json' with { type: 'json' };
const categoryOrder = new Map(categories.map(({ name }, index) => [name, index]));
const normalize = (value) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
export function catalogRoutes(db) {
  const router = Router();
  registerReviews(router, db);
  router.get('/categories', (req, res) => {
    const counts = listCategories(db);
    counts.sort(
      (a, b) =>
        (categoryOrder.get(a.name) ?? Infinity) - (categoryOrder.get(b.name) ?? Infinity) ||
        a.name.localeCompare(b.name, 'vi'),
    );
    res.json(counts);
  });
  router.get('/books', (req, res) => {
    const page = Math.floor(Math.max(1, Math.min(10000, Number(req.query.page) || 1)));
    const ids =
      typeof req.query.ids === 'string'
        ? [
            ...new Set(req.query.ids.split(',').filter((id) => id.length > 0 && id.length <= 150)),
          ].slice(0, 300)
        : null;
    const limit = Math.floor(Math.max(1, Math.min(ids ? 300 : 100, Number(req.query.limit) || 12)));
    const rows = ids
      ? ids.length
        ? db
            .prepare(
              `SELECT * FROM books WHERE active=1 AND id IN (${ids.map(() => '?').join(',')})`,
            )
            .all(...ids)
        : []
      : db.prepare('SELECT * FROM books WHERE active=1').all();
    let books = rows.map(productViews(db));
    if (req.query.q) {
      const q = normalize(String(req.query.q).slice(0, 200));
      books = books.filter((b) => normalize(`${b.title} ${b.author} ${b.sku}`).includes(q));
    }
    if (req.query.category) {
      const selected = new Set([
        String(req.query.category),
        ...listCategories(db)
          .filter((item) => item.parentName === req.query.category)
          .map((item) => item.name),
      ]);
      books = books.filter((b) => selected.has(b.category));
    }
    if (req.query.featured === 'true') books = books.filter((b) => b.featured);
    if (req.query.min) books = books.filter((b) => b.price >= Number(req.query.min));
    if (req.query.max) books = books.filter((b) => b.price <= Number(req.query.max));
    if (req.query.available === 'true') books = books.filter((b) => b.stock > 0);
    if (req.query.flash === 'true') books = books.filter((b) => b.flashSale);
    const { items, facets } =
      req.query.facets === 'true' ? filterCatalogFacets(books, req.query) : { items: books };
    books = items;
    const sorts = {
      'price-asc': (a, b) => a.price - b.price,
      'price-desc': (a, b) => b.price - a.price,
      title: (a, b) => a.title.localeCompare(b.title, 'vi'),
      discount: (a, b) => 1 - b.price / b.originalPrice - (1 - a.price / a.originalPrice),
      featured: (a, b) => Number(b.featured) - Number(a.featured),
      bestseller: (a, b) => b.sold - a.sold || Number(b.featured) - Number(a.featured),
    };
    books.sort(
      Object.hasOwn(sorts, String(req.query.sort)) ? sorts[String(req.query.sort)] : sorts.featured,
    );
    res.json({
      items: books.slice((page - 1) * limit, page * limit),
      total: books.length,
      page,
      pages: Math.ceil(books.length / limit),
      facets,
    });
  });
  router.get('/books/:id', (req, res) => {
    const book = db
      .prepare("SELECT * FROM books WHERE (id=? OR json_extract(data,'$.slug')=?) AND active=1")
      .get(req.params.id, req.params.id);
    if (!book) return res.status(404).json({ message: 'Không tìm thấy sách.' });
    res.json(productViews(db)(book));
  });
  router.get('/books/:id/delivery', (req, res) => {
    const current = db.prepare('SELECT * FROM books WHERE id=? AND active=1').get(req.params.id);
    if (!current) return res.status(404).json({ message: 'Không tìm thấy sách.' });
    const book = productViews(db)(current);
    const limit = Math.min(book.stock, book.flashSale?.remaining ?? 20, 20);
    if (!limit) return res.json([]);
    const quantity = Math.max(1, Math.min(limit, Math.floor(Number(req.query.quantity) || 1)));
    const city = typeof req.query.city === 'string' ? req.query.city.slice(0, 80).trim() : '';
    res.json(deliveryOptions(book.price * quantity, city));
  });
  router.get('/books/:id/recommendations', (req, res) => {
    const current = db
      .prepare("SELECT * FROM books WHERE (id=? OR json_extract(data,'$.slug')=?) AND active=1")
      .get(req.params.id, req.params.id);
    if (!current) return res.status(404).json({ message: 'Không tìm thấy sách.' });
    const view = productViews(db);
    const book = view(current);
    const score = (item) =>
      (item.stock > 0 ? 100 : 0) +
      (book.author && item.author === book.author ? 40 : 0) +
      (item.category === book.category ? 25 : 0) +
      Math.min(10, Math.log1p(item.sold || 0)) +
      Math.max(0, 1 - Math.abs(item.price - book.price) / Math.max(book.price, 1));
    const items = db
      .prepare('SELECT * FROM books WHERE active=1 AND id<>?')
      .all(current.id)
      .map(view)
      .sort((a, b) => score(b) - score(a) || a.title.localeCompare(b.title, 'vi'));
    if (req.query.layout !== 'detail') {
      return res.json(
        items.slice(0, Math.max(1, Math.min(10, Math.floor(Number(req.query.limit) || 8)))),
      );
    }

    const available = items.filter((item) => item.stock > 0);
    const related = available.slice(0, 5);
    const relatedIds = new Set(related.map(({ id }) => id));
    const discovery = available
      .filter(({ id }) => !relatedIds.has(id))
      .sort((a, b) => b.sold - a.sold || Number(b.featured) - Number(a.featured));
    const byCategory = new Map();
    for (const item of discovery) {
      if (!byCategory.has(item.category)) byCategory.set(item.category, item);
    }
    return res.json({
      related,
      discover: [...new Set([...byCategory.values(), ...discovery])].slice(0, 10),
    });
  });
  return router;
}
