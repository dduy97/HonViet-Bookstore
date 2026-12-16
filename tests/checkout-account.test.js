import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { hash } from '../server/auth.js';

test('coupons, shipping quotes and private address management work through API', async () => {
  const db = openDatabase(':memory:');
  const now = new Date().toISOString();
  const cookies = {};
  for (const [id, role] of [
    ['admin', 'admin'],
    ['reader', 'customer'],
    ['other', 'customer'],
  ]) {
    db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
      id,
      id,
      id + '@example.com',
      'unused',
      role,
      now,
    );
    const token = randomUUID();
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token), id, Date.now() + 60000);
    cookies[id] = 'book_session=' + token;
  }
  db.prepare('INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?)').run(
    'book',
    'Sách kiểm thử',
    'Văn học',
    100000,
    120000,
    30,
    1,
    0,
    JSON.stringify({ image: '/covers/test.jpg' }),
    now,
  );
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = async (route, method = 'GET', body, role, headers = {}) => {
    const response = await fetch(base + route, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(role && { Cookie: cookies[role] }),
        ...headers,
      },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  };
  const coupon = {
    code: 'SAVE10',
    kind: 'percent',
    value: 10,
    minimum: 150000,
    limit: 1,
    endsAt: null,
  };
  const items = [{ bookId: 'book', quantity: 2, expectedPrice: 100000 }];
  const customer = {
    name: 'Độc giả kiểm thử',
    phone: '0901234567',
    email: '',
    city: 'Hà Nội',
    address: '123 Đường kiểm thử',
  };
  try {
    assert.equal((await request('/admin/coupons', 'POST', coupon, 'reader')).status, 403);
    assert.equal((await request('/admin/coupons', 'POST', coupon, 'admin')).status, 201);
    assert.equal((await request('/admin/coupons', 'POST', coupon, 'admin')).status, 409);
    assert.equal(
      (
        await request('/orders/quote', 'POST', {
          items: [{ bookId: 'book', quantity: 1 }],
          couponCode: 'SAVE10',
        })
      ).status,
      409,
    );
    const quote = await request('/orders/quote', 'POST', {
      items,
      city: 'Hà Nội',
      couponCode: 'SAVE10',
      deliveryMethod: 'express',
    });
    assert.equal(quote.status, 200);
    assert.equal(quote.data.total, 229000);
    assert.equal(quote.data.discount, 20000);
    assert.equal(quote.data.shipping, 49000);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 0);
    assert.equal(
      (await request('/orders/quote', 'POST', { items, city: 'Huế', deliveryMethod: 'express' }))
        .status,
      400,
    );
    assert.equal(
      (await request('/orders/quote', 'POST', { items, couponCode: 'UNKNOWN' })).status,
      409,
    );
    const input = {
      customer,
      items,
      couponCode: 'SAVE10',
      deliveryMethod: 'express',
      expectedTotal: quote.data.total,
    };
    assert.equal(
      (
        await request('/orders', 'POST', { ...input, expectedTotal: 1 }, 'reader', {
          'Idempotency-Key': randomUUID(),
        })
      ).status,
      409,
    );
    const tooLong = '09012345678';
    const invalidOrder = await request(
      '/orders',
      'POST',
      { ...input, customer: { ...customer, phone: tooLong } },
      'reader',
      { 'Idempotency-Key': randomUUID() },
    );
    assert.equal(invalidOrder.status, 400);
    assert.match(invalidOrder.data.message, /10 chữ số/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM orders').get().n, 0);
    const key = randomUUID();
    const placed = await request('/orders', 'POST', input, 'reader', { 'Idempotency-Key': key });
    assert.equal(placed.status, 201);
    assert.equal(placed.data.order.couponCode, 'SAVE10');
    assert.equal(placed.data.order.delivery.id, 'express');
    assert.equal(
      (await request('/orders', 'POST', input, 'reader', { 'Idempotency-Key': key })).status,
      200,
    );
    assert.equal(
      (await request('/orders/quote', 'POST', { items, couponCode: 'SAVE10' })).status,
      409,
    );
    assert.equal(
      (await request('/orders/' + placed.data.order.id, 'GET', undefined, 'reader')).data.discount,
      20000,
    );
    assert.equal(
      (
        await request(
          '/admin/orders/' + placed.data.order.id + '/status',
          'PATCH',
          { status: 'cancelled', reason: 'Khách đề nghị đổi đơn.' },
          'admin',
        )
      ).status,
      200,
    );
    assert.equal(
      (await request('/orders/quote', 'POST', { items, couponCode: 'SAVE10' })).status,
      200,
    );
    assert.equal(
      (await request('/admin/coupons/SAVE10', 'PATCH', { active: false }, 'admin')).status,
      200,
    );
    assert.equal(
      (await request('/orders/quote', 'POST', { items, couponCode: 'SAVE10' })).status,
      409,
    );
    assert.equal(
      (
        await request(
          '/admin/coupons',
          'POST',
          { ...coupon, code: 'FREESHIP', kind: 'shipping', value: 0 },
          'admin',
        )
      ).status,
      201,
    );
    const free = await request('/orders/quote', 'POST', {
      items,
      city: 'Hà Nội',
      couponCode: 'FREESHIP',
      deliveryMethod: 'express',
    });
    assert.equal(free.data.total, 200000);
    assert.equal(free.data.shipping, 0);

    const entry = {
      label: 'Nhà riêng',
      recipient: customer.name,
      phone: customer.phone,
      city: customer.city,
      address: customer.address,
    };
    assert.equal((await request('/account/addresses')).status, 401);
    const badProfile = { name: customer.name, phone: tooLong };
    assert.equal((await request('/account/profile', 'PATCH', badProfile, 'reader')).status, 400);
    assert.equal(
      (await request('/admin/customers/reader', 'PATCH', badProfile, 'admin')).status,
      400,
    );
    assert.equal(
      (
        await request(
          '/admin/customers',
          'POST',
          {
            ...badProfile,
            email: 'new@example.com',
            password: 'Example-123456',
          },
          'admin',
        )
      ).status,
      400,
    );
    for (const phone of [tooLong, '090123456', '+840901234567', '090123456a', '1901234567', '']) {
      assert.equal(
        (await request('/account/addresses', 'POST', { ...entry, phone }, 'reader')).status,
        400,
      );
    }
    const saved = await request(
      '/account/addresses',
      'POST',
      { ...entry, phone: '+84 901 234 567' },
      'reader',
    );
    assert.equal(saved.status, 201);
    assert.equal(
      (
        await request(
          '/account/addresses/' + saved.data.id,
          'PUT',
          { ...entry, phone: tooLong },
          'reader',
        )
      ).status,
      400,
    );
    assert.equal(
      (await request('/account/addresses', 'GET', undefined, 'reader')).data[0].phone,
      customer.phone,
    );
    assert.equal(
      (await request('/account/profile', 'PATCH', { ...badProfile, phone: '' }, 'reader')).status,
      200,
    );
    assert.equal((await request('/account/addresses', 'GET', undefined, 'other')).data.length, 0);
    assert.equal(
      (await request('/account/addresses/' + saved.data.id, 'PUT', entry, 'other')).status,
      404,
    );
    assert.equal(
      (await request('/account/addresses/' + saved.data.id, 'DELETE', undefined, 'other')).status,
      404,
    );
    assert.equal(
      (
        await request(
          '/account/addresses/' + saved.data.id,
          'PUT',
          { ...entry, label: 'Văn phòng' },
          'reader',
        )
      ).status,
      200,
    );
    assert.equal(
      (await request('/account/profile', 'PATCH', { name: 'Tên mới', role: 'admin' }, 'reader'))
        .data.role,
      'customer',
    );
    assert.equal((await request('/auth/me', 'GET', undefined, 'reader')).data.name, 'Tên mới');
    assert.equal(
      (await request('/account/addresses/' + saved.data.id, 'DELETE', undefined, 'reader')).status,
      200,
    );
    assert.equal((await request('/account/addresses', 'GET', undefined, 'reader')).data.length, 0);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
