import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { hash } from '../server/auth.js';

test('admin upload persists a decoded cover, and flash price and quota follow orders', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'fahasa-media-test-'));
  process.env.UPLOAD_PATH = directory;
  const db = openDatabase(':memory:');
  const token = randomUUID();
  const cookie = { Cookie: 'book_session=' + token };
  const now = new Date().toISOString();
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    'admin',
    'Admin',
    'test@example.com',
    'unused',
    'admin',
    now,
  );
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token), 'admin', Date.now() + 60000);
  db.prepare('INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?)').run(
    'book',
    'Sách thử nghiệm',
    'Văn học',
    100000,
    120000,
    20,
    1,
    0,
    JSON.stringify({
      image: '/covers/sample.jpg',
      displayImage: '/book-covers/old.webp',
      slug: 'sample',
    }),
    now,
  );
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const binary = { 'Content-Type': 'application/octet-stream' };
  const json = (url, method, data, headers = {}) =>
    fetch(base + url, {
      method,
      body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json', ...headers },
    });
  const sale = {
    bookId: 'book',
    price: 75000,
    quota: 2,
    startsAt: new Date(Date.now() - 60000).toISOString(),
    endsAt: new Date(Date.now() + 60000).toISOString(),
  };
  const customer = {
    name: 'Độc giả thử',
    email: '',
    phone: '0901234567',
    city: 'Hà Nội',
    address: '123 Đường thử nghiệm',
  };
  const place = (quantity, expectedPrice, key = randomUUID()) =>
    json(
      '/api/orders',
      'POST',
      {
        customer,
        items: [{ bookId: 'book', quantity, expectedPrice }],
      },
      { 'Idempotency-Key': key },
    );
  const book = async () => fetch(base + '/api/books/book').then((res) => res.json());
  try {
    const png = await sharp({ create: { width: 30, height: 44, channels: 3, background: 'red' } })
      .png()
      .toBuffer();
    const upload = (body, headers) =>
      fetch(base + '/api/admin/media', {
        method: 'POST',
        body,
        headers: { ...binary, ...headers },
      });
    assert.equal((await upload(png)).status, 401);
    assert.equal((await upload(Buffer.from('not an image'), cookie)).status, 400);
    const saved = await upload(png, cookie);
    assert.equal(saved.status, 201);
    const { image } = await saved.json();
    assert.equal((await fetch(base + image)).headers.get('content-type'), 'image/webp');
    const updated = await json(
      '/api/admin/books/book',
      'PUT',
      {
        title: 'Sách thử nghiệm',
        category: 'Văn học',
        price: 100000,
        originalPrice: 120000,
        image,
      },
      cookie,
    );
    assert.equal(updated.status, 200);
    assert.equal((await book()).image, image);
    assert.equal((await book()).displayImage, undefined);
    const urlUpdated = await json(
      '/api/admin/books/book',
      'PUT',
      {
        title: 'Sách thử nghiệm',
        category: 'Văn học',
        price: 100000,
        originalPrice: 120000,
        image: 'https://example.com/cover.jpg',
      },
      cookie,
    );
    assert.equal(urlUpdated.status, 200);
    assert.equal((await book()).image, 'https://example.com/cover.jpg');

    const offer = await json('/api/admin/flash-sales', 'POST', sale, cookie);
    assert.equal(offer.status, 201);
    const { id } = await offer.json();
    assert.equal((await json('/api/admin/flash-sales', 'POST', sale, cookie)).status, 409);
    assert.equal((await book()).price, 75000);
    assert.equal((await place(3, 75000)).status, 409);
    const key = randomUUID();
    const request = await place(2, 75000, key);
    assert.equal(request.status, 201);
    const orderId = (await request.json()).order.id;
    assert.equal((await place(2, 75000, key)).status, 200);
    assert.equal((await book()).flashSale, null);
    assert.equal((await place(1, 75000)).status, 409);
    assert.equal(
      (
        await json(
          '/api/admin/orders/' + orderId + '/status',
          'PATCH',
          { status: 'cancelled', reason: 'Cửa hàng không đủ sách để giao.' },
          cookie,
        )
      ).status,
      200,
    );
    assert.equal((await book()).flashSale.remaining, 2);
    const completed = await place(1, 75000);
    assert.equal(completed.status, 201);
    const completedId = (await completed.json()).order.id;
    for (const status of ['confirmed', 'shipping', 'completed']) {
      assert.equal(
        (await json('/api/admin/orders/' + completedId + '/status', 'PATCH', { status }, cookie))
          .status,
        200,
      );
    }
    assert.equal((await book()).sold, 1);
    assert.equal((await book()).flashSale.sold, 1);
    assert.equal(
      (await json('/api/admin/flash-sales/' + id + '/stop', 'PATCH', {}, cookie)).status,
      200,
    );
    assert.equal((await book()).price, 100000);

    db.exec(
      "INSERT INTO books SELECT 'book-2','Sách thứ hai',category,price,original_price,stock,active,featured,data,updated_at FROM books WHERE id='book'",
    );
    const { startsAt, endsAt, ...first } = sale;
    const second = { bookId: 'book-2', price: 100000, quota: 5 };
    const batch = (books) =>
      json('/api/admin/flash-sales', 'POST', { startsAt, endsAt, books }, cookie);
    assert.equal((await batch([first, second])).status, 400);
    assert.equal((await batch([first, first])).status, 400);
    assert.equal((await book()).price, 100000);
    const created = await batch([first, { ...second, price: 65000 }]);
    assert.equal(created.status, 201);
    assert.equal((await created.json()).ids.length, 2);
    assert.equal((await book()).price, 75000);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
    for (const file of await readdir(directory)) await unlink(join(directory, file));
    await rmdir(directory);
    delete process.env.UPLOAD_PATH;
  }
});
