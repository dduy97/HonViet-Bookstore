import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../server/db.js';
import { hash } from '../server/auth.js';
import { createApp } from '../server/app.js';
import { placeOrder, changeOrderStatus } from '../server/services/orders.js';

test('customers cancel only their orders before dispatch, restoring inventory once and preserving refunds', async () => {
  const db = openDatabase(':memory:');
  const now = new Date().toISOString();
  for (const id of ['reader', 'other']) {
    db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
      id,
      id,
      id + '@example.test',
      'unused',
      'customer',
      now,
    );
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(
      hash(id + '-session'),
      id,
      Date.now() + 60000,
    );
  }
  db.prepare('INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?)').run(
    'book',
    'Sách thử nghiệm',
    'Văn học',
    100000,
    120000,
    100,
    1,
    0,
    JSON.stringify({ image: '/covers/test.jpg' }),
    now,
  );
  const input = {
    customer: {
      name: 'Khách thử nghiệm',
      phone: '0901234567',
      address: '12 Đường Thử',
      city: 'Hồ Chí Minh',
    },
    items: [{ bookId: 'book', quantity: 2 }],
    note: '',
  };
  const stock = () => db.prepare('SELECT stock FROM books WHERE id=?').get('book').stock;
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const cancel = async (id, headers = {}, body = { reason: 'Đặt nhầm đơn' }) => {
    const response = await fetch(`${base}/api/orders/${id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  };
  const reader = { Cookie: 'book_session=reader-session' };
  try {
    const owned = placeOrder(db, input, randomUUID(), 'reader');
    assert.equal((await cancel(owned.order.id)).status, 404);
    assert.equal(
      (await cancel(owned.order.id, { Cookie: 'book_session=other-session' })).status,
      404,
    );
    assert.equal((await cancel(owned.order.id, { 'X-Order-Token': 'wrong' })).status, 404);
    assert.equal((await cancel(owned.order.id, reader, { reason: '' })).status, 400);
    assert.equal(
      (await cancel(owned.order.id, { ...reader, Origin: 'https://evil.example' })).status,
      403,
    );
    assert.equal(stock(), 98);
    const cancelled = await cancel(owned.order.id, reader);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.status, 'cancelled');
    assert.equal(cancelled.data.cancellation.reason, 'Đặt nhầm đơn');
    assert.equal(stock(), 100);
    assert.equal((await cancel(owned.order.id, reader)).status, 200);
    assert.equal(stock(), 100);
    const notices = await (
      await fetch(`${base}/api/account/notifications`, { headers: reader })
    ).json();
    assert.equal(notices.items.length, 1);
    assert.equal(notices.items[0].kind, 'order.cancelled');
    assert.match(notices.items[0].body, /Đặt nhầm đơn/);
    assert.equal(
      db
        .prepare("SELECT count(*) n FROM audit_logs WHERE entity_id=? AND action='order.status'")
        .get(owned.order.id).n,
      1,
    );
    const guest = placeOrder(db, input, randomUUID());
    changeOrderStatus(db, guest.order.id, 'confirmed', 'admin');
    assert.equal(
      (await cancel(guest.order.id, { 'X-Order-Token': guest.accessToken })).status,
      200,
    );
    assert.equal(stock(), 100);
    const shipped = placeOrder(db, input, randomUUID(), 'reader');
    const legacyKey = randomUUID();
    const legacyOrder = placeOrder(db, input, legacyKey);
    const legacyToken = hash(`order:${legacyKey}`);
    db.prepare('UPDATE orders SET access_hash=? WHERE id=?').run(
      hash(legacyToken),
      legacyOrder.order.id,
    );
    db.prepare("UPDATE order_payments SET method='qr' WHERE order_id=?").run(legacyOrder.order.id);
    for (const token of [legacyToken, legacyOrder.accessToken]) {
      assert.equal(
        (
          await fetch(`${base}/api/orders/${legacyOrder.order.id}`, {
            headers: { 'X-Order-Token': token },
          })
        ).status,
        200,
      );
    }
    assert.equal(
      (
        await fetch(`${base}/api/orders/${legacyOrder.order.id}/payment-report`, {
          method: 'POST',
          headers: { 'X-Order-Token': legacyOrder.accessToken },
        })
      ).status,
      200,
    );
    assert.equal(
      (await cancel(legacyOrder.order.id, { 'X-Order-Token': legacyOrder.accessToken })).status,
      200,
    );
    changeOrderStatus(db, shipped.order.id, 'confirmed', 'admin');
    changeOrderStatus(db, shipped.order.id, 'shipping', 'admin');
    assert.equal((await cancel(shipped.order.id, reader)).status, 409);
    assert.equal(stock(), 98);
    changeOrderStatus(db, shipped.order.id, 'completed', 'admin');
    assert.equal((await cancel(shipped.order.id, reader)).status, 409);
    const paid = placeOrder(db, input, randomUUID(), 'reader');
    db.prepare(
      "UPDATE order_payments SET method='qr',status='paid',paid_at=? WHERE order_id=?",
    ).run(now, paid.order.id);
    const refund = await cancel(paid.order.id, reader);
    assert.equal(refund.data.payment.status, 'refund_required');
    assert.ok(refund.data.timeline.some((event) => event.type === 'refund_required'));
    assert.equal(stock(), 98);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
