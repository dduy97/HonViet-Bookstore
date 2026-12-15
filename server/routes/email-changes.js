import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { GOOGLE_PASSWORD_MARKER, hash, safeEqual, requireOwner } from '../auth.js';
import { audit, transaction } from '../db.js';
import { loginSchema, registerSchema, validate } from '../validation.js';
import { mailFailureSummary } from '../services/mail-errors.js';
import { notifyAccount } from '../services/notifications.js';

const email = z.string().trim().pipe(loginSchema.shape.email);
const token = z.string().regex(/^[a-f0-9]{64}$/);
const linkLifetime = 20 * 60_000;
const reviewLifetime = 72 * 3600_000;
const unavailable = 'Chưa thể gửi thư xác minh. Vui lòng liên hệ nhà sách.';
const invalid = 'Liên kết đã hết hạn hoặc không còn hiệu lực. Vui lòng tạo yêu cầu mới.';
const limit = (count) =>
  rateLimit({
    windowMs: 15 * 60_000,
    limit: count,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Bạn đã thử nhiều lần. Vui lòng thử lại sau 15 phút.' },
  });

export function registerEmailChanges(router, db, { transport, appUrl, from }) {
  const inUse = (address) => db.prepare('SELECT 1 FROM users WHERE email=?').get(address);
  const cleanup = () => db.prepare('DELETE FROM email_changes WHERE expires_at<=?').run(Date.now());
  const pending = (id) =>
    db
      .prepare(
        "SELECT * FROM email_changes WHERE id=? AND kind='support' AND token_hash IS NULL AND expires_at>?",
      )
      .get(id, Date.now());
  const resolve = (kind, value) =>
    db
      .prepare(
        `
    SELECT c.*,u.password_hash,u.email FROM email_changes c JOIN users u ON u.id=c.user_id
    WHERE c.kind=? AND c.token_hash=? AND c.expires_at>? AND u.role='customer' AND u.password_hash<>?`,
      )
      .get(kind, hash(value), Date.now(), GOOGLE_PASSWORD_MARKER);
  const ownerStillActive = (req) =>
    db
      .prepare(
        `SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>? AND u.role='admin' AND u.password_hash=?
    AND NOT EXISTS(SELECT 1 FROM staff_access a WHERE a.user_id=u.id)`,
      )
      .get(req.sessionHash, Date.now(), req.user.password_hash);

  async function deliver(row, secret) {
    const url = new URL(appUrl);
    url.searchParams.set('method', row.kind);
    url.hash = new URLSearchParams({ token: secret }).toString();
    const recovery = row.kind === 'support';
    try {
      await transport.sendMail({
        from,
        to: row.new_email,
        subject: recovery ? 'Khôi phục tài khoản Hồn Việt' : 'Xác nhận email đăng nhập Hồn Việt',
        text:
          (recovery
            ? 'Nhà sách đã duyệt yêu cầu hỗ trợ. Mở liên kết để xác nhận địa chỉ này và đặt mật khẩu mới.'
            : 'Mở liên kết để xác nhận địa chỉ đăng nhập mới bằng mật khẩu hiện tại.') +
          '\nLiên kết dùng một lần trong 20 phút.\n\n' +
          url.href +
          '\n\nNếu bạn không yêu cầu thay đổi, hãy bỏ qua thư này. Không chia sẻ liên kết.',
      });
      return true;
    } catch (err) {
      console.error('Email verification failed', mailFailureSummary(err));
      return false;
    }
  }

  // Return the same receipt format even for unknown, privileged or unavailable accounts.
  router.post('/recovery-support', limit(5), (req, res) => {
    const input = validate(z.object({ email, newEmail: email }), req.body);
    if (input.email === input.newEmail)
      return res.status(400).json({ message: 'Hãy nhập một email mới khác email đăng ký.' });
    cleanup();
    const receipt = String(randomInt(100000000)).padStart(8, '0');
    const user = db
      .prepare("SELECT id FROM users WHERE email=? AND role='customer' AND password_hash<>?")
      .get(input.email, GOOGLE_PASSWORD_MARKER);
    const now = Date.now();
    if (user && !inUse(input.newEmail)) {
      const count = db
        .prepare(
          "SELECT COUNT(*) AS n FROM email_changes WHERE user_id=? AND kind='support' AND created_at>?",
        )
        .get(user.id, now - 15 * 60_000).n;
      if (count < 3)
        transaction(db, () => {
          const id = randomUUID();
          db.prepare("INSERT INTO email_changes VALUES (?,?,'support',?,?,NULL,?,?)").run(
            id,
            user.id,
            input.newEmail,
            hash(id + ':' + receipt),
            now,
            now + reviewLifetime,
          );
          audit(db, 'guest', 'customer.recovery_requested', user.id);
        });
    }
    res.status(202).json({ receipt });
  });

  router.get('/recovery-support', requireOwner, (req, res) => {
    cleanup();
    const page = Math.max(1, Math.min(100000, parseInt(req.query.page, 10) || 1));
    const rows = db
      .prepare(
        `
      SELECT c.id,u.name,u.email,c.new_email AS newEmail,c.created_at AS createdAt,
      (SELECT json_extract(o.customer,'$.phone') FROM orders o
       WHERE o.user_id=u.id AND o.status='completed' AND o.id NOT LIKE 'DEMO-%'
       AND o.updated_at<strftime('%Y-%m-%dT%H:%M:%fZ', c.created_at/1000.0,'unixepoch')
       ORDER BY o.created_at DESC LIMIT 1) AS contact
      FROM email_changes c JOIN users u ON u.id=c.user_id
      WHERE c.kind='support' AND c.token_hash IS NULL
      ORDER BY c.created_at,c.id LIMIT 11 OFFSET ?`,
      )
      .all((page - 1) * 10);
    res.json({ items: rows.slice(0, 10), more: rows.length > 10, available: !!transport });
  });

  router.post('/recovery-support/:id', requireOwner, limit(12), async (req, res) => {
    const decision = validate(
      z.discriminatedUnion('action', [
        z.object({ action: z.literal('reject') }),
        z.object({
          action: z.literal('approve'),
          proof: z.enum(['callback', 'in_person']),
          receipt: z.string().regex(/^\d{8}$/),
          password: loginSchema.shape.password,
        }),
      ]),
      req.body,
    );
    const row = pending(req.params.id);
    const stale = () => res.status(409).json({ message: 'Yêu cầu đã hết hạn hoặc đã được xử lý.' });
    if (!row) return stale();
    if (decision.action === 'reject') {
      transaction(db, () => {
        db.prepare('DELETE FROM email_changes WHERE id=?').run(row.id);
        audit(db, req.user.id, 'customer.recovery_rejected', row.user_id);
      });
      return res.json({ success: true });
    }
    if (!transport) return res.status(503).json({ message: unavailable });
    if (
      !(await bcrypt.compare(decision.password, req.user.password_hash)) ||
      !ownerStillActive(req)
    )
      return res.status(403).json({ message: 'Không xác thực được chủ cửa hàng.' });
    if (!pending(row.id)) return stale();
    if (!safeEqual(row.receipt_hash, hash(row.id + ':' + decision.receipt)))
      return res
        .status(400)
        .json({ message: 'Mã yêu cầu không khớp. Hãy kiểm tra lại với khách.' });
    if (
      decision.proof === 'callback' &&
      !db
        .prepare(
          `SELECT 1 FROM orders WHERE user_id=? AND status='completed' AND id NOT LIKE 'DEMO-%' AND updated_at<? AND length(json_extract(customer,'$.phone'))>0`,
        )
        .get(row.user_id, new Date(row.created_at).toISOString())
    )
      return res
        .status(409)
        .json({ message: 'Không có liên hệ từ đơn đã hoàn thành trước yêu cầu.' });
    if (inUse(row.new_email))
      return res.status(409).json({ message: 'Email mới đã được sử dụng.' });
    const secret = randomBytes(32).toString('hex');
    const digest = hash(secret);
    // Reserve this request before waiting for SMTP. A failed send is retryable.
    db.prepare('UPDATE email_changes SET token_hash=?,expires_at=? WHERE id=?').run(
      digest,
      Date.now() + linkLifetime,
      row.id,
    );
    if (!(await deliver(row, secret))) {
      db.prepare(
        'UPDATE email_changes SET token_hash=NULL,expires_at=? WHERE id=? AND token_hash=?',
      ).run(row.expires_at, row.id, digest);
      return res
        .status(503)
        .json({ message: 'Chưa gửi được thư. Yêu cầu vẫn chờ duyệt, vui lòng thử lại.' });
    }
    audit(db, req.user.id, 'customer.recovery_approved', row.user_id, { proof: decision.proof });
    res.json({ success: true });
  });

  router.post('/email-change/request', limit(6), async (req, res) => {
    const u = req.user;
    if (u?.role !== 'customer' || u.password_hash === GOOGLE_PASSWORD_MARKER)
      return res
        .status(403)
        .json({ message: 'Vui lòng đăng nhập bằng tài khoản khách hàng có mật khẩu.' });
    if (!transport) return res.status(503).json({ message: unavailable });
    const data = validate(
      z.object({ newEmail: email, password: loginSchema.shape.password }),
      req.body,
    );
    if (!(await bcrypt.compare(data.password, u.password_hash)))
      return res.status(403).json({ message: 'Mật khẩu hiện tại không đúng.' });
    if (
      !db
        .prepare(
          'SELECT 1 FROM users u JOIN sessions s ON u.id=s.user_id WHERE u.id=? AND u.password_hash=? AND s.token_hash=? AND s.expires_at>?',
        )
        .get(u.id, u.password_hash, req.sessionHash, Date.now())
    )
      return res.status(409).json({ message: 'Phiên đăng nhập đã thay đổi.' });
    if (inUse(data.newEmail))
      return res.status(409).json({ message: 'Hãy chọn một email mới chưa đăng ký.' });
    cleanup();
    const now = Date.now();
    const secret = randomBytes(32).toString('hex');
    const id = randomUUID();
    transaction(db, () => {
      db.prepare("DELETE FROM email_changes WHERE user_id=? AND kind='email'").run(u.id);
      db.prepare("INSERT INTO email_changes VALUES (?,?,'email',?,NULL,?,?,?)").run(
        id,
        u.id,
        data.newEmail,
        hash(secret),
        now,
        now + linkLifetime,
      );
    });
    if (!(await deliver({ new_email: data.newEmail, kind: 'email' }, secret))) {
      db.prepare('DELETE FROM email_changes WHERE id=?').run(id);
      return res.status(503).json({ message: unavailable });
    }
    res.json({ sent: true });
  });

  const linkSchema = z.object({ kind: z.enum(['support', 'email']), token });
  router.post('/email-change/validate', limit(25), (req, res) => {
    const data = validate(linkSchema, req.body);
    if (!resolve(data.kind, data.token)) return res.status(400).json({ message: invalid });
    res.json({ valid: true, minLength: data.kind === 'support' ? 8 : 1 });
  });
  router.post('/email-change/confirm', limit(10), async (req, res) => {
    const data = validate(linkSchema.extend({ password: loginSchema.shape.password }), req.body);
    const row = resolve(data.kind, data.token);
    if (!row) return res.status(400).json({ message: invalid });
    const recovery = row.kind === 'support';
    if (recovery) validate(registerSchema.shape.password, data.password);
    const matches = await bcrypt.compare(data.password, row.password_hash);
    if (!recovery && !matches)
      return res.status(403).json({ message: 'Mật khẩu hiện tại không đúng.' });
    if (recovery && matches)
      return res.status(400).json({ message: 'Vui lòng chọn mật khẩu khác mật khẩu cũ.' });
    const next = recovery ? await bcrypt.hash(data.password, 12) : row.password_hash;
    const changed = transaction(db, () => {
      const valid = resolve(data.kind, data.token);
      if (valid?.id !== row.id || inUse(row.new_email)) return false;
      // The users trigger also voids all concurrent requests and confirmation links.
      db.prepare("UPDATE users SET email=?,password_hash=? WHERE id=? AND role='customer'").run(
        row.new_email,
        next,
        row.user_id,
      );
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(row.user_id);
      db.prepare('DELETE FROM password_resets WHERE user_id=?').run(row.user_id);
      db.prepare('DELETE FROM password_recovery_codes WHERE user_id=?').run(row.user_id);
      db.prepare('DELETE FROM signup_codes WHERE email IN (?,?)').run(row.email, row.new_email);
      if (recovery) db.prepare('DELETE FROM passkeys WHERE user_id=?').run(row.user_id);
      audit(
        db,
        row.user_id,
        recovery ? 'customer.recovery_completed' : 'customer.email_changed',
        row.user_id,
      );
      notifyAccount(db, row.user_id, {
        kind: 'account.email',
        title: 'Email đăng nhập đã thay đổi',
        body: 'Hãy tạo mã khôi phục mới trong phần Bảo mật tài khoản.',
        href: '/tai-khoan?tab=security',
      });
      return true;
    });
    if (!changed)
      return res.status(409).json({ message: 'Liên kết hết hiệu lực hoặc email đã được sử dụng.' });
    if (req.user?.id === row.user_id) res.clearCookie('book_session', { path: '/' });
    if (transport)
      void Promise.resolve()
        .then(() =>
          transport.sendMail({
            from,
            to: row.email,
            subject: 'Email đăng nhập Hồn Việt đã thay đổi',
            text: 'Email đăng nhập của bạn vừa được thay đổi. Nếu bạn không thực hiện thao tác này, hãy liên hệ ngay với nhà sách.',
          }),
        )
        .catch((error) => console.error('Email change notice failed', mailFailureSummary(error)));
    res.json({ success: true });
  });
}
