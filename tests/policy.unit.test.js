import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewTextReasons } from '../server/services/review-policy.js';
import { quoteSchema } from '../server/validation.js';
for (const text of [
  'Mình mua cho con đi học',
  'Sách giúp con đi ngủ sớm',
  'Cuốn sách có sơ đồ ngũ hành',
  'Bé mặc đồ ngủ',
]) {
  test('Không chặn nhận xét: ' + text, () => assert.deepEqual(reviewTextReasons(text), []));
}
test('Vẫn chặn từ xúc phạm có dấu và chữ tách rời', () => {
  for (const text of ['đồ ngu', 'con đĩ', 'd.o n.g.u']) assert.ok(reviewTextReasons(text).length);
});
test('Giỏ hàng cho phép 50 đầu sách và từ chối 51 đầu sách', () => {
  const items = Array.from({ length: 51 }, (_, i) => ({ bookId: String(i), quantity: 1 }));
  assert.ok(quoteSchema.safeParse({ items: items.slice(0, 50) }).success);
  assert.equal(quoteSchema.safeParse({ items }).success, false);
});
