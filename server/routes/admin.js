import { registerCategories, listCategories } from '../services/categories.js';
import { bookNumbers, validDimensions } from '../book-fields.ts';
import { salesReport } from '../services/reports.js';
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { audit, movement, toBook, toOrder, transaction } from '../db.js';
import { requireAdmin } from '../auth.js';
import { validate, bookSchema, stockSchema, orderStatusSchema } from '../validation.js';
import { changeOrderStatus } from '../services/orders.js';
import { registerMediaUpload } from './media.js';
import { registerFlashSales } from './flash-sales.js';
import { registerCoupons } from './coupons.js';
import { registerStaff } from './staff.js';
import { registerReviewModeration } from './reviews.js';
import { registerCustomerAdmin } from './customers.js';
import { hasAdminPermission, isAdminOwner, requireOwner, requirePermission } from '../auth.js';

export function adminRoutes(db) {
  const router = Router();
  router.use(requireAdmin);
  registerStaff(router, db);
  router.get('/books', (req, res, next) => {
    if (
      ['catalog', 'inventory', 'promotions'].some((permission) =>
        hasAdminPermission(req.user, permission),
      )
    )
      return next();
    return res.status(403).json({ message: 'Tài khoản chưa được cấp quyền xem danh sách sách.' });
  });
  const scopes = {
    overview: 'overview',
    books: 'catalog',
    categories: 'catalog',
    media: 'catalog',
    orders: 'orders',
    customers: 'customers',
    inventory: 'inventory',
    audit: 'audit',
    'flash-sales': 'promotions',
    coupons: 'promotions',
    reviews: 'reviews',
  };
  router.use((req, res, next) => {
    if (isAdminOwner(req.user)) return next();
    const [, section, , action] = req.path.toLowerCase().split('/');
    if (section === 'books' && req.method === 'GET' && /^\/books\/?$/i.test(req.path))
      return next();
    const permission = section === 'books' && action === 'stock' ? 'inventory' : scopes[section];
    return requirePermission(permission)(req, res, next);
  });
  registerMediaUpload(router);
  registerCategories(router, db);
  registerFlashSales(router, db);
  registerCoupons(router, db);
  registerReviewModeration(router, db);
  registerCustomerAdmin(router, db);
  const settings = (id) =>
    db.prepare('SELECT cost,threshold FROM book_settings WHERE book_id=?').get(id) || {
      cost: null,
      threshold: 10,
    };
  function checkBook(book, previous) {
    // Imported records may contain non-standard dimensions. Validate new edits only.
    if (
      book.dimensions &&
      book.dimensions !== previous?.dimensions &&
      !validDimensions(book.dimensions)
    )
      throw Object.assign(new Error('Kích thước cần 2 hoặc 3 số dương, ví dụ 20 x 14 x 2 cm.'), {
        status: 400,
      });
    if (!listCategories(db, true).some((item) => item.name === book.category))
      throw Object.assign(
        new Error('Danh mục không còn tồn tại. Vui lòng tải lại và chọn danh mục khác.'),
        { status: 400 },
      );
  }
  function saveSettings(id, input) {
    const old = settings(id);
    const cost = input.cost === undefined ? old.cost : input.cost;
    const threshold = input.threshold === undefined ? old.threshold : input.threshold;
    if (
      (cost !== null &&
        (!Number.isInteger(cost) || cost < bookNumbers.cost.min || cost > bookNumbers.cost.max)) ||
      !Number.isInteger(threshold) ||
      threshold < bookNumbers.threshold.min ||
      threshold > bookNumbers.threshold.max
    )
      throw Object.assign(new Error('Giá nhập hoặc ngưỡng tồn kho không hợp lệ.'), { status: 400 });
    db.prepare('INSERT OR REPLACE INTO book_settings VALUES (?,?,?)').run(id, cost, threshold);
  }
  router.get('/overview', (req, res) => {
    const allOrders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
    const demoOrders = allOrders.filter((o) => o.id.startsWith('DEMO-')).length;
    const orders =
      req.query.demo !== 'true' ? allOrders.filter((o) => !o.id.startsWith('DEMO-')) : allOrders;
    const inventory = db
      .prepare(
        'SELECT COUNT(*) AS books, COALESCE(SUM(stock),0) AS units, SUM(CASE WHEN stock<COALESCE(s.threshold,10) AND active=1 THEN 1 ELSE 0 END) AS lowStock FROM books LEFT JOIN book_settings s ON s.book_id=books.id WHERE active>=0',
      )
      .get();
    const report = salesReport(db, orders, req.query);
    res.json({
      ...inventory,
      demoOrders,
      ...report,
      orders: orders.length,
      pending: orders.filter((o) => o.status === 'pending').length,
      customers: db.prepare('SELECT COUNT(*) AS n FROM users WHERE role=?').get('customer').n,
      recentOrders: hasAdminPermission(req.user, 'orders')
        ? orders.slice(0, 6).map((row) => toOrder(row, db))
        : [],

      categoryCounts: db
        .prepare(
          'SELECT category AS name, COUNT(*) AS count FROM books WHERE active=1 GROUP BY category',
        )
        .all(),
    });
  });
  router.get('/books', (req, res) =>
    res.json(
      db
        .prepare('SELECT * FROM books WHERE active>=0 ORDER BY updated_at DESC')
        .all()
        .map((row) => {
          const { cost, threshold } = settings(row.id);
          return {
            ...toBook(row),
            threshold,
            ...(hasAdminPermission(req.user, 'catalog') ? { cost } : {}),
          };
        }),
    ),
  );
  router.post('/books', (req, res) => {
    const book = validate(bookSchema, req.body);
    const id = randomUUID();
    const now = new Date().toISOString();
    transaction(db, () => {
      checkBook(book);
      db.prepare('INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?)').run(
        id,
        book.title,
        book.category,
        book.price,
        book.originalPrice,
        0,
        1,
        book.featured ? 1 : 0,
        JSON.stringify({
          ...book,
          id,
          slug: id,
          sourceUrl: '',
          scrapedAt: null,
          rating: null,
          reviewCount: 0,
        }),
        now,
      );
      saveSettings(id, req.body);
      audit(db, req.user.email, 'book.created', id, { title: book.title });
    });
    res.status(201).json(toBook(db.prepare('SELECT * FROM books WHERE id=?').get(id)));
  });
  router.put('/books/:id', (req, res) => {
    const book = validate(bookSchema, req.body);
    const row = db.prepare('SELECT * FROM books WHERE id=? AND active>=0').get(req.params.id);
    if (!row) return res.status(404).json({ message: 'Không tìm thấy sách.' });
    const previous = JSON.parse(row.data);
    const before = toBook(row);
    const changes = Object.entries(book).flatMap(([field, after]) => {
      const old = before[field] ?? (typeof after === 'string' ? '' : undefined);
      if (old === after) return [];
      // These values can contain long passages or private URL parameters.
      return field === 'description' || field === 'image'
        ? [{ field }]
        : [{ field, before: old, after }];
    });
    if (previous.image !== book.image) delete previous.displayImage;
    transaction(db, () => {
      checkBook(book, previous);
      db.prepare(
        'UPDATE books SET title=?,category=?,price=?,original_price=?,featured=?,data=?,updated_at=? WHERE id=?',
      ).run(
        book.title,
        book.category,
        book.price,
        book.originalPrice,
        book.featured ? 1 : 0,
        JSON.stringify({ ...previous, ...book }),
        new Date().toISOString(),
        row.id,
      );
      saveSettings(row.id, req.body);
      audit(db, req.user.email, 'book.updated', row.id, {
        before: { title: row.title, price: row.price },
        after: { title: book.title, price: book.price },
        changes,
      });
    });
    res.json(toBook(db.prepare('SELECT * FROM books WHERE id=?').get(row.id)));
  });
  router.patch('/books/:id/visibility', (req, res) => {
    if (typeof req.body.active !== 'boolean')
      return res.status(400).json({ message: 'Trạng thái không hợp lệ.' });
    transaction(db, () => {
      const result = db
        .prepare('UPDATE books SET active=?,updated_at=? WHERE id=? AND active>=0')
        .run(req.body.active ? 1 : 0, new Date().toISOString(), req.params.id);
      if (!result.changes) throw Object.assign(new Error('Không tìm thấy sách.'), { status: 404 });
      audit(db, req.user.email, req.body.active ? 'book.restored' : 'book.archived', req.params.id);
    });
    res.json({ success: true });
  });
  router.delete('/books/:id', requireOwner, (req, res) => {
    const removed = transaction(db, () => {
      const book = db
        .prepare('SELECT title FROM books WHERE id=? AND active>=0')
        .get(req.params.id);
      if (!book) return false;
      // Keep the book row for historical orders and stock movements.
      db.prepare('UPDATE books SET active=-1,updated_at=? WHERE id=?').run(
        new Date().toISOString(),
        req.params.id,
      );
      db.prepare('UPDATE flash_sales SET active=0 WHERE book_id=?').run(req.params.id);
      audit(db, req.user.email, 'book.deleted', req.params.id, { title: book.title });
      return true;
    });
    if (!removed) return res.status(404).json({ message: 'Không tìm thấy sách.' });
    res.json({ success: true });
  });
  router.post('/books/:id/stock', (req, res) => {
    const { delta, reason } = validate(stockSchema, req.body);
    transaction(db, () => {
      const row = db
        .prepare('SELECT stock,title FROM books WHERE id=? AND active>=0')
        .get(req.params.id);
      if (!row) throw Object.assign(new Error('Không tìm thấy sách.'), { status: 404 });
      if (row.stock + delta < 0)
        throw Object.assign(new Error('Không thể xuất quá số lượng tồn kho.'), { status: 409 });
      db.prepare('UPDATE books SET stock=stock+?,updated_at=? WHERE id=?').run(
        delta,
        new Date().toISOString(),
        req.params.id,
      );
      movement(db, req.params.id, delta, reason, req.user.email);
      audit(db, req.user.email, 'inventory.adjusted', req.params.id, {
        title: row.title,
        delta,
        reason,
        before: row.stock,
        after: row.stock + delta,
      });
    });
    res.json({ success: true });
  });
  router.get('/orders', (req, res) => {
    const q = String(req.query.q || '')
      .normalize('NFC')
      .trim()
      .toLowerCase();
    const status = String(req.query.status || 'all');
    const page = Math.max(1, Math.min(1000000, parseInt(req.query.page, 10) || 1));
    const size = 20;
    const demo = req.query.demo === 'true' ? '1' : "id NOT LIKE 'DEMO-%'";
    const task = {
      returns:
        "EXISTS (SELECT 1 FROM order_returns r WHERE r.order_id=orders.id AND r.state IN ('requested','approved'))",
      refunds:
        "EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id=orders.id AND p.status='refund_required')",
      reports:
        "EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id=orders.id AND p.status='reported') AND orders.status<>'cancelled'",
    };
    const pending = Object.hasOwn(task, req.query.task) ? task[req.query.task] : '1';
    const filter =
      ' WHERE ' +
      demo +
      ' AND ' +
      pending +
      " AND (?='all' OR status=?) AND (?='' OR instr(lower(id),?) OR instr(lower(json_extract(customer,'$.phone')),?) OR instr(lower_vi(json_extract(customer,'$.name')),?) OR instr('hv-'||lower(substr(id,-6)),?))";
    const args = [status, status, q, q, q, q, q];
    const counts = Object.fromEntries(
      db
        .prepare('SELECT status,COUNT(*) n FROM orders WHERE ' + demo + ' GROUP BY status')
        .all()
        .map((r) => [r.status, r.n]),
    );
    const total = db.prepare('SELECT COUNT(*) n FROM orders' + filter).get(...args).n;
    const rows = db
      .prepare(
        'SELECT * FROM orders' + filter + ' ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?',
      )
      .all(...args, size, (page - 1) * size)
      .map((row) => toOrder(row, db));
    res.json({ items: rows, counts, total, pages: Math.ceil(total / size), page });
  });
  router.patch('/orders/:id/status', (req, res) => {
    const input = validate(orderStatusSchema, req.body);
    const cancellation =
      input.status === 'cancelled' ? { by: 'store', reason: input.reason } : undefined;
    res.json(changeOrderStatus(db, req.params.id, input.status, req.user.email, cancellation));
  });
  router.get('/inventory', (req, res) =>
    res.json(
      db
        .prepare(
          `SELECT m.*,b.title,CASE WHEN u.role='customer' THEN 'Khách hàng' ELSE u.name END AS actor_name FROM inventory_movements m
          JOIN books b ON b.id=m.book_id
          LEFT JOIN users u ON u.id=m.actor
          ORDER BY m.created_at DESC LIMIT 300`,
        )
        .all(),
    ),
  );
  router.get('/audit', (req, res) => {
    const { day, role, page, pageSize } = req.query;
    const start =
      typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
        ? Date.parse(`${day}T00:00:00+07:00`)
        : NaN;
    const startAt = Number.isFinite(start) ? new Date(start).toISOString() : null;
    if (
      day !== undefined &&
      (!startAt || new Date(start + 25200000).toISOString().slice(0, 10) !== day)
    )
      return res.status(400).json({ message: 'Ngày tra cứu không hợp lệ.' });
    if (role !== undefined && !['owner', 'staff', 'customer', 'system', 'unknown'].includes(role))
      return res.status(400).json({ message: 'Nhóm người thực hiện không hợp lệ.' });
    if (page !== undefined && (typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)))
      return res.status(400).json({ message: 'Trang nhật ký không hợp lệ.' });
    if (pageSize !== undefined && !['15', '30', '50', '200'].includes(pageSize))
      return res.status(400).json({ message: 'Số hoạt động mỗi trang không hợp lệ.' });
    const limit = Number(pageSize || 200);
    const endAt = startAt ? new Date(start + 86400000).toISOString() : null;
    return res.json(
      db
        .prepare(
          `
          WITH activity AS (
          SELECT log.id, log.actor, log.action, log.entity_id, log.details, log.created_at,
            log.rowid AS audit_order,
            COALESCE(actor_by_id.name, actor_by_email.name) AS actor_name,
            COALESCE(log.actor_role, CASE
              WHEN COALESCE(actor_by_id.role, actor_by_email.role) = 'admin' THEN
                CASE WHEN staff.user_id IS NULL THEN 'owner' ELSE 'staff' END
              WHEN COALESCE(actor_by_id.role, actor_by_email.role) = 'customer' OR log.actor = 'guest'
                THEN 'customer'
              WHEN log.actor IN ('system', 'sepay') THEN 'system'
              ELSE 'unknown' END) AS actor_role,
            COALESCE(book.title, sale_book.title, subject_user.name) AS entity_name
          FROM audit_logs log
          LEFT JOIN users actor_by_id ON actor_by_id.id = log.actor
          LEFT JOIN users actor_by_email ON actor_by_id.id IS NULL AND actor_by_email.email = log.actor
          LEFT JOIN staff_access staff ON staff.user_id = COALESCE(actor_by_id.id, actor_by_email.id)
          LEFT JOIN books book ON book.id = log.entity_id AND (
            log.action GLOB 'book.*' OR log.action GLOB 'inventory.*' OR log.action GLOB 'review.*'
          )
          LEFT JOIN flash_sales sale ON sale.id = log.entity_id AND log.action GLOB 'flash.*'
          LEFT JOIN books sale_book ON sale_book.id = sale.book_id
          LEFT JOIN users subject_user ON subject_user.id = log.entity_id AND (
            log.action GLOB 'staff.*' OR log.action GLOB 'customer.*'
          )
          ${startAt ? 'WHERE log.created_at >= ? AND log.created_at < ?' : ''}
          )
          SELECT id, actor, action, entity_id, details, created_at, actor_name, actor_role, entity_name
          FROM activity
          ${role ? 'WHERE actor_role = ?' : ''}
          ORDER BY created_at DESC, audit_order DESC LIMIT ? OFFSET ?
        `,
        )
        .all(
          ...(startAt ? [startAt, endAt] : []),
          ...(role ? [role] : []),
          page ? limit + 1 : limit,
          (Number(page || 1) - 1) * limit,
        )
        .map((v) => ({ ...v, details: JSON.parse(v.details) })),
    );
  });
  return router;
}
