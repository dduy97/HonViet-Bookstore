import { Router, raw } from 'express';
import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { safeUser, GOOGLE_PASSWORD_MARKER } from '../auth.js';
import { validate, loginSchema, registerSchema } from '../validation.js';
import { transaction } from '../db.js';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import sharp from 'sharp';

const name = z.string().trim().min(2).max(80);
const avatarFormats = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };
const avatarBody = raw({ type: Object.keys(avatarFormats), limit: '4mb', inflate: false });
function parseAvatarBody(req, res, next) {
  avatarBody(req, res, (error) => {
    if (error?.status === 413) {
      return res.status(413).json({ message: 'Ảnh đại diện chỉ được tối đa 4 MB.' });
    }
    next(error);
  });
}
const addressSchema = z.object({
  label: name,
  recipient: name,
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+84|0)[0-9]{9,10}$/),
  city: name,
  address: z.string().trim().min(10).max(300),
});

export function accountRoutes(db) {
  const router = Router();
  const avatarLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 24,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Bạn đã cập nhật ảnh nhiều lần. Vui lòng thử lại sau.' },
  });
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!req.user) return res.status(401).json({ message: 'Bạn cần đăng nhập.' });
    next();
  });
  router.get('/avatar', (req, res) => {
    const avatar = db
      .prepare('SELECT image,version FROM account_avatars WHERE user_id=?')
      .get(req.user.id);
    if (!avatar || (req.query.v !== undefined && req.query.v !== avatar.version)) {
      return res.status(404).json({ message: 'Không tìm thấy ảnh đại diện.' });
    }
    res.type('image/webp').send(Buffer.from(avatar.image));
  });
  router.put('/avatar', avatarLimit, parseAvatarBody, async (req, res) => {
    const mime = req.is(Object.keys(avatarFormats));
    if (!mime) return res.status(415).json({ message: 'Hãy chọn ảnh JPG, PNG hoặc WebP.' });
    if (!Buffer.isBuffer(req.body) || !req.body.length) {
      return res.status(400).json({ message: 'Ảnh đại diện không có nội dung.' });
    }

    let image;
    try {
      const source = sharp(req.body, { limitInputPixels: 24_000_000 });
      const { format } = await source.metadata();
      if (format !== avatarFormats[mime]) {
        return res.status(415).json({ message: 'Nội dung ảnh không khớp với định dạng đã chọn.' });
      }
      image = await source.autoOrient().resize(256, 256, { fit: 'cover' }).webp().toBuffer();
    } catch {
      return res.status(400).json({ message: 'Không thể đọc ảnh. Vui lòng chọn một ảnh khác.' });
    }

    const version = randomUUID();
    db.prepare(
      `INSERT INTO account_avatars(user_id,version,image) VALUES (?,?,?)
       ON CONFLICT(user_id) DO UPDATE SET version=excluded.version,image=excluded.image`,
    ).run(req.user.id, version, image);
    res.json({ avatar: safeUser({ ...req.user, avatar_version: version }).avatar });
  });
  router.delete('/avatar', avatarLimit, (req, res) => {
    db.prepare('DELETE FROM account_avatars WHERE user_id=?').run(req.user.id);
    res.json({ avatar: null });
  });
  router.patch('/profile', (req, res) => {
    const previous = db
      .prepare('SELECT phone,gender,birthday FROM customer_profiles WHERE user_id=?')
      .get(req.user.id);
    const data = validate(
      z.object({
        name,
        phone: z
          .string()
          .trim()
          .regex(/^(?:|(?:\+84|0)[0-9]{9,10})$/)
          .default(previous?.phone || ''),
        gender: z.enum(['', 'male', 'female', 'other']).default(previous?.gender || ''),
        birthday: z.union([z.iso.date(), z.literal('')]).default(previous?.birthday || ''),
      }),
      req.body,
    );
    if (data.birthday && data.birthday > new Date().toISOString().slice(0, 10))
      return res.status(400).json({ message: 'Ngày sinh không được nằm trong tương lai.' });
    transaction(db, () => {
      db.prepare('UPDATE users SET name=? WHERE id=?').run(data.name, req.user.id);
      db.prepare(
        `INSERT INTO customer_profiles VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone,gender=excluded.gender,birthday=excluded.birthday`,
      ).run(req.user.id, data.phone, data.gender, data.birthday);
    });
    res.json(safeUser({ ...req.user, name: data.name }));
  });
  router.get('/profile', (req, res) =>
    res.json({
      ...safeUser(req.user),
      phone: '',
      gender: '',
      birthday: '',
      ...db
        .prepare('SELECT phone,gender,birthday FROM customer_profiles WHERE user_id=?')
        .get(req.user.id),
    }),
  );
  router.get('/recovery-code', (req, res) => {
    const code = db
      .prepare('SELECT 1 FROM password_recovery_codes WHERE user_id=?')
      .get(req.user.id);
    res.json({ configured: !!code });
  });
  router.post(
    '/recovery-code',
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 10,
      message: { message: 'Vui lòng thử lại sau ít phút.' },
    }),
    async (req, res) => {
      const { password } = validate(z.object({ password: loginSchema.shape.password }), req.body);
      if (
        req.user.password_hash === GOOGLE_PASSWORD_MARKER ||
        !(await bcrypt.compare(password, req.user.password_hash))
      )
        return res.status(400).json({ message: 'Mật khẩu hiện tại không đúng.' });
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const codeHash = await bcrypt.hash(code, 12);
      const saved = db
        .prepare(
          `INSERT INTO password_recovery_codes (user_id,code_hash)
      SELECT u.id, ? FROM users u JOIN sessions s ON s.user_id=u.id
      WHERE u.id=? AND u.password_hash=? AND s.token_hash=? AND s.expires_at>?
      ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,attempts=0`,
        )
        .run(codeHash, req.user.id, req.user.password_hash, req.sessionHash, Date.now());
      if (!saved.changes)
        return res.status(409).json({ message: 'Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại.' });
      res.json({ code });
    },
  );
  router.post(
    '/password',
    rateLimit({
      windowMs: 900000,
      limit: 10,
      message: { message: 'Vui lòng thử lại sau 15 phút.' },
    }),
    async (req, res) => {
      const data = validate(
        z.object({
          currentPassword: loginSchema.shape.password,
          newPassword: registerSchema.shape.password,
        }),
        req.body,
      );
      if (!(await bcrypt.compare(data.currentPassword, req.user.password_hash)))
        return res.status(400).json({ message: 'Mật khẩu hiện tại không đúng.' });
      if (data.currentPassword === data.newPassword)
        return res.status(400).json({ message: 'Hãy chọn mật khẩu mới khác mật khẩu hiện tại.' });
      const next = await bcrypt.hash(data.newPassword, 12);
      const updated = transaction(db, () => {
        const result = db
          .prepare('UPDATE users SET password_hash=? WHERE id=? AND password_hash=?')
          .run(next, req.user.id, req.user.password_hash);
        if (!result.changes) return false;
        db.prepare('DELETE FROM password_resets WHERE user_id=?').run(req.user.id);
        db.prepare('DELETE FROM password_recovery_codes WHERE user_id=?').run(req.user.id);
        db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(
          req.user.id,
          req.sessionHash,
        );
        return true;
      });
      if (!updated)
        return res.status(409).json({ message: 'Mật khẩu vừa thay đổi. Hãy đăng nhập lại.' });
      res.json({ ok: true });
    },
  );
  router.get('/notifications', (req, res) => {
    const items = db
      .prepare(
        `SELECT id,kind,title,body,href,created_at AS createdAt,read_at AS readAt
      FROM account_notifications WHERE user_id=? ORDER BY created_at DESC,rowid DESC LIMIT 100`,
      )
      .all(req.user.id);
    const { unread } = db
      .prepare(
        'SELECT COUNT(*) AS unread FROM account_notifications WHERE user_id=? AND read_at IS NULL',
      )
      .get(req.user.id);
    res.json({ items, unread, userId: req.user.id });
  });
  router.post('/notifications/read', (req, res) => {
    const { ids } = validate(
      z.object({ ids: z.array(z.string().min(1).max(80)).min(1).max(100) }),
      req.body,
    );
    transaction(db, () => {
      const mark = db.prepare(
        'UPDATE account_notifications SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL',
      );
      for (const id of ids) mark.run(new Date().toISOString(), id, req.user.id);
    });
    res.json({ success: true });
  });
  router.get('/addresses', (req, res) =>
    res.json(
      db
        .prepare(
          `
    SELECT id,label,recipient,phone,city,address FROM customer_addresses WHERE user_id=? ORDER BY created_at DESC
  `,
        )
        .all(req.user.id),
    ),
  );
  router.post('/addresses', (req, res) => {
    const entry = validate(addressSchema, req.body);
    const id = randomUUID();
    const saved = transaction(db, () => {
      if (
        db
          .prepare('SELECT COUNT(*) AS count FROM customer_addresses WHERE user_id=?')
          .get(req.user.id).count >= 10
      )
        return false;
      db.prepare('INSERT INTO customer_addresses VALUES (?,?,?,?,?,?,?,?)').run(
        id,
        req.user.id,
        entry.label,
        entry.recipient,
        entry.phone,
        entry.city,
        entry.address,
        new Date().toISOString(),
      );
      return true;
    });
    if (!saved) return res.status(409).json({ message: 'Bạn có thể lưu tối đa 10 địa chỉ.' });
    res.status(201).json({ id, ...entry });
  });
  router.put('/addresses/:id', (req, res) => {
    const entry = validate(addressSchema, req.body);
    const update = db
      .prepare(
        `UPDATE customer_addresses SET label=?,recipient=?,phone=?,city=?,address=?
      WHERE id=? AND user_id=?`,
      )
      .run(
        entry.label,
        entry.recipient,
        entry.phone,
        entry.city,
        entry.address,
        req.params.id,
        req.user.id,
      );
    if (!update.changes) return res.status(404).json({ message: 'Không tìm thấy địa chỉ.' });
    res.json({ id: req.params.id, ...entry });
  });
  router.delete('/addresses/:id', (req, res) => {
    const result = db
      .prepare('DELETE FROM customer_addresses WHERE id=? AND user_id=?')
      .run(req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ message: 'Không tìm thấy địa chỉ.' });
    res.json({ ok: true });
  });
  return router;
}
