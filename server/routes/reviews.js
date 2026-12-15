import { randomUUID } from 'node:crypto';
import { json } from 'express';
import rateLimit from 'express-rate-limit';
import sharp from 'sharp';
import { z } from 'zod';
import { validate } from '../validation.js';
import { audit, transaction } from '../db.js';
import { hasPurchasedBook, reviewTextReasons } from '../services/review-policy.js';
import { notifyAccount } from '../services/notifications.js';

const statuses = ['published', 'pending', 'hidden'];
const maxPhotoBytes = 2 * 1024 * 1024;
const reasonLabels = {
  sexual: 'Nội dung tình dục',
  'sexual/minors': 'Nội dung tình dục liên quan đến trẻ em',
  violence: 'Bạo lực',
  'violence/graphic': 'Hình ảnh bạo lực trực diện',
  'self-harm': 'Nội dung tự làm hại bản thân',
  'self-harm/intent': 'Nội dung tự làm hại bản thân',
  'self-harm/instructions': 'Nội dung tự làm hại bản thân',
};

async function cleanPhoto(photo) {
  const match = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
  const bytes = match && Buffer.from(match[1], 'base64');
  if (!bytes?.length || bytes.length > maxPhotoBytes) throw new Error('Invalid image');
  const image = sharp(bytes, { limitInputPixels: 18_000_000 });
  const meta = await image.metadata();
  if (!['jpeg', 'png', 'webp'].includes(meta.format) || (meta.pages || 1) !== 1)
    throw new Error('Invalid image');
  return image
    .rotate()
    .resize(960, 960, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
}

async function photoReasons(image) {
  const key = process.env.REVIEW_MODERATION_API_KEY?.trim();
  if (!key) return ['Chức năng kiểm tra ảnh chưa sẵn sàng. Hãy bỏ ảnh để gửi nhận xét bằng chữ.'];
  try {
    const response = await fetch('https://api.openai.com/v1/moderations', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'omni-moderation-latest',
        input: [
          {
            type: 'image_url',
            image_url: { url: 'data:image/webp;base64,' + image.toString('base64') },
          },
        ],
      }),
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error('Moderation unavailable');
    const { results } = await response.json();
    const result = results?.[0];
    if (typeof result?.flagged !== 'boolean') throw new Error('Invalid moderation result');
    if (!result.flagged) return [];
    const labels = Object.entries(result.categories || {})
      .filter(([, flagged]) => flagged)
      .map(([category]) => reasonLabels[category] || 'Nội dung ảnh cần kiểm tra');
    return [...new Set(['Ảnh được đánh dấu nhạy cảm', ...labels])];
  } catch {
    return ['Chưa kiểm tra được ảnh. Vui lòng thử lại hoặc gửi nhận xét không kèm ảnh.'];
  }
}

const status = "COALESCE(m.status,'published')";
const joinModeration =
  'LEFT JOIN review_moderation m ON m.book_id=r.book_id AND m.user_id=r.user_id ';

export function registerReviews(router, db) {
  const path = '/books/:id/reviews';
  const read = (id, viewer, page = 1) => {
    const buckets = db
      .prepare(
        'SELECT r.rating, COUNT(*) AS count FROM book_reviews r ' +
          joinModeration +
          'WHERE r.book_id=? AND ' +
          status +
          "='published' GROUP BY r.rating",
      )
      .all(id);
    const count = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
    const points = buckets.reduce((sum, bucket) => sum + bucket.rating * bucket.count, 0);
    const items = db
      .prepare(
        'SELECT r.user_id AS id,u.name,r.rating,r.body,r.updated_at AS updatedAt, ' +
          'CASE WHEN m.image IS NOT NULL THEN m.revision END AS photoKey ' +
          'FROM book_reviews r JOIN users u ON u.id=r.user_id ' +
          joinModeration +
          'WHERE r.book_id=? AND ' +
          status +
          "='published' ORDER BY r.updated_at DESC,r.user_id LIMIT 20 OFFSET ?",
      )
      .all(id, (page - 1) * 20);
    const mine = viewer
      ? (db
          .prepare(
            'SELECT r.rating,r.body,' +
              status +
              ' AS status, m.image IS NOT NULL AS hasPhoto ' +
              'FROM book_reviews r ' +
              joinModeration +
              'WHERE r.book_id=? AND r.user_id=?',
          )
          .get(id, viewer) ?? null)
      : null;
    return {
      bookId: id,
      canReview: hasPurchasedBook(db, viewer, id),
      photoEnabled: Boolean(process.env.REVIEW_MODERATION_API_KEY?.trim()),
      count,
      average: count ? points / count : 0,
      distribution: Object.fromEntries(buckets.map(({ rating, count }) => [rating, count])),
      mine,
      items: items.map(({ id: userId, photoKey, ...item }, key) => ({
        ...item,
        key,
        own: userId === viewer,
        photo: photoKey
          ? '/api/books/' + encodeURIComponent(id) + '/review-photo/' + photoKey
          : null,
      })),
    };
  };
  router.all(path, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!db.prepare('SELECT 1 FROM books WHERE id=? AND active=1').get(req.params.id))
      return res.status(404).json({ message: 'Không tìm thấy sách.' });
    if (['PUT', 'DELETE'].includes(req.method) && req.user?.role !== 'customer')
      return res
        .status(req.user ? 403 : 401)
        .json({ message: 'Đăng nhập tài khoản độc giả để đánh giá.' });
    return next();
  });
  router.get(path, (req, res) =>
    res.json(
      read(
        req.params.id,
        req.user?.id,
        Math.max(1, Math.min(100000, parseInt(req.query.page, 10) || 1)),
      ),
    ),
  );
  const writeLimit = rateLimit({
    windowMs: 5 * 60_000,
    limit: 16,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Bạn đã gửi nhiều đánh giá. Vui lòng thử lại sau.' },
  });
  router.put(path, writeLimit, json({ limit: '3mb' }), async (req, res) => {
    const { rating, body, photo, removePhoto } = validate(
      z.object({
        rating: z.number().int().min(1).max(5),
        body: z.string().trim().min(1).max(1400),
        photo: z
          .string()
          .max(Math.ceil(maxPhotoBytes / 3) * 4 + 32)
          .optional(),
        removePhoto: z.boolean().optional(),
      }),
      req.body,
    );
    const id = req.params.id;
    const userId = req.user.id;
    if (!hasPurchasedBook(db, userId, id))
      return res
        .status(403)
        .json({ message: 'Bạn chỉ có thể đánh giá sách trong đơn hàng của mình đã hoàn thành.' });
    const reasons = reviewTextReasons(body);
    if (reasons.length) {
      const attempts = transaction(db, () => {
        const row = db
          .prepare(
            `INSERT INTO review_violations(user_id,attempts,updated_at) VALUES (?,1,?)
          ON CONFLICT(user_id) DO UPDATE SET attempts=attempts+1,updated_at=excluded.updated_at RETURNING attempts`,
          )
          .get(userId, new Date().toISOString());
        if (row.attempts === 3)
          notifyAccount(db, userId, {
            kind: 'review.warning',
            title: 'Cảnh báo về nội dung đánh giá',
            body: 'Tài khoản đã gửi nội dung bị từ chối do từ ngữ xúc phạm hoặc nhạy cảm 3 lần. Vui lòng sử dụng ngôn ngữ lịch sự và tập trung vào trải nghiệm với sản phẩm.',
            href: `/sach/${encodeURIComponent(id)}#danh-gia-san-pham`,
            eventKey: `review.warning:${userId}:3`,
          });
        return row.attempts;
      });
      return res.status(422).json({
        violationCount: attempts,
        warning: attempts >= 3,
        message:
          attempts >= 3
            ? `Cảnh báo: tài khoản đã gửi nội dung vi phạm ${attempts} lần. Đánh giá chưa được đăng. Vui lòng bỏ từ ngữ xúc phạm hoặc nhạy cảm trước khi gửi lại.`
            : `${reasons.join(' ')} Đã ghi nhận ${attempts}/3 lần; hệ thống sẽ gửi cảnh báo khi đến lần thứ ba.`,
      });
    }
    if (body.length < 4) return res.status(400).json({ message: 'Nhận xét cần ít nhất 4 ký tự.' });
    let newImage;
    if (photo) {
      try {
        newImage = await cleanPhoto(photo);
      } catch {
        return res.status(400).json({ message: 'Ảnh phải là JPG, PNG hoặc WebP, tối đa 2 MB.' });
      }
      reasons.push(...(await photoReasons(newImage)));
      if (reasons.length) return res.status(422).json({ message: reasons.join(' ') });
    }
    const now = new Date().toISOString();
    const saved = transaction(db, () => {
      if (!db.prepare('SELECT 1 FROM books WHERE id=? AND active=1').get(id)) return false;
      if (!db.prepare("SELECT 1 FROM users WHERE id=? AND role='customer'").get(userId))
        return false;
      const previous = db
        .prepare('SELECT image,status FROM review_moderation WHERE book_id=? AND user_id=?')
        .get(id, userId);
      const image = newImage ?? (removePhoto ? null : (previous?.image ?? null));
      if (!hasPurchasedBook(db, userId, id))
        throw Object.assign(new Error('Đơn hàng không còn đủ điều kiện đánh giá.'), {
          status: 403,
        });
      if (image && !newImage && previous?.status !== 'published')
        throw Object.assign(
          new Error('Vui lòng gỡ hoặc tải lại ảnh để hệ thống kiểm tra tự động.'),
          { status: 422 },
        );
      db.prepare(
        'INSERT INTO book_reviews VALUES (?,?,?,?,?,?) ON CONFLICT(book_id,user_id) ' +
          'DO UPDATE SET rating=excluded.rating,body=excluded.body,updated_at=excluded.updated_at',
      ).run(id, userId, rating, body, now, now);
      db.prepare(
        'INSERT INTO review_moderation (book_id,user_id,status,reasons,image,revision) VALUES (?,?,?,?,?,?) ' +
          'ON CONFLICT(book_id,user_id) DO UPDATE SET status=excluded.status,reasons=excluded.reasons,image=excluded.image,revision=excluded.revision',
      ).run(id, userId, 'published', JSON.stringify(reasons), image, randomUUID());
      return true;
    });
    if (!saved)
      return res
        .status(404)
        .json({ message: 'Không thể lưu đánh giá cho sách hoặc tài khoản đã bị xóa.' });
    res.json(read(id, userId));
  });
  router.delete(path, (req, res) => {
    db.prepare('DELETE FROM book_reviews WHERE book_id=? AND user_id=?').run(
      req.params.id,
      req.user.id,
    );
    res.json(read(req.params.id, req.user.id));
  });
  router.get('/books/:id/review-photo/:revision', (req, res) => {
    const row = db
      .prepare(
        'SELECT m.image FROM review_moderation m JOIN books b ON b.id=m.book_id ' +
          "WHERE m.book_id=? AND m.revision=? AND m.status='published' AND b.active=1",
      )
      .get(req.params.id, req.params.revision);
    if (!row?.image) return res.sendStatus(404);
    return res.set('Cache-Control', 'no-store').type('image/webp').send(Buffer.from(row.image));
  });
}

export function registerReviewModeration(router, db) {
  router.get('/reviews', (req, res) => {
    const filter =
      typeof req.query.status === 'string' && statuses.includes(req.query.status)
        ? req.query.status
        : 'published';
    const page = Math.max(1, Math.min(100_000, Number.parseInt(req.query.page, 10) || 1));
    const where =
      'FROM book_reviews r JOIN books b ON b.id=r.book_id JOIN users u ON u.id=r.user_id ' +
      joinModeration +
      'WHERE ' +
      status +
      '=?';
    const { total } = db.prepare('SELECT COUNT(*) AS total ' + where).get(filter);
    const items = db
      .prepare(
        'SELECT r.book_id AS bookId,r.user_id AS userId,b.title,u.name,r.body,r.rating,r.updated_at AS updatedAt,' +
          status +
          ' AS status,m.revision,m.reasons,m.image IS NOT NULL AS hasPhoto ' +
          where +
          ' ORDER BY r.updated_at DESC,r.book_id,r.user_id LIMIT 25 OFFSET ?',
      )
      .all(filter, (page - 1) * 25)
      .map((row) => ({ ...row, reasons: JSON.parse(row.reasons || '[]') }));
    res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / 25)) });
  });
  router.get('/reviews/:bookId/:userId/photo', (req, res) => {
    const { bookId, userId } = req.params;
    const row = db
      .prepare('SELECT image FROM review_moderation WHERE book_id=? AND user_id=? AND revision=?')
      .get(bookId, userId, String(req.query.revision || ''));
    if (!row?.image) return res.sendStatus(404);
    return res.set('Cache-Control', 'no-store').type('image/webp').send(Buffer.from(row.image));
  });
  router.patch('/reviews/:bookId/:userId', async (req, res) => {
    const { bookId, userId } = req.params;
    const {
      status: next,
      revision,
      reason,
    } = validate(
      z.object({
        status: z.enum(['published', 'hidden']),
        revision: z.string().max(90),
        reason: z.string().trim().min(4).max(500).optional(),
      }),
      req.body,
    );
    if (next === 'published') {
      const review = db
        .prepare(
          'SELECT r.body,m.image FROM book_reviews r ' +
            joinModeration +
            'WHERE r.book_id=? AND r.user_id=?',
        )
        .get(bookId, userId);
      if (!review) return res.status(404).json({ message: 'Không tìm thấy đánh giá.' });
      if (!hasPurchasedBook(db, userId, bookId))
        return res
          .status(403)
          .json({ message: 'Khách hàng chưa có đơn mua sách này đã hoàn thành.' });
      const reasons = reviewTextReasons(review.body);
      if (review.image) reasons.push(...(await photoReasons(Buffer.from(review.image))));
      if (reasons.length) return res.status(422).json({ message: reasons.join(' ') });
    }
    const updated = transaction(db, () => {
      const row = db
        .prepare(
          'SELECT r.updated_at,m.revision,' +
            status +
            ' AS status FROM book_reviews r ' +
            joinModeration +
            'WHERE r.book_id=? AND r.user_id=?',
        )
        .get(bookId, userId);
      if (!row) return 'missing';
      if ((row.revision ?? row.updated_at) !== revision) return 'changed';
      if (row.status === next) return 'updated';
      db.prepare(
        'INSERT INTO review_moderation (book_id,user_id,status,revision) VALUES (?,?,?,?) ' +
          'ON CONFLICT(book_id,user_id) DO UPDATE SET status=excluded.status,revision=excluded.revision',
      ).run(bookId, userId, next, randomUUID());
      const title =
        db.prepare('SELECT title FROM books WHERE id=?').get(bookId)?.title || 'Sản phẩm';
      const name = db.prepare('SELECT name FROM users WHERE id=?').get(userId)?.name;
      audit(db, req.user.id, 'review.' + next, bookId, { userId, name, title, reason });
      if (next === 'hidden')
        notifyAccount(db, userId, {
          kind: 'review.hidden',
          title: 'Đánh giá của bạn đã được ẩn',
          body: `${title}. Lý do: ${reason || 'Nội dung cần điều chỉnh để phù hợp với quy định đánh giá của nhà sách.'}`,
          href: `/sach/${encodeURIComponent(bookId)}#danh-gia-san-pham`,
        });
      return 'updated';
    });
    if (updated === 'missing') return res.status(404).json({ message: 'Không tìm thấy đánh giá.' });
    if (updated === 'changed')
      return res.status(409).json({ message: 'Đánh giá vừa thay đổi. Hãy tải lại để kiểm tra.' });
    return res.json({ success: true });
  });
  router.delete('/reviews/:bookId/:userId', (req, res) => {
    const { bookId, userId } = req.params;
    const { revision, reason } = validate(
      z.object({ revision: z.string().min(1).max(90), reason: z.string().trim().min(4).max(500) }),
      req.body,
    );
    const outcome = transaction(db, () => {
      const row = db
        .prepare(
          'SELECT r.updated_at,m.revision,b.title,u.name FROM book_reviews r ' +
            joinModeration +
            'JOIN books b ON b.id=r.book_id JOIN users u ON u.id=r.user_id WHERE r.book_id=? AND r.user_id=?',
        )
        .get(bookId, userId);
      if (!row) return 'missing';
      if ((row.revision ?? row.updated_at) !== revision) return 'changed';
      db.prepare('DELETE FROM book_reviews WHERE book_id=? AND user_id=?').run(bookId, userId);
      audit(db, req.user.id, 'review.deleted', bookId, {
        title: row.title,
        name: row.name,
        reason,
      });
      notifyAccount(db, userId, {
        kind: 'review.deleted',
        title: 'Đánh giá của bạn đã được xóa',
        body: `${row.title}. Lý do: ${reason}`,
        href: `/sach/${encodeURIComponent(bookId)}#danh-gia-san-pham`,
      });
      return 'deleted';
    });
    if (outcome === 'missing') return res.status(404).json({ message: 'Không tìm thấy đánh giá.' });
    if (outcome === 'changed')
      return res.status(409).json({ message: 'Đánh giá vừa thay đổi. Hãy tải lại để kiểm tra.' });
    res.json({ success: true });
  });
}
