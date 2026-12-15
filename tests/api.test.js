import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';

test('API: catalog, auth boundaries, checkout, admin inventory and order workflow', async (t) => {
  const db = openDatabase(':memory:');
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    'admin-1',
    'Admin',
    'admin@example.com',
    bcrypt.hashSync('TestPassword123!', 4),
    'admin',
    new Date().toISOString(),
  );
  const book = {
    id: 'book-1',
    sku: '123456789',
    slug: 'nha-gia-kim',
    title: 'Nhà Giả Kim',
    category: 'Văn học',
    author: 'Paulo Coelho',
    image: '/covers/test.jpg',
    publisher: 'NXB',
    sourceUrl: 'https://www.fahasa.com/nha-gia-kim.html',
    scrapedAt: '2026-11-22T00:00:00Z',
    description: 'Sách thử nghiệm',
    rating: 4.8,
    reviewCount: 5,
  };
  db.prepare('INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?)').run(
    book.id,
    book.title,
    book.category,
    100000,
    120000,
    10,
    1,
    1,
    JSON.stringify(book),
    new Date().toISOString(),
  );
  const server = createApp(db, { VERIFY_SIGNUP_EMAIL: 'false' }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = async (url, options = {}) => {
    const response = await fetch(base + url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    return {
      status: response.status,
      data: await response.json(),
      cookie: response.headers.get('set-cookie'),
    };
  };
  let customerCookie, adminCookie, receipt;
  try {
    await t.test('catalog search supports Vietnamese without diacritics and sorting', async () => {
      const r = await request('/books?q=nha%20gia%20kim&sort=price-asc');
      assert.equal(r.status, 200);
      assert.equal(r.data.total, 1);
      const bySlug = await request('/books/nha-gia-kim');
      assert.equal(bySlug.data.id, book.id);
      assert.equal((await request('/books?sort=__proto__')).status, 200);
      assert.equal((await request('/books?sort=constructor')).status, 200);
      assert.equal((await request('/books/missing')).status, 404);
    });
    await t.test('anonymous visitors cannot read any admin data', async () => {
      for (const route of [
        '/admin/books',
        '/admin/orders',
        '/admin/overview',
        '/admin/customers',
        '/admin/audit',
        '/admin/inventory',
      ])
        assert.equal((await request(route)).status, 401);
    });
    await t.test(
      'registration cannot grant an admin role, passwords are hashed, cookies are HttpOnly',
      async () => {
        const r = await request('/auth/register', {
          method: 'POST',
          body: {
            name: 'Độc giả',
            email: 'reader@example.com',
            password: 'ReaderPassword123!',
            role: 'admin',
          },
        });
        assert.equal(r.status, 201);
        assert.equal(r.data.role, 'customer');
        assert.equal('password_hash' in r.data, false);
        assert.match(r.cookie, /HttpOnly/);
        assert.match(r.cookie, /SameSite=Strict/);
        customerCookie = r.cookie.split(';')[0];
        assert.equal(
          (await request('/admin/books', { headers: { Cookie: customerCookie } })).status,
          403,
        );
        const stored = db
          .prepare('SELECT password_hash FROM users WHERE email=?')
          .get('reader@example.com');
        assert.notEqual(stored.password_hash, 'ReaderPassword123!');
        assert.equal(
          (await request('/auth/me', { headers: { Cookie: customerCookie } })).data.email,
          'reader@example.com',
        );
      },
    );
    await t.test('admin login rejects incorrect credentials and grants admin access', async () => {
      assert.equal(
        (
          await request('/auth/login', {
            method: 'POST',
            body: { email: 'admin@example.com', password: 'wrong' },
          })
        ).status,
        401,
      );
      const r = await request('/auth/login', {
        method: 'POST',
        body: { email: 'admin@example.com', password: 'TestPassword123!' },
      });
      assert.equal(r.status, 200);
      adminCookie = r.cookie.split(';')[0];
      const readerLogin = await request('/auth/login', {
        method: 'POST',
        headers: { Cookie: adminCookie },
        body: { email: 'admin@example.com', password: 'TestPassword123!', readerOnly: true },
      });
      assert.equal(readerLogin.status, 403);
      assert.equal(readerLogin.cookie, null);
      assert.equal(
        (await request('/admin/overview', { headers: { Cookie: adminCookie } })).status,
        200,
      );
    });
    await t.test('cross-origin session mutations are rejected', async () => {
      const r = await request('/admin/books/book-1/visibility', {
        method: 'PATCH',
        headers: { Cookie: adminCookie, Origin: 'https://foreign.example' },
        body: { active: false },
      });
      assert.equal(r.status, 403);
    });
    await t.test(
      'checkout validates input and ignores client-supplied price and total',
      async () => {
        const body = {
          customer: {
            name: 'Khách kiểm thử',
            phone: '0901234567',
            email: 'reader@example.com',
            address: '123 Đường Thử Nghiệm',
            city: 'Hà Nội',
          },
          items: [{ bookId: 'book-1', quantity: 2, price: 1 }],
          note: 'Giao giờ hành chính',
          total: 2,
        };
        assert.equal(
          (
            await request('/orders', {
              method: 'POST',
              body,
              headers: { 'Idempotency-Key': randomUUID() },
            })
          ).status,
          201,
        );
        const key = randomUUID();
        const r = await request('/orders', {
          method: 'POST',
          body,
          headers: { Cookie: customerCookie, 'Idempotency-Key': key },
        });
        assert.equal(r.status, 201);
        assert.equal(r.data.order.total, 230000);
        receipt = r.data;
        const repeat = await request('/orders', {
          method: 'POST',
          body,
          headers: { Cookie: customerCookie, 'Idempotency-Key': key },
        });
        assert.equal(repeat.status, 200);
        assert.equal(repeat.data.order.id, receipt.order.id);
        const invalid = await request('/orders', {
          method: 'POST',
          body: { ...body, customer: { ...body.customer, phone: '123' } },
          headers: { 'Idempotency-Key': randomUUID() },
        });
        assert.equal(invalid.status, 400);
      },
    );
    await t.test('order details require the owner, admin or a private token', async () => {
      assert.equal((await request(`/orders/${receipt.order.id}`)).status, 404);
      assert.equal(
        (await request(`/orders/${receipt.order.id}`, { headers: { 'X-Order-Token': 'wrong' } }))
          .status,
        404,
      );
      assert.equal(
        (
          await request(`/orders/${receipt.order.id}`, {
            headers: { 'X-Order-Token': receipt.accessToken },
          })
        ).status,
        200,
      );
      assert.equal(
        (await request(`/orders/${receipt.order.id}`, { headers: { Cookie: customerCookie } }))
          .status,
        200,
      );
      assert.equal(
        (await request('/orders', { headers: { Cookie: customerCookie } })).data.length,
        1,
      );
    });
    await t.test('admin changes are validated and source provenance is preserved', async () => {
      const update = {
        ...book,
        title: 'Nhà Giả Kim - Kiểm thử',
        price: 105000,
        originalPrice: 120000,
        featured: true,
        description: 'Mô tả cập nhật để kiểm thử nhật ký.',
      };
      assert.equal(
        (
          await request('/admin/books/book-1', {
            method: 'PUT',
            headers: { Cookie: adminCookie },
            body: update,
          })
        ).status,
        200,
      );
      const reread = await request('/books/book-1');
      assert.equal(reread.data.sourceUrl, book.sourceUrl);
      assert.equal(reread.data.price, 105000);
      assert.equal(
        (
          await request('/admin/books/book-1/stock', {
            method: 'POST',
            headers: { Cookie: adminCookie },
            body: { delta: -999, reason: 'Xuất quá tồn kho' },
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await request('/admin/books/book-1/stock', {
            method: 'POST',
            headers: { Cookie: adminCookie },
            body: { delta: 5, reason: 'Nhập hàng kiểm thử' },
          })
        ).status,
        200,
      );
      const log = await request('/admin/audit', { headers: { Cookie: adminCookie } });
      const edited = log.data.find((entry) => entry.action === 'book.updated');
      assert.equal(edited.actor_name, 'Admin');
      assert.equal(edited.entity_name, update.title);
      assert.deepEqual(
        edited.details.changes.find(({ field }) => field === 'price'),
        {
          field: 'price',
          before: 100000,
          after: 105000,
        },
      );
      assert.deepEqual(
        edited.details.changes.find(({ field }) => field === 'description'),
        {
          field: 'description',
        },
      );
      const inventory = log.data.find((entry) => entry.action === 'inventory.adjusted');
      assert.equal(inventory.details.after - inventory.details.before, 5);
      const orderPlaced = log.data.find((entry) => entry.action === 'order.created');
      assert.equal(orderPlaced.actor_name, 'Độc giả');
    });
    await t.test('admin can archive and restore without losing the product', async () => {
      assert.equal(
        (
          await request('/admin/books/book-1/visibility', {
            method: 'PATCH',
            headers: { Cookie: adminCookie },
            body: { active: false },
          })
        ).status,
        200,
      );
      assert.equal((await request('/books/book-1')).status, 404);
      assert.equal(
        (
          await request('/admin/books/book-1/visibility', {
            method: 'PATCH',
            headers: { Cookie: adminCookie },
            body: { active: true },
          })
        ).status,
        200,
      );
      assert.equal((await request('/books/book-1')).status, 200);
    });
    await t.test('admin order lifecycle updates dashboard revenue only on completion', async () => {
      const before = (await request('/admin/overview', { headers: { Cookie: adminCookie } })).data;
      assert.equal(before.revenue, 0);
      assert.equal(
        (
          await request(`/admin/orders/${receipt.order.id}/status`, {
            method: 'PATCH',
            headers: { Cookie: adminCookie },
            body: { status: 'completed' },
          })
        ).status,
        409,
      );
      for (const status of ['confirmed', 'shipping', 'completed'])
        assert.equal(
          (
            await request(`/admin/orders/${receipt.order.id}/status`, {
              method: 'PATCH',
              headers: { Cookie: adminCookie },
              body: { status },
            })
          ).status,
          200,
        );
      const after = (await request('/admin/overview', { headers: { Cookie: adminCookie } })).data;
      assert.equal(after.revenue, receipt.order.total);
      assert.ok(
        (await request('/admin/audit', { headers: { Cookie: adminCookie } })).data.length > 0,
      );
    });
    await t.test('customer and book removal retain order history and remove access', async () => {
      const admin = { Cookie: adminCookie };
      const created = await request('/admin/customers', {
        method: 'POST',
        headers: admin,
        body: {
          name: 'Khách được tạo bởi admin',
          email: 'new.reader@example.test',
          password: 'InitialPassword9',
          phone: '0901234567',
          role: 'admin',
        },
      });
      assert.equal(created.status, 201);
      const newId = created.data.id;
      assert.equal(db.prepare('SELECT role FROM users WHERE id=?').get(newId).role, 'customer');
      assert.equal(
        (
          await request(`/admin/customers/${newId}`, {
            method: 'PATCH',
            headers: admin,
            body: { name: 'Khách đã cập nhật', phone: '0901234568' },
          })
        ).status,
        200,
      );
      const listed = (await request('/admin/customers', { headers: admin })).data.find(
        (entry) => entry.id === newId,
      );
      assert.equal(listed.name, 'Khách đã cập nhật');
      assert.equal(listed.phone, '0901234568');
      assert.equal(
        (await request('/admin/customers/admin-1', { method: 'DELETE', headers: admin })).status,
        404,
      );
      const customerId = receipt.order.user_id;
      const deletedIdentity = db.prepare('SELECT name,email FROM users WHERE id=?').get(customerId);
      const customerUri = `/admin/customers/${customerId}`;
      assert.equal(
        (await request(customerUri, { method: 'DELETE', headers: { Cookie: customerCookie } }))
          .status,
        403,
      );
      assert.equal((await request(customerUri, { method: 'DELETE', headers: admin })).status, 200);
      assert.equal((await request('/auth/me', { headers: { Cookie: customerCookie } })).data, null);
      assert.equal(db.prepare('SELECT 1 FROM users WHERE id=?').get(customerId), undefined);
      const deletionLog = (await request('/admin/audit', { headers: admin })).data.find(
        (entry) => entry.action === 'customer.deleted' && entry.entity_id === customerId,
      );
      assert.ok(deletionLog);
      assert.deepEqual(deletionLog.details, { ...deletedIdentity });
      assert.deepEqual(
        (await request(`/orders/${receipt.order.id}`, { headers: admin })).data.items,
        receipt.order.items,
      );
      assert.equal(
        (await request('/admin/books/book-1', { method: 'DELETE', headers: admin })).status,
        200,
      );
      assert.equal((await request('/books/book-1')).status, 404);
      assert.deepEqual((await request('/admin/books', { headers: admin })).data, []);
      assert.equal(
        (
          await request('/admin/books/book-1/visibility', {
            method: 'PATCH',
            headers: admin,
            body: { active: true },
          })
        ).status,
        404,
      );
      assert.ok(
        (await request('/admin/inventory', { headers: admin })).data.some(
          (event) => event.book_id === 'book-1',
        ),
      );
      assert.deepEqual(
        (await request(`/orders/${receipt.order.id}`, { headers: admin })).data.items,
        receipt.order.items,
      );
    });
    await t.test('logout revokes the session and unknown APIs return JSON 404', async () => {
      assert.equal(
        (await request('/auth/logout', { method: 'POST', headers: { Cookie: adminCookie } }))
          .status,
        200,
      );
      assert.equal(
        (await request('/admin/overview', { headers: { Cookie: adminCookie } })).status,
        401,
      );
      assert.equal((await request('/does-not-exist')).status, 404);
    });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
