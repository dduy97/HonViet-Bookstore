import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { validate } from '../validation.js';
import { audit, transaction } from '../db.js';
import { flashSales } from '../services/merchandising.js';

const saleBook = z.object({
  bookId: z.string().min(1).max(150),
  price: z.number().int().positive().max(100000000),
  quota: z.number().int().min(1).max(100000),
});
const schedule = { startsAt: z.iso.datetime(), endsAt: z.iso.datetime() };
const saleSchema = saleBook.extend(schedule);
const batchSchema = z.object({ ...schedule, books: z.array(saleBook).min(1).max(50) });
const conflict = (message, status = 409) => {
  throw Object.assign(new Error(message), { status });
};

export function registerFlashSales(router, db) {
  router.get('/flash-sales', (req, res) =>
    res.json(
      flashSales(db).filter(
        (s) => !s.id.startsWith('demo-sale-') || process.env.DEMO_FLASH_SALES === 'true',
      ),
    ),
  );
  router.post('/flash-sales', (req, res) => {
    const batch = Object.hasOwn(req.body ?? {}, 'books');
    const input = batch ? validate(batchSchema, req.body) : validate(saleSchema, req.body);
    const startsAt = new Date(input.startsAt).toISOString();
    const endsAt = new Date(input.endsAt).toISOString();
    if (endsAt <= startsAt) conflict('Giờ kết thúc phải sau giờ bắt đầu.', 400);
    if (endsAt <= new Date().toISOString()) conflict('Giờ kết thúc phải ở tương lai.', 400);
    const books = batch ? input.books : [input];
    if (new Set(books.map(({ bookId }) => bookId)).size !== books.length)
      conflict('Mỗi đầu sách chỉ được chọn một lần.', 400);

    const findBook = db.prepare('SELECT title, price, active FROM books WHERE id=?');
    const overlapping = db.prepare(
      'SELECT id FROM flash_sales WHERE book_id=? AND active=1 AND starts_at < ? AND ends_at > ?' +
        (process.env.DEMO_FLASH_SALES === 'true' ? '' : " AND id NOT LIKE 'demo-sale-%'"),
    );
    const insert = db.prepare('INSERT INTO flash_sales VALUES (?,?,?,?,?,?,1)');
    const ids = transaction(db, () =>
      books.map(({ bookId, price, quota }) => {
        const book = findBook.get(bookId);
        if (book?.active !== 1) conflict('Chọn sách đang hiển thị.', 400);
        if (price >= book.price)
          conflict(`Giá ưu đãi của “${book.title}” phải thấp hơn giá bán hiện tại.`, 400);
        if (overlapping.get(bookId, endsAt, startsAt))
          conflict(`“${book.title}” đã có lịch Flash Sale trùng thời gian.`);
        const id = randomUUID();
        insert.run(id, bookId, price, quota, startsAt, endsAt);
        audit(db, req.user.id, 'flash.created', id, { bookId, price, quota, startsAt, endsAt });
        return id;
      }),
    );
    res.status(201).json(batch ? { ids } : { id: ids[0] });
  });
  router.patch('/flash-sales/:id/stop', (req, res) => {
    transaction(db, () => {
      if (
        !db.prepare('UPDATE flash_sales SET active=0 WHERE id=? AND active=1').run(req.params.id)
          .changes
      )
        conflict('Chương trình không còn hoạt động.');
      audit(db, req.user.id, 'flash.stopped', req.params.id);
    });
    res.json({ success: true });
  });
}
