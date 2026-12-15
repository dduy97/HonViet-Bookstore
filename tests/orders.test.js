import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase, toBook } from '../server/db.js';
import { placeOrder, changeOrderStatus } from '../server/services/orders.js';
import { hash } from '../server/auth.js';
import { compactOrderToken, acceptsOrderToken } from '../server/services/order-access.js';

function fixture(stock = 30) {
  const db = openDatabase(':memory:');
  const book = {
    id: 'book-1',
    title: 'Sách thử nghiệm',
    category: 'Văn học',
    price: 100000,
    originalPrice: 120000,
    stock,
    image: '/covers/test.jpg',
  };
  db.prepare('INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?)').run(
    book.id,
    book.title,
    book.category,
    book.price,
    book.originalPrice,
    stock,
    1,
    1,
    JSON.stringify(book),
    new Date().toISOString(),
  );
  const input = {
    customer: {
      name: 'Khách kiểm thử',
      phone: '0901234567',
      email: 'test@example.com',
      address: '123 Đường Kiểm Thử',
      city: 'TP. Hồ Chí Minh',
    },
    items: [{ bookId: book.id, quantity: 2 }],
    note: '',
  };
  return {
    db,
    input,
    stock: () => toBook(db.prepare('SELECT * FROM books WHERE id=?').get(book.id)).stock,
  };
}

test('order uses server prices, reserves stock and applies free shipping threshold', () => {
  const f = fixture();
  try {
    const result = placeOrder(f.db, f.input, randomUUID());
    assert.equal(result.order.total, 230000);
    assert.equal(result.order.shipping, 30000);
    assert.equal(f.stock(), 28);
    const free = placeOrder(
      f.db,
      { ...f.input, items: [{ bookId: 'book-1', quantity: 3 }] },
      randomUUID(),
    );
    assert.equal(free.order.shipping, 0);
    assert.equal(free.order.total, 300000);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM inventory_movements').get().n, 2);
    assert.ok(result.accessToken);
    assert.equal('access_hash' in result.order, false);
  } finally {
    f.db.close();
  }
});
test('repeated request creates one order and only reserves stock once', () => {
  const f = fixture();
  try {
    const key = randomUUID();
    const one = placeOrder(f.db, f.input, key);
    const two = placeOrder(f.db, f.input, key);
    assert.equal(one.order.id, two.order.id);
    assert.equal(one.accessToken, two.accessToken);
    assert.equal(two.repeated, true);
    assert.equal(f.stock(), 28);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 1);
    assert.throws(() => placeOrder(f.db, { ...f.input, note: 'Changed' }, key), /đơn khác/);
    assert.equal(f.stock(), 28);
  } finally {
    f.db.close();
  }
});
test('compact receipt tokens preserve legacy access without authorizing another order', () => {
  const f = fixture();
  try {
    const key = randomUUID();
    const receipt = placeOrder(f.db, f.input, key);
    const other = placeOrder(f.db, f.input, randomUUID());
    const getRow = () => f.db.prepare('SELECT * FROM orders WHERE id=?').get(receipt.order.id);
    assert.match(receipt.accessToken, /^[A-Za-z0-9_-]{22}$/);
    assert.equal(acceptsOrderToken(getRow(), receipt.accessToken), true);
    assert.equal(acceptsOrderToken(getRow(), other.accessToken), false);
    assert.equal(acceptsOrderToken(getRow(), receipt.accessToken.slice(0, 21)), false);
    assert.equal(acceptsOrderToken(getRow(), 'a'.repeat(64)), false);
    const legacy = hash(`order:${key}`);
    f.db.prepare('UPDATE orders SET access_hash=? WHERE id=?').run(hash(legacy), receipt.order.id);
    assert.equal(acceptsOrderToken(getRow(), legacy), true);
    assert.equal(acceptsOrderToken(getRow(), compactOrderToken(key)), true);
    assert.equal(acceptsOrderToken(getRow(), other.accessToken), false);
    const retried = placeOrder(f.db, f.input, key);
    assert.equal(retried.accessToken.length, 22);
    assert.equal(acceptsOrderToken(getRow(), retried.accessToken), true);
    assert.equal(f.stock(), 26);
    f.db
      .prepare('UPDATE orders SET access_hash=? WHERE id=?')
      .run(hash('revoked'), receipt.order.id);
    assert.equal(acceptsOrderToken(getRow(), legacy), false);
    assert.equal(acceptsOrderToken(getRow(), compactOrderToken(key)), false);
  } finally {
    f.db.close();
  }
});

test('insufficient stock and invalid products roll back the entire order', () => {
  const f = fixture(1);
  try {
    assert.throws(() => placeOrder(f.db, f.input, randomUUID()), /chỉ còn/);
    assert.equal(f.stock(), 1);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 0);
    assert.throws(
      () =>
        placeOrder(
          f.db,
          {
            ...f.input,
            items: [
              { bookId: 'book-1', quantity: 1 },
              { bookId: 'missing', quantity: 1 },
            ],
          },
          randomUUID(),
        ),
      /không còn/,
    );
    assert.equal(f.stock(), 1);
  } finally {
    f.db.close();
  }
});
test('duplicate lines are grouped and cannot evade quantity limits', () => {
  const f = fixture();
  try {
    const result = placeOrder(
      f.db,
      {
        ...f.input,
        items: [
          { bookId: 'book-1', quantity: 2 },
          { bookId: 'book-1', quantity: 3 },
        ],
      },
      randomUUID(),
    );
    assert.equal(result.order.items.length, 1);
    assert.equal(result.order.items[0].quantity, 5);
    assert.equal(f.stock(), 25);
    assert.throws(
      () =>
        placeOrder(
          f.db,
          {
            ...f.input,
            items: [
              { bookId: 'book-1', quantity: 15 },
              { bookId: 'book-1', quantity: 15 },
            ],
          },
          randomUUID(),
        ),
      /tối đa 20/,
    );
    assert.equal(f.stock(), 25);
  } finally {
    f.db.close();
  }
});
test('cancellation restores stock once and keeps an audit trail', () => {
  const f = fixture();
  try {
    const { order } = placeOrder(f.db, f.input, randomUUID());
    assert.equal(f.stock(), 28);
    changeOrderStatus(f.db, order.id, 'confirmed', 'admin');
    changeOrderStatus(f.db, order.id, 'cancelled', 'admin');
    assert.equal(f.stock(), 30);
    assert.throws(() => changeOrderStatus(f.db, order.id, 'cancelled', 'admin'), /không hợp lệ/);
    assert.equal(f.stock(), 30);
    assert.equal(
      f.db.prepare('SELECT COUNT(*) AS n FROM audit_logs WHERE action=?').get('order.status').n,
      2,
    );
  } finally {
    f.db.close();
  }
});
test('orders follow the state machine and completed orders are immutable', () => {
  const f = fixture();
  try {
    const { order } = placeOrder(f.db, f.input, randomUUID());
    assert.throws(() => changeOrderStatus(f.db, order.id, 'completed', 'admin'), /không hợp lệ/);
    for (const status of ['confirmed', 'shipping', 'completed'])
      assert.equal(changeOrderStatus(f.db, order.id, status, 'admin').status, status);
    assert.throws(() => changeOrderStatus(f.db, order.id, 'cancelled', 'admin'), /không hợp lệ/);
    assert.equal(f.stock(), 28);
  } finally {
    f.db.close();
  }
});
test('a later buyer cannot oversell stock reserved by an earlier buyer', () => {
  const f = fixture(3);
  try {
    placeOrder(f.db, f.input, randomUUID());
    assert.throws(() => placeOrder(f.db, f.input, randomUUID()), /chỉ còn 1/);
    assert.equal(f.stock(), 1);
  } finally {
    f.db.close();
  }
});
