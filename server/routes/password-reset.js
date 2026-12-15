import { randomInt, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { GOOGLE_PASSWORD_MARKER, hash, safeEqual } from '../auth.js';
import { transaction } from '../db.js';
import { loginSchema, registerSchema, validate } from '../validation.js';
import { registerEmailChanges } from './email-changes.js';
import { mailFailureSummary } from '../services/mail-errors.js';

export function passwordResetRoutes(
  db,
  env = process.env,
  mailFactory = nodemailer.createTransport,
) {
  const router = Router();
  let appUrl, transport;
  if (env.SMTP_HOST && env.SMTP_FROM && env.PUBLIC_APP_URL) {
    try {
      appUrl = new URL('/dat-lai-mat-khau', env.PUBLIC_APP_URL);
      if (!['http:', 'https:'].includes(appUrl.protocol)) throw new Error('Invalid app URL');
      const secure = env.SMTP_SECURE === 'true';
      transport = mailFactory({
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT || (secure ? 465 : 587)),
        secure,
        requireTLS: !secure && env.SMTP_ALLOW_INSECURE !== 'true',
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
        connectionTimeout: 8000,
        socketTimeout: 12000,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
    } catch {
      console.error('Invalid password reset mail configuration.');
    }
  }
  registerEmailChanges(router, db, { transport, appUrl, from: env.SMTP_FROM });
  const available = !!transport;
  const limiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Vui lòng thử lại sau ít phút.' },
  });
  const emailLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 3,
    keyGenerator: (req) =>
      hash(
        String(req.body?.email || '')
          .trim()
          .toLowerCase()
          .slice(0, 254),
      ),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      message:
        'Đã có nhiều yêu cầu cho email này. Vui lòng kiểm tra hộp thư hoặc thử lại sau 15 phút.',
    },
  });
  router.get('/signup/options', (req, res) => res.json({ required: requiresSignupCode(env) }));
  router.post('/signup/code', limiter, emailLimit, async (req, res) => {
    if (!transport || !requiresSignupCode(env))
      return res.status(503).json({ message: 'Chưa cấu hình gửi mã xác minh.' });
    const { email } = validate(z.object({ email: loginSchema.shape.email }), req.body);
    const now = Date.now();
    db.prepare('DELETE FROM signup_codes WHERE expires<=?').run(now);
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email))
      return res.status(409).json({ message: 'Email đã được sử dụng.' });
    if (
      db
        .prepare('SELECT 1 FROM signup_codes WHERE email=? AND expires>?')
        .get(email, now + 9 * 60000)
    )
      return res.status(429).json({ message: 'Vui lòng chờ 60 giây trước khi gửi lại.' });
    const code = String(randomInt(1000000)).padStart(6, '0');
    const digest = hash(email + ':' + code);
    db.prepare('INSERT OR REPLACE INTO signup_codes VALUES (?,?,?,0)').run(
      email,
      digest,
      now + 600000,
    );
    try {
      await transport.sendMail({
        from: env.SMTP_FROM,
        to: email,
        subject: 'Xác minh đăng ký Hồn Việt',
        text:
          'Mã xác minh đăng ký của bạn là ' +
          code +
          '. Mã có hiệu lực trong 10 phút. Không chia sẻ mã này với người khác.',
      });
      res.json({ sent: true });
    } catch (error) {
      db.prepare('DELETE FROM signup_codes WHERE email=? AND digest=?').run(email, digest);
      console.error('Signup email failed', mailFailureSummary(error));
      res.status(503).json({ message: 'Chưa gửi được mã. Vui lòng thử lại sau.' });
    }
  });
  router.get('/password-reset/options', (req, res) =>
    res.json({ available, expiresInMinutes: 20, retryAfterSeconds: 60 }),
  );
  router.post('/password-reset/request', limiter, emailLimit, async (req, res) => {
    if (!available)
      return res.status(503).json({ message: 'Nhà sách chưa bật gửi email đặt lại mật khẩu.' });
    const { email } = validate(
      z.object({
        email: z
          .string()
          .trim()
          .max(254)
          .pipe(z.email())
          .transform((v) => v.toLowerCase()),
      }),
      req.body,
    );
    const user = db
      .prepare(
        'SELECT u.id,u.email FROM users u LEFT JOIN staff_access s ON s.user_id=u.id ' +
          'WHERE u.email=? AND u.password_hash<>? AND COALESCE(s.active,1)=1',
      )
      .get(email, GOOGLE_PASSWORD_MARKER);
    const now = Date.now();
    db.prepare('DELETE FROM password_resets WHERE expires_at<=?').run(now);
    const last =
      user && db.prepare('SELECT requested_at FROM password_resets WHERE user_id=?').get(user.id);
    if (user && (!last || now - last.requested_at >= 60_000)) {
      const token = randomBytes(32).toString('hex');
      const tokenHash = hash(token);
      db.prepare('INSERT OR REPLACE INTO password_resets VALUES (?,?,?,?)').run(
        tokenHash,
        user.id,
        now + 20 * 60_000,
        now,
      );
      const url = new URL(appUrl);
      url.hash = new URLSearchParams({ token }).toString();
      await transport
        .sendMail({
          from: env.SMTP_FROM,
          to: user.email,
          subject: 'Đặt lại mật khẩu Hồn Việt',
          text:
            'Mở liên kết này trong vòng 20 phút để đặt mật khẩu mới:\n\n' +
            url.href +
            '\n\nNếu bạn không yêu cầu đổi mật khẩu, hãy bỏ qua email này.',
        })
        .catch((error) => {
          db.prepare('DELETE FROM password_resets WHERE token_hash=?').run(tokenHash);
          console.error('Unable to deliver a password reset email.', mailFailureSummary(error));
        });
    }
    res.status(202).json({ accepted: true, retryAfterSeconds: 60 });
  });
  router.post('/password-reset/validate', limiter, (req, res) => {
    const { token } = validate(z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }), req.body);
    const found = db
      .prepare(
        `SELECT u.role FROM password_resets r JOIN users u ON u.id=r.user_id
      LEFT JOIN staff_access s ON s.user_id=u.id WHERE r.token_hash=? AND r.expires_at>? AND COALESCE(s.active,1)=1`,
      )
      .get(hash(token), Date.now());
    if (!found)
      return res
        .status(400)
        .json({ message: 'Liên kết đã được sử dụng hoặc hết hạn. Vui lòng yêu cầu liên kết mới.' });
    res.json({ valid: true, minLength: found.role === 'admin' ? 12 : 8 });
  });
  router.post('/password-reset/confirm', limiter, async (req, res) => {
    const input = validate(
      z.union([
        z.object({
          token: z.string().regex(/^[a-f0-9]{64}$/),
          password: registerSchema.shape.password,
        }),
        z.object({
          email: loginSchema.shape.email,
          code: z
            .string()
            .max(64)
            .transform((value) => value.replace(/[\s-]/g, '').toUpperCase())
            .pipe(
              z
                .string()
                .regex(
                  /^(?:[0-9]{6}|[0-9A-F]{32})$/,
                  'Nhập mã khôi phục gồm 6 chữ số. Mã cũ đã lưu vẫn được hỗ trợ.',
                ),
            ),
          password: registerSchema.shape.password,
        }),
      ]),
      req.body,
    );
    const byCode = 'code' in input;
    const credentialHash = hash(byCode ? input.code : input.token);
    const find = byCode
      ? db.prepare(`SELECT c.user_id,c.code_hash,c.attempts,u.password_hash,u.role FROM password_recovery_codes c JOIN users u ON u.id=c.user_id
          LEFT JOIN staff_access s ON s.user_id=u.id WHERE u.email=? AND c.attempts<5 AND COALESCE(s.active,1)=1`)
      : db.prepare(`SELECT r.user_id,u.password_hash,u.role FROM password_resets r JOIN users u ON u.id=r.user_id
          LEFT JOIN staff_access s ON s.user_id=u.id WHERE r.token_hash=? AND r.expires_at>? AND COALESCE(s.active,1)=1`);
    const lookup = () => (byCode ? find.get(input.email) : find.get(credentialHash, Date.now()));
    const current = lookup();
    const invalid = () =>
      res.status(400).json({
        message: byCode
          ? 'Email hoặc mã khôi phục không hợp lệ. Mã sẽ hết hiệu lực sau 5 lần nhập sai; bạn có thể khôi phục qua email.'
          : 'Liên kết đã được dùng hoặc đã hết hạn.',
      });
    if (!current) return invalid();
    if (byCode) {
      const matches = current.code_hash.startsWith('$2')
        ? await bcrypt.compare(input.code, current.code_hash)
        : safeEqual(credentialHash, current.code_hash);
      if (!matches) {
        transaction(db, () => {
          db.prepare(
            'UPDATE password_recovery_codes SET attempts=attempts+1 WHERE user_id=? AND code_hash=?',
          ).run(current.user_id, current.code_hash);
          db.prepare('DELETE FROM password_recovery_codes WHERE user_id=? AND attempts>=5').run(
            current.user_id,
          );
        });
        return invalid();
      }
    }
    if (current.role === 'admin' && input.password.length < 12)
      return res.status(400).json({ message: 'Mật khẩu quản trị cần ít nhất 12 ký tự.' });
    if (await bcrypt.compare(input.password, current.password_hash))
      return res.status(400).json({ message: 'Hãy chọn mật khẩu mới khác mật khẩu hiện tại.' });
    const nextHash = await bcrypt.hash(input.password, 12);
    const changed = transaction(db, () => {
      const valid = lookup();
      if (
        !valid ||
        valid.password_hash !== current.password_hash ||
        (byCode && valid.code_hash !== current.code_hash)
      )
        return false;
      db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(nextHash, valid.user_id);
      db.prepare('DELETE FROM password_resets WHERE user_id=?').run(valid.user_id);
      db.prepare('DELETE FROM password_recovery_codes WHERE user_id=?').run(valid.user_id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(valid.user_id);
      return true;
    });
    if (!changed) return invalid();
    if (req.user?.id === current.user_id) res.clearCookie('book_session', { path: '/' });
    return res.json({ success: true });
  });
  return router;
}

export function requiresSignupCode(env) {
  return (
    env.VERIFY_SIGNUP_EMAIL === 'true' ||
    (env.VERIFY_SIGNUP_EMAIL !== 'false' &&
      !!(env.SMTP_HOST && env.SMTP_FROM && env.PUBLIC_APP_URL))
  );
}
export function consumeSignupCode(db, email, code) {
  const row = db
    .prepare('SELECT * FROM signup_codes WHERE email=? AND expires>? AND attempts<5')
    .get(email, Date.now());
  if (!row || typeof code !== 'string' || !safeEqual(row.digest, hash(email + ':' + code))) {
    if (row) db.prepare('UPDATE signup_codes SET attempts=attempts+1 WHERE email=?').run(email);
    return false;
  }
  return (
    db.prepare('DELETE FROM signup_codes WHERE email=? AND digest=?').run(email, row.digest)
      .changes === 1
  );
}
