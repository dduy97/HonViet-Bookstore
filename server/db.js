import 'dotenv/config';
import { notifyAccount } from './services/notifications.js';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';

export function openDatabase(filename = process.env.DATABASE_PATH || './data/bookstore.sqlite') {
  if (filename !== ':memory:') mkdirSync(dirname(resolve(filename)), { recursive: true });
  const db = new DatabaseSync(filename);
  db.function('lower_vi', { deterministic: true }, (v) =>
    String(v ?? '')
      .normalize('NFC')
      .toLocaleLowerCase('vi'),
  );
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer', created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL, requested_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS password_recovery_codes (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS email_changes (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('support','email')),
      new_email TEXT NOT NULL COLLATE NOCASE, receipt_hash TEXT, token_hash TEXT UNIQUE,
      created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS email_changes_owner ON email_changes(user_id);
    CREATE INDEX IF NOT EXISTS email_changes_expiry ON email_changes(expires_at);
    CREATE TRIGGER IF NOT EXISTS invalidate_email_changes
    AFTER UPDATE OF password_hash,email,role ON users
    BEGIN DELETE FROM email_changes WHERE user_id=OLD.id; END;
    CREATE TABLE IF NOT EXISTS staff_access (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      permissions TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
    );
    CREATE TABLE IF NOT EXISTS auth_flows (
      token_hash TEXT PRIMARY KEY, purpose TEXT NOT NULL, scope TEXT NOT NULL,
      data TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS auth_flows_expires ON auth_flows(expires_at);
    CREATE TABLE IF NOT EXISTS passkeys (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rp_id TEXT NOT NULL, public_key BLOB NOT NULL, counter INTEGER NOT NULL,
      transports TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS passkeys_owner ON passkeys(user_id, rp_id);
    CREATE TABLE IF NOT EXISTS google_identities (
      subject TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS books (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0),
      original_price INTEGER NOT NULL, stock INTEGER NOT NULL CHECK(stock>=0), active INTEGER NOT NULL DEFAULT 1,
      featured INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS books_category ON books(category,active);
    CREATE TABLE IF NOT EXISTS categories (
      name TEXT PRIMARY KEY, name_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS category_overrides (name TEXT PRIMARY KEY, current_name TEXT);
    CREATE TABLE IF NOT EXISTS book_reviews (
      book_id TEXT NOT NULL REFERENCES books(id), user_id TEXT NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), body TEXT NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(book_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS review_moderation (
      book_id TEXT NOT NULL, user_id TEXT NOT NULL, status TEXT NOT NULL
        CHECK(status IN ('published','pending','hidden')),
      reasons TEXT NOT NULL DEFAULT '[]', image BLOB, revision TEXT NOT NULL,
      PRIMARY KEY(book_id,user_id),
      FOREIGN KEY(book_id,user_id) REFERENCES book_reviews(book_id,user_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), access_hash TEXT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL,
      customer TEXT NOT NULL, items TEXT NOT NULL, subtotal INTEGER NOT NULL, shipping INTEGER NOT NULL,
      total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS orders_created ON orders(created_at);
    CREATE TABLE IF NOT EXISTS coupons (
      code TEXT PRIMARY KEY, kind TEXT NOT NULL, value INTEGER NOT NULL,
      minimum INTEGER NOT NULL, usage_limit INTEGER NOT NULL, starts_at TEXT NOT NULL,
      ends_at TEXT, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS order_terms (
      order_id TEXT PRIMARY KEY REFERENCES orders(id),
      coupon_code TEXT REFERENCES coupons(code), discount INTEGER NOT NULL,
      delivery TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS order_terms_coupon ON order_terms(coupon_code);
    CREATE TABLE IF NOT EXISTS order_payments (
      order_id TEXT PRIMARY KEY REFERENCES orders(id), method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', reference TEXT NOT NULL,
      bank TEXT, account TEXT, holder TEXT, reported_at TEXT, paid_at TEXT, confirmed_by TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS order_payment_reference ON order_payments(reference) WHERE method='qr';
    CREATE TABLE IF NOT EXISTS bank_transactions (
      id TEXT PRIMARY KEY, order_id TEXT REFERENCES orders(id), amount INTEGER NOT NULL,
      received_at TEXT NOT NULL, outcome TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS customer_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id), phone TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '', birthday TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS account_avatars (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      version TEXT NOT NULL, image BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS shop_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS customer_addresses (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
      label TEXT NOT NULL, recipient TEXT NOT NULL, phone TEXT NOT NULL,
      city TEXT NOT NULL, address TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS customer_addresses_user ON customer_addresses(user_id);
    CREATE TABLE IF NOT EXISTS flash_sales (
      id TEXT PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id),
      price INTEGER NOT NULL, quota INTEGER NOT NULL, starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS flash_sales_book ON flash_sales(book_id, starts_at, ends_at);
    CREATE TABLE IF NOT EXISTS inventory_movements (
      id TEXT PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id), delta INTEGER NOT NULL,
      reason TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, entity_id TEXT NOT NULL,
      details TEXT NOT NULL, created_at TEXT NOT NULL, actor_role TEXT
    );
    CREATE INDEX IF NOT EXISTS audit_entity_time ON audit_logs(entity_id,created_at);
    CREATE INDEX IF NOT EXISTS audit_time ON audit_logs(created_at);
    CREATE TABLE IF NOT EXISTS account_notifications (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, href TEXT NOT NULL,
      created_at TEXT NOT NULL, read_at TEXT, event_key TEXT UNIQUE
    );
    CREATE INDEX IF NOT EXISTS notifications_owner ON account_notifications(user_id,created_at);
    CREATE TABLE IF NOT EXISTS order_ops (order_id TEXT PRIMARY KEY REFERENCES orders(id), expires_at TEXT, cost INTEGER, refunded_at TEXT, refund_ref TEXT UNIQUE);
    UPDATE order_payments SET method='free',status='paid',bank=NULL,account=NULL,holder=NULL
    WHERE status='pending' AND method IN ('qr','cod') AND order_id IN
      (SELECT id FROM orders WHERE total=0 AND status IN ('pending','confirmed'));
    CREATE INDEX IF NOT EXISTS qr_deadlines ON order_ops(expires_at);
    CREATE TABLE IF NOT EXISTS order_returns (order_id TEXT PRIMARY KEY REFERENCES orders(id), kind TEXT NOT NULL, reason TEXT NOT NULL,state TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS book_settings (book_id TEXT PRIMARY KEY REFERENCES books(id), cost INTEGER, threshold INTEGER NOT NULL DEFAULT 10);
    CREATE TABLE IF NOT EXISTS coupon_rules (code TEXT PRIMARY KEY REFERENCES coupons(code), scope TEXT NOT NULL, recipient TEXT REFERENCES users(id) ON DELETE SET NULL, per_user INTEGER);
    CREATE TABLE IF NOT EXISTS signup_codes (email TEXT PRIMARY KEY, digest TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS review_violations (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      attempts INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
    );
  `);
  if (
    !db
      .prepare('PRAGMA table_info(password_recovery_codes)')
      .all()
      .some(({ name }) => name === 'attempts')
  )
    db.exec('ALTER TABLE password_recovery_codes ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0');
  const hasCategoryParent = () =>
    db
      .prepare('PRAGMA table_info(categories)')
      .all()
      .some(({ name }) => name === 'parent_name');
  if (!hasCategoryParent())
    transaction(db, () => {
      if (!hasCategoryParent()) db.exec('ALTER TABLE categories ADD COLUMN parent_name TEXT');
    });
  const hasAuditRole = () =>
    db
      .prepare('PRAGMA table_info(audit_logs)')
      .all()
      .some(({ name }) => name === 'actor_role');
  if (!hasAuditRole())
    transaction(db, () => {
      if (!hasAuditRole()) db.exec('ALTER TABLE audit_logs ADD COLUMN actor_role TEXT');
    });
  return db;
}

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function audit(db, actor, action, entityId, details = {}) {
  const actorRole = ['guest', 'system', 'sepay'].includes(actor)
    ? actor === 'guest'
      ? 'customer'
      : 'system'
    : (db
        .prepare(
          `
        SELECT CASE WHEN u.role='admin' THEN
          CASE WHEN staff.user_id IS NULL THEN 'owner' ELSE 'staff' END
          ELSE 'customer' END AS role
        FROM users u LEFT JOIN staff_access staff ON staff.user_id=u.id
        WHERE u.id=? OR u.email=?
      `,
        )
        .get(actor, actor)?.role ?? null);
  db.prepare(
    `INSERT INTO audit_logs (id, actor, action, entity_id, details, created_at, actor_role)
    VALUES (?,?,?,?,?,?,?)`,
  ).run(
    randomUUID(),
    actor,
    action,
    entityId,
    JSON.stringify(details),
    new Date().toISOString(),
    actorRole,
  );
}
export function movement(db, bookId, delta, reason, actor) {
  if (delta < 0) {
    const book = db
      .prepare(
        'SELECT title,stock,COALESCE(threshold,10) AS threshold FROM books LEFT JOIN book_settings ON book_id=id WHERE id=? AND active=1',
      )
      .get(bookId);
    if (book && book.stock < book.threshold && book.stock - delta >= book.threshold) {
      const recipients = db
        .prepare(
          "SELECT u.id FROM users u LEFT JOIN staff_access s ON u.id=s.user_id WHERE u.role='admin' AND (s.user_id IS NULL OR (s.active=1 AND EXISTS(SELECT 1 FROM json_each(s.permissions) WHERE value='inventory')))",
        )
        .all();
      for (const { id } of recipients)
        notifyAccount(db, id, {
          kind: 'stock.low',
          title: 'Sách sắp hết hàng',
          body:
            book.title + ' còn ' + book.stock + ' cuốn, dưới ngưỡng ' + book.threshold + ' cuốn.',
          href: '/admin/kho',
        });
    }
  }
  db.prepare('INSERT INTO inventory_movements VALUES (?,?,?,?,?,?)').run(
    randomUUID(),
    bookId,
    delta,
    reason,
    actor,
    new Date().toISOString(),
  );
}
export function toBook(row) {
  return {
    ...JSON.parse(row.data),
    id: row.id,
    title: row.title,
    category: row.category,
    price: row.price,
    originalPrice: row.original_price,
    stock: row.stock,
    active: row.active === 1,
    featured: !!row.featured,
    updatedAt: row.updated_at,
  };
}
export function toOrder(row, db) {
  const { access_hash, idempotency_key, request_hash, ...safe } = row;
  const terms = db?.prepare('SELECT * FROM order_terms WHERE order_id=?').get(row.id);
  const payment = db?.prepare('SELECT * FROM order_payments WHERE order_id=?').get(row.id);
  const ops = db
    ?.prepare('SELECT expires_at,refunded_at FROM order_ops WHERE order_id=?')
    .get(row.id);
  const afterSale = db
    ?.prepare('SELECT kind,reason,state,note,updated_at FROM order_returns WHERE order_id=?')
    .get(row.id);
  const timeline = [{ type: 'status', status: 'pending', at: row.created_at }];
  let cancellation = null;
  const statusChanges =
    db
      ?.prepare(
        `SELECT details,created_at FROM audit_logs
    WHERE entity_id=? AND action='order.status' ORDER BY created_at,rowid`,
      )
      .all(row.id) || [];
  for (const change of statusChanges) {
    const { to, cancellation: detail } = JSON.parse(change.details);
    if (to === 'cancelled' && detail) cancellation = { ...detail, at: change.created_at };
    if (to) timeline.push({ type: 'status', status: to, at: change.created_at });
  }
  if (!statusChanges.length && row.status !== 'pending')
    timeline.push({ type: 'status', status: row.status, at: row.updated_at });
  if (payment?.reported_at) timeline.push({ type: 'payment_reported', at: payment.reported_at });
  if (payment?.paid_at) timeline.push({ type: 'payment_received', at: payment.paid_at });
  if (ops?.refunded_at) timeline.push({ type: 'refunded', at: ops.refunded_at });
  if (payment?.status === 'refund_required' || ops?.refunded_at)
    timeline.push({
      type: 'refund_required',
      at: [
        payment?.paid_at,
        row.updated_at,
        afterSale?.state === 'returned' ? afterSale.updated_at : null,
      ]
        .filter(Boolean)
        .sort()
        .at(-1),
    });
  timeline.sort((a, b) => a.at.localeCompare(b.at));
  return {
    ...safe,
    afterSale: afterSale || null,
    expiresAt: payment?.status === 'pending' && row.status !== 'cancelled' ? ops?.expires_at : null,
    refundedAt: ops?.refunded_at,
    customer: JSON.parse(row.customer),
    items: JSON.parse(row.items),
    discount: terms?.discount ?? 0,
    couponCode: terms?.coupon_code ?? null,
    delivery: terms ? JSON.parse(terms.delivery) : null,
    timeline,
    cancellation,
    payment: payment
      ? {
          method: payment.method,
          status: payment.status,
          reference: payment.reference,
          bank: payment.bank,
          account: payment.account,
          holder: payment.holder,
          reportedAt: payment.reported_at,
          paidAt: payment.paid_at,
        }
      : { method: 'cod', status: row.status === 'completed' ? 'paid' : 'pending' },
  };
}
function insertSeedBooks(db, books) {
  return transaction(db, () => {
    const insert = db.prepare(`
      INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING
    `);
    let count = 0;
    for (const book of books) {
      const result = insert.run(
        book.id,
        book.title,
        book.category,
        book.price,
        book.originalPrice,
        book.stock,
        1,
        book.featured ? 1 : 0,
        JSON.stringify(book),
        new Date().toISOString(),
      );
      if (!result.changes) continue;
      count++;
      movement(
        db,
        book.id,
        book.stock,
        'Khởi tạo kho nội bộ (không phải tồn kho Fahasa)',
        'system',
      );
    }
    return count;
  });
}

export function initializeDatabase(db) {
  if (!db.prepare('SELECT id FROM users WHERE role=?').get('admin')) {
    const password = process.env.ADMIN_PASSWORD || randomBytes(15).toString('base64url');
    const email = process.env.ADMIN_EMAIL || 'admin@honviet.local';
    db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
      randomUUID(),
      'Quản trị viên',
      email,
      bcrypt.hashSync(password, 12),
      'admin',
      new Date().toISOString(),
    );
    if (!process.env.ADMIN_PASSWORD) {
      mkdirSync('data', { recursive: true });
      writeFileSync(
        'data/admin-bootstrap.txt',
        `Local admin account\nEmail: ${email}\nPassword: ${password}\nKeep this file private. Generated only at first start.\n`,
      );
      console.log('Admin credentials generated in data/admin-bootstrap.txt');
    }
  }
  if (
    !db.prepare('SELECT COUNT(*) AS count FROM books').get().count &&
    existsSync('data/books.json')
  ) {
    const books = JSON.parse(readFileSync('data/books.json', 'utf8'));
    console.log(`Seeded ${insertSeedBooks(db, books)} books from Fahasa metadata.`);
  }
  if (existsSync('data/book-expansion.json')) {
    const { books } = JSON.parse(readFileSync('data/book-expansion.json', 'utf8'));
    const inserted = insertSeedBooks(db, books);
    if (inserted) console.log(`Imported ${inserted} additional books.`);
  }
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare(
    `INSERT OR IGNORE INTO coupons VALUES
    ('HONVIET10','percent',10,150000,200,'2020-01-01T00:00:00.000Z',NULL,1),
    ('GIAOSACH','shipping',0,100000,200,'2020-01-01T00:00:00.000Z',NULL,1)`,
  ).run();
  if (existsSync('data/book-covers.json')) {
    const { entries } = JSON.parse(readFileSync('data/book-covers.json', 'utf8'));
    for (const [id, entry] of Object.entries(entries)) {
      db.prepare(
        "UPDATE books SET data=json_set(data,'$.displayImage',?) WHERE id=? AND json_extract(data,'$.image')=?",
      ).run(entry.image, id, entry.original);
    }
  }
  if (existsSync('data/book-galleries.json')) {
    const { entries } = JSON.parse(readFileSync('data/book-galleries.json', 'utf8'));
    transaction(db, () => {
      const update = db.prepare(`
        UPDATE books SET data=json_set(data,'$.gallery',json(?),'$.galleryFetchedAt',?)
        WHERE id=? AND json_extract(data,'$.sourceUrl')=?
          AND COALESCE(json_extract(data,'$.galleryFetchedAt'),'') < ?
      `);
      for (const [id, { images, sourceUrl, fetchedAt }] of Object.entries(entries)) {
        update.run(JSON.stringify(images), fetchedAt, id, sourceUrl, fetchedAt);
      }
    });
  }
  if (existsSync('data/book-enrichment.json')) {
    const { entries } = JSON.parse(readFileSync('data/book-enrichment.json', 'utf8'));
    transaction(db, () => {
      const update = db.prepare(`
        UPDATE books SET data=json_patch(data, json(?))
        WHERE id=? AND json_extract(data,'$.sourceUrl')=?
          AND (json_extract(data,'$.enrichedAt') IS NULL OR json_extract(data,'$.enrichedAt') < ?)
          AND CASE WHEN json_array_length(?) > 0 THEN EXISTS(
              SELECT 1 FROM json_each(?) AS previous
              WHERE previous.value = COALESCE(json_extract(data,'$.description'),'')
            )
            ELSE NOT EXISTS(SELECT 1 FROM audit_logs WHERE entity_id=books.id AND action='book.updated')
          END
      `);
      for (const [id, entry] of Object.entries(entries)) {
        const {
          description,
          extraDetails,
          enrichedAt,
          sourceUrl,
          replacesDescription = null,
          replacesDescriptions = replacesDescription === null ? [] : [replacesDescription],
        } = entry;
        const previousDescriptions = JSON.stringify(replacesDescriptions);
        update.run(
          JSON.stringify({ description, extraDetails, enrichedAt }),
          id,
          sourceUrl,
          enrichedAt,
          previousDescriptions,
          previousDescriptions,
        );
      }
    });
  }
}
