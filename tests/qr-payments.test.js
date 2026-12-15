import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { BinaryBitmap, HybridBinarizer, RGBLuminanceSource, QRCodeReader } from '@zxing/library';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { hash } from '../server/auth.js';

test('a private payment QR image decodes to the original destination', async () => {
  const value = 'https://honviet.example/thanh-toan-qr/HV-ABC-123#token=' + 'a'.repeat(64);
  const png = await QRCode.toBuffer(value, { width: 360, margin: 4, errorCorrectionLevel: 'M' });
  const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
  const bitmap = new BinaryBitmap(
    new HybridBinarizer(
      new RGBLuminanceSource(new Uint8ClampedArray(data), info.width, info.height),
    ),
  );
  assert.equal(new QRCodeReader().decode(bitmap).getText(), value);
});

test('QR orders require bank configuration, preserve payment snapshot, enforce ownership and admin reconciliation', async () => {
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
      id + '@example.test',
      'unused',
      role,
      now,
    );
    const token = randomUUID();
    cookies[id] = 'book_session=' + token;
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token), id, Date.now() + 60000);
  }
  db.prepare('INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?)').run(
    'book',
    'Test book',
    'Test',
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
  const request = async (path, method = 'GET', body, role, headers = {}) => {
    const r = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(role ? { Cookie: cookies[role] } : {}),
        ...headers,
      },
      body: body && JSON.stringify(body),
    });
    return { status: r.status, data: await r.json() };
  };
  const input = {
    paymentMethod: 'qr',
    customer: {
      name: 'Test reader',
      phone: '0901234567',
      email: '',
      address: '123 Test street',
      city: 'Ha Noi',
    },
    items: [{ bookId: 'book', quantity: 1, expectedPrice: 100000 }],
  };
  const config = { bank: 'VCB', account: '1234567890', holder: 'TEST SHOP' };
  try {
    assert.equal((await request('/payment-config')).data.enabled, false);
    assert.equal(
      (await request('/orders', 'POST', input, 'reader', { 'Idempotency-Key': randomUUID() }))
        .status,
      409,
    );
    assert.equal(db.prepare('SELECT stock FROM books').get().stock, 30);
    assert.equal((await request('/admin/payment-config', 'PUT', config, 'reader')).status, 403);
    assert.equal(
      (await request('/admin/payment-config', 'PUT', { ...config, bank: 'FAKEBANK' }, 'admin'))
        .status,
      400,
    );
    assert.equal((await request('/admin/payment-config', 'PUT', config, 'admin')).status, 200);
    const key = randomUUID();
    const placed = await request('/orders', 'POST', input, 'reader', { 'Idempotency-Key': key });
    assert.equal(placed.status, 201);
    const { order, accessToken } = placed.data;
    assert.equal(order.payment.status, 'pending');
    assert.equal(order.payment.account, config.account);
    assert.equal(
      (await request('/orders', 'POST', input, 'reader', { 'Idempotency-Key': key })).data.order.id,
      order.id,
    );
    await request('/admin/payment-config', 'PUT', { ...config, account: '9876543210' }, 'admin');
    assert.equal(
      (await request('/orders/' + order.id, 'GET', undefined, 'reader')).data.payment.account,
      config.account,
    );
    assert.equal(
      (await request(`/orders/${order.id}/payment-report`, 'POST', {}, 'other')).status,
      404,
    );
    assert.equal(
      (
        await request(`/orders/${order.id}/payment-report`, 'POST', {}, undefined, {
          'X-Order-Token': accessToken,
        })
      ).data.payment.status,
      'reported',
    );
    assert.equal(
      (await request(`/admin/orders/${order.id}/payment`, 'PATCH', { confirmed: true }, 'reader'))
        .status,
      403,
    );
    await request(`/admin/orders/${order.id}/status`, 'PATCH', { status: 'confirmed' }, 'admin');
    assert.equal(
      (await request(`/admin/orders/${order.id}/status`, 'PATCH', { status: 'shipping' }, 'admin'))
        .status,
      409,
    );
    assert.equal(
      (await request(`/admin/orders/${order.id}/payment`, 'PATCH', { confirmed: true }, 'admin'))
        .data.payment.status,
      'paid',
    );
    await request(`/admin/orders/${order.id}/payment`, 'PATCH', { confirmed: true }, 'admin');
    assert.equal(
      db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action='payment.confirmed'").get().n,
      1,
    );
    assert.equal(
      (await request(`/orders/${order.id}/payment-report`, 'POST', {}, 'reader')).data.payment
        .status,
      'paid',
    );
    const updateUrl = `/admin/orders/${order.id}/status`;
    assert.equal((await request(updateUrl, 'PATCH', { status: 'cancelled' }, 'admin')).status, 400);
    assert.equal(
      (await request(`/orders/${order.id}`, 'GET', undefined, 'reader')).data.status,
      'confirmed',
    );
    const reason = 'Cửa hàng không đủ sách để giao.';
    const cancelled = await request(
      updateUrl,
      'PATCH',
      { status: 'cancelled', reason: `  ${reason}  ` },
      'admin',
    );
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.payment.status, 'refund_required');
    const readerOrders = await request('/orders', 'GET', undefined, 'reader');
    const customerOrder = readerOrders.data.find((entry) => entry.id === order.id);
    assert.equal(customerOrder.cancellation.by, 'store');
    assert.equal(customerOrder.cancellation.reason, reason);
    assert.equal(
      (await request(`/admin/orders/${order.id}/payment`, 'PATCH', { confirmed: true }, 'admin'))
        .status,
      409,
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});

test('profile persists, password change checks current password and revokes other sessions', async () => {
  const db = openDatabase(':memory:');
  const oldPassword = 'ReaderOld123';
  const now = new Date().toISOString();
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    'reader',
    'Test reader',
    'reader@example.test',
    await bcrypt.hash(oldPassword, 4),
    'customer',
    now,
  );
  const active = randomUUID(),
    other = randomUUID();
  for (const token of [active, other])
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(
      hash(token),
      'reader',
      Date.now() + 60000,
    );
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = async (path, method = 'GET', body, token = active) => {
    const r = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: 'book_session=' + token },
      body: body && JSON.stringify(body),
    });
    return { status: r.status, data: await r.json() };
  };
  try {
    const profile = {
      name: 'New reader',
      phone: '0901234567',
      gender: 'female',
      birthday: '2000-01-02',
    };
    assert.equal((await request('/account/profile', 'PATCH', profile)).status, 200);
    assert.equal((await request('/account/profile')).data.phone, profile.phone);
    assert.equal(
      (
        await request('/account/password', 'POST', {
          currentPassword: 'wrong',
          newPassword: 'NewPassword123',
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request('/account/password', 'POST', {
          currentPassword: oldPassword,
          newPassword: '界'.repeat(30),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request('/account/password', 'POST', {
          currentPassword: oldPassword,
          newPassword: 'NewPassword123',
        })
      ).status,
      200,
    );
    assert.ok(
      await bcrypt.compare(
        'NewPassword123',
        db.prepare('SELECT password_hash FROM users').get().password_hash,
      ),
    );
    assert.equal((await request('/auth/me', 'GET', undefined, other)).data, null);
    assert.equal((await request('/auth/me')).data.id, 'reader');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
