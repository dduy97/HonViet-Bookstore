import test from 'node:test';
import assert from 'node:assert/strict';
import * as checkout from '../server/services/checkout.js';

const now = '2026-12-10T09:00:00.000Z';
const coupon = {
  code: 'SACH10',
  kind: 'percent',
  value: 10,
  active: 1,
  minimum: 100000,
  usage_limit: 5,
  used: 4,
  starts_at: '2026-12-01T00:00:00.000Z',
  ends_at: '2026-12-31T00:00:00.000Z',
};

function withCoupon(input, overrides = {}) {
  return checkout.calculateTotals(
    { subtotal: 150000, couponCode: coupon.code, ...input },
    [{ ...coupon, ...overrides }],
    now,
  );
}

for (const [subtotal, shipping, total] of [
  [299999, 30000, 329999],
  [300000, 0, 300000],
  [300001, 0, 300001],
]) {
  test(`Giao tiêu chuẩn: tiền sách ${subtotal} đồng, phí giao ${shipping} đồng`, () => {
    const result = checkout.calculateTotals({ subtotal }, [], now);
    assert.equal(result.shipping, shipping);
    assert.equal(result.total, total);
    assert.equal(result.couponCode, null);
  });
}

for (const city of ['Hà Nội', ' TP. Hồ Chí Minh ', 'HCM']) {
  test(`Giao ưu tiên tại ${city} vẫn tính phí khi giao tiêu chuẩn miễn phí`, () => {
    const result = checkout.calculateTotals(
      { subtotal: 300000, city, deliveryMethod: 'express' },
      [],
      now,
    );
    assert.equal(result.shipping, 49000);
    assert.equal(result.total, 349000);
  });
}

test('Từ chối giao ưu tiên ngoài khu vực hỗ trợ', () => {
  assert.throws(
    () =>
      checkout.calculateTotals(
        { subtotal: 150000, city: 'Huế', deliveryMethod: 'express' },
        [],
        now,
      ),
    { status: 400, message: /giao hàng không khả dụng/ },
  );
});

test('Đúng ngưỡng tối thiểu và đúng thời điểm bắt đầu, mã còn một lượt vẫn dùng được', () => {
  const result = withCoupon({ subtotal: 100000 }, { starts_at: now });
  assert.equal(result.couponCode, coupon.code);
  assert.equal(result.total, 120000);
});

test('Giảm 10% tiền sách, làm tròn xuống đến đồng và giữ nguyên phí giao', () => {
  const result = withCoupon({ subtotal: 155009 });
  assert.equal(result.discount, 15500);
  assert.equal(result.shipping, 30000);
  assert.equal(result.total, 169509);
});

test('Xét miễn phí giao hàng theo tiền sách trước khi giảm giá', () => {
  const result = withCoupon({ subtotal: 300000 });
  assert.equal(result.shipping, 0);
  assert.equal(result.total, 270000);
});

test('Mức giảm cố định không vượt tiền sách và không trừ vào phí giao', () => {
  const result = withCoupon({}, { kind: 'fixed', value: 200000 });
  assert.equal(result.discount, 150000);
  assert.equal(result.total, 30000);
});

test('Mã miễn phí giao hàng chỉ xóa phí giao', () => {
  const result = withCoupon({}, { kind: 'shipping', value: 0 });
  assert.equal(result.shipping, 0);
  assert.equal(result.discount, 0);
  assert.equal(result.total, 150000);
});

for (const [reason, input, overrides, message] of [
  ['không tồn tại', { couponCode: 'KHAC' }, {}, /không hợp lệ/],
  ['đã tắt', {}, { active: 0 }, /không hợp lệ/],
  ['chưa bắt đầu', {}, { starts_at: '2026-12-10T09:00:00.001Z' }, /không hợp lệ/],
  ['đúng thời điểm hết hạn', {}, { ends_at: now }, /hết hiệu lực/],
  ['hết lượt', {}, { used: 5 }, /hết lượt/],
  ['thiếu 1 đồng so với mức tối thiểu', { subtotal: 99999 }, {}, /tối thiểu/],
  ['đã được miễn phí giao', { subtotal: 300000 }, { kind: 'shipping' }, /đã miễn phí/],
]) {
  test(`Từ chối mã giảm giá khi ${reason}`, () => {
    assert.throws(() => withCoupon(input, overrides), { status: 409, message });
  });
}
