import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { catalogRoutes } from './routes/catalog.js';
import { adminRoutes } from './routes/admin.js';
import {
  sessionMiddleware,
  createSession,
  safeUser,
  hash,
  safeEqual,
  requireOwner,
  requirePermission,
  hasAdminPermission,
  GOOGLE_PASSWORD_MARKER,
} from './auth.js';
import {
  paymentConfig,
  confirmPayment,
  bankList,
  recordBankTransfer,
} from './services/payments.js';
import { z } from 'zod';
import { audit } from './db.js';
import {
  validate,
  loginSchema,
  registerSchema,
  orderSchema,
  quoteSchema,
  cancellationReason,
} from './validation.js';
import { placeOrder, quoteOrder, changeOrderStatus } from './services/orders.js';
import { toOrder } from './db.js';
import { mediaDirectory } from './routes/media.js';
import { accountRoutes } from './routes/account.js';
import { signInRoutes } from './routes/sign-in.js';
import {
  passwordResetRoutes,
  requiresSignupCode,
  consumeSignupCode,
} from './routes/password-reset.js';
import { publicCoupons } from './services/checkout.js';
import { acceptsOrderToken } from './services/order-access.js';

import { registerAfterSales } from './routes/after-sales.js';
export function createApp(db, mailEnv = process.env, mailFactory) {
  const app = express();
  app.disable('x-powered-by');
  // Opt in only when a reverse proxy on this host is the sole public entry point.
  if (process.env.TRUST_LOCAL_PROXY === 'true') app.set('trust proxy', 'loopback');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'https:', 'data:', 'blob:'],
          mediaSrc: ["'self'", 'https://d8j0ntlcm91z4.cloudfront.net'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: process.env.COOKIE_SECURE === 'true' ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  const parseJson = express.json({ limit: '64kb' });
  app.use((req, res, next) =>
    req.method === 'PUT' && /^\/api\/books\/[^/]+\/reviews\/?$/i.test(req.path)
      ? next()
      : parseJson(req, res, next),
  );
  app.use(['/api/auth', '/api/admin', '/api/orders', '/api/promotions'], (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(
    '/api',
    rateLimit({
      windowMs: 60000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' },
    }),
  );
  // Reject cross-origin mutations. Same-origin fetch + SameSite=Strict cookies protect session actions.
  app.use('/api', (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.origin;
      const host = req.headers.host;
      let invalidOrigin = false;
      if (origin) {
        try {
          invalidOrigin = new URL(origin).host !== host;
        } catch {
          invalidOrigin = true;
        }
      }
      if (invalidOrigin || req.headers['sec-fetch-site'] === 'cross-site')
        return res.status(403).json({ message: 'Nguồn yêu cầu không hợp lệ.' });
    }
    next();
  });
  app.use(sessionMiddleware(db));
  registerAfterSales(app, db);
  app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'hon-viet' }));
  app.get('/api/promotions', (req, res) => res.json(publicCoupons(db, undefined, req.user?.id)));
  app.get('/api/payment-config', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(paymentConfig(db));
  });
  app.post('/api/payments/sepay/webhook', (req, res) => {
    const secret = process.env.SEPAY_WEBHOOK_API_KEY?.trim();
    if (!secret || secret.length < 24) return res.status(503).json({ success: false });
    const authorization = req.get('Authorization') || '';
    if (!safeEqual(hash(authorization), hash(`Apikey ${secret}`)))
      return res.status(401).json({ success: false });
    const transfer = validate(
      z.object({
        id: z.union([
          z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
          z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
        ]),
        gateway: z.string().min(2).max(150),
        accountNumber: z.string().regex(/^[0-9]{6,30}$/),
        content: z.string().max(2000),
        transferType: z.enum(['in', 'out']),
        transferAmount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      }),
      req.body,
    );
    if (transfer.transferType === 'in') recordBankTransfer(db, transfer);
    res.json({ success: true });
  });
  app.put('/api/admin/payment-config', requireOwner, (req, res) => {
    const config = validate(
      z.object({
        bank: z
          .string()
          .refine(
            (value) =>
              bankList.some((bank) => [bank.bin, bank.code, bank.shortName].includes(value)),
            'Ngân hàng chưa được hỗ trợ.',
          ),
        account: z.string().regex(/^[0-9]{6,30}$/),
        holder: z.string().trim().min(2).max(100),
      }),
      req.body,
    );
    db.prepare(
      "INSERT INTO shop_settings VALUES ('payment',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    ).run(JSON.stringify(config));
    audit(db, req.user.id, 'payment.config', 'shop');
    res.json(paymentConfig(db));
  });
  app.get('/api/admin/payment-transactions', requireOwner, (req, res) => {
    res.json(
      db
        .prepare('SELECT * FROM bank_transactions ORDER BY received_at DESC,rowid DESC LIMIT 50')
        .all(),
    );
  });
  app.patch(
    '/api/admin/orders/:id/payment',
    requirePermission('orders', 'payments'),
    (req, res) => {
      validate(z.object({ confirmed: z.literal(true) }), req.body);
      res.json(confirmPayment(db, req.params.id, req.user.id));
    },
  );
  app.post('/api/orders/:id/payment-report', (req, res) => {
    const order = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
    const token = req.headers['x-order-token'];
    if (!order || !((req.user && order.user_id === req.user.id) || acceptsOrderToken(order, token)))
      return res.status(404).json({ message: 'Không tìm thấy đơn hàng.' });
    const payment = db.prepare('SELECT * FROM order_payments WHERE order_id=?').get(order.id);
    if (order.status === 'cancelled' || payment?.method !== 'qr')
      return res.status(409).json({ message: 'Đơn này không nhận báo chuyển khoản.' });
    db.prepare(
      "UPDATE order_payments SET status='reported',reported_at=? WHERE order_id=? AND status='pending'",
    ).run(new Date().toISOString(), order.id);
    res.json(toOrder(order, db));
  });
  app.use(
    '/api/media',
    express.static(mediaDirectory(), { index: false, immutable: true, maxAge: '1y' }),
  );
  app.use('/api', catalogRoutes(db));
  const loginLimit = rateLimit({
    windowMs: 15 * 60000,
    limit: 15,
    message: { message: 'Vui lòng chờ 15 phút trước khi đăng nhập lại.' },
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  app.post('/api/auth/register', loginLimit, async (req, res) => {
    const data = validate(registerSchema, req.body);
    if (db.prepare('SELECT id FROM users WHERE email=?').get(data.email))
      return res.status(409).json({ message: 'Email đã được sử dụng.' });
    if (requiresSignupCode(mailEnv) && !consumeSignupCode(db, data.email, req.body.code))
      return res.status(400).json({
        message:
          'Mã xác minh chưa đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới sau 5 lần nhập sai.',
      });
    const user = { id: randomUUID(), ...data, role: 'customer' };
    const passwordHash = await bcrypt.hash(data.password, 12);
    try {
      db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
        user.id,
        user.name,
        user.email,
        passwordHash,
        user.role,
        new Date().toISOString(),
      );
    } catch (error) {
      if (String(error).includes('UNIQUE'))
        return res.status(409).json({ message: 'Email đã được sử dụng.' });
      throw error;
    }
    if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(req.sessionHash);
    createSession(db, user.id, res);
    res.status(201).json(safeUser(user));
  });
  app.post('/api/auth/login', loginLimit, async (req, res) => {
    const data = validate(loginSchema, req.body);
    const user = db
      .prepare(
        `SELECT u.*,p.permissions AS staff_permissions
      FROM users u LEFT JOIN staff_access p ON p.user_id=u.id
      WHERE u.email=? AND COALESCE(p.active,1)=1`,
      )
      .get(data.email);
    const passwordHash =
      user?.password_hash === GOOGLE_PASSWORD_MARKER ? null : user?.password_hash;
    const valid = await bcrypt.compare(
      data.password,
      passwordHash || '$2b$12$rdm6dYNsKTns6I7NyIVXduVkKJ.LsWw1S1wUCZ6gVdVsI/BZ3giEu',
    );
    const current =
      user &&
      db.prepare('SELECT password_hash FROM users WHERE id=? AND email=?').get(user.id, data.email);
    if (
      !passwordHash ||
      !valid ||
      current?.password_hash !== passwordHash ||
      db.prepare('SELECT active FROM staff_access WHERE user_id=?').get(user.id)?.active === 0
    )
      return res.status(401).json({ message: 'Email hoặc mật khẩu không đúng.' });
    if (data.adminOnly && user.role !== 'admin')
      return res.status(403).json({ message: 'Tài khoản này chưa được cấp quyền quản trị.' });
    if (data.readerOnly && user.role !== 'customer')
      return res
        .status(403)
        .json({ message: 'Hãy đăng nhập bằng tài khoản độc giả để viết nhận xét.' });
    if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(req.sessionHash);
    createSession(db, user.id, res, data.remember);
    res.json(safeUser(user));
  });
  app.get('/api/auth/me', (req, res) => res.json(req.user ? safeUser(req.user) : null));
  app.use('/api/auth', signInRoutes(db, loginLimit));
  app.use('/api/auth', passwordResetRoutes(db, mailEnv, mailFactory));
  app.use('/api/account', accountRoutes(db));
  app.post('/api/auth/logout', (req, res) => {
    if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(req.sessionHash);
    res.clearCookie('book_session', { path: '/' }).json({ success: true });
  });
  app.post('/api/orders/quote', (req, res) =>
    res.json(quoteOrder(db, validate(quoteSchema, req.body), undefined, req.user?.id)),
  );
  app.post(
    '/api/orders',
    rateLimit({
      windowMs: 60000,
      limit: 10,
      message: { message: 'Vui lòng chờ một phút trước khi đặt thêm đơn.' },
    }),
    (req, res) => {
      const input = validate(orderSchema, req.body);
      const key = req.headers['idempotency-key'];
      if (typeof key !== 'string' || !/^[a-zA-Z0-9-]{32,80}$/.test(key))
        return res.status(400).json({ message: 'Mã yêu cầu không hợp lệ.' });
      const result = placeOrder(db, input, key, req.user?.id);
      res.status(result.repeated ? 200 : 201).json(result);
    },
  );
  app.get('/api/orders', (req, res) => {
    if (!req.user) return res.status(401).json({ message: 'Vui lòng đăng nhập.' });
    res.json(
      db
        .prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC')
        .all(req.user.id)
        .map((row) => toOrder(row, db)),
    );
  });
  app.post('/api/orders/:id/cancel', (req, res) => {
    const order = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
    const token = req.headers['x-order-token'];
    const ownsOrder = !!req.user && order?.user_id === req.user.id;
    const hasReceipt = acceptsOrderToken(order, token);
    if (!order || !(ownsOrder || hasReceipt))
      return res
        .status(404)
        .json({ message: 'Không tìm thấy đơn hàng hoặc bạn không có quyền hủy.' });
    const { reason } = validate(z.object({ reason: cancellationReason }), req.body);
    // Retrying after a lost response must not restore inventory a second time.
    if (order.status === 'cancelled') return res.json(toOrder(order, db));
    if (!['pending', 'confirmed'].includes(order.status))
      return res.status(409).json({
        message:
          'Đơn đã giao cho vận chuyển hoặc hoàn thành, không thể hủy. Vui lòng cập nhật trạng thái.',
      });
    res.json(
      changeOrderStatus(db, order.id, 'cancelled', ownsOrder ? req.user.id : 'guest', {
        by: 'customer',
        reason,
      }),
    );
  });
  app.get('/api/orders/lookup/:short', rateLimit({ windowMs: 60000, limit: 30 }), (req, res) => {
    const short = req.params.short.toUpperCase();
    if (/^HV-[A-Z0-9]{6}$/.test(short)) {
      const rows = db
        .prepare("SELECT * FROM orders WHERE id LIKE 'HV-%-' || ?")
        .all(short.slice(3));
      const matches = rows.filter((row) => acceptsOrderToken(row, req.headers['x-order-token']));
      if (matches.length === 1) return res.json(toOrder(matches[0], db));
    }
    res.status(404).json({ message: 'Mã đơn hoặc mã truy cập chưa đúng.' });
  });
  app.get('/api/orders/:id', (req, res) => {
    const order = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
    const token = req.headers['x-order-token'];
    if (
      !order ||
      !(
        hasAdminPermission(req.user, 'orders') ||
        (req.user && order.user_id === req.user.id) ||
        acceptsOrderToken(order, token)
      )
    )
      return res
        .status(404)
        .json({ message: 'Không tìm thấy đơn hàng hoặc bạn không có quyền xem.' });
    res.json(toOrder(order, db));
  });
  app.use('/api/admin', adminRoutes(db));
  app.use('/api', (req, res) => res.status(404).json({ message: 'API không tồn tại.' }));
  const dist = path.resolve('dist');
  if (existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get('/{*path}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.use((error, req, res, next) => {
    const status = error.status || 500;
    if (status >= 500) console.error(error);
    res.status(status).json({
      message: status >= 500 ? 'Không thể xử lý yêu cầu. Vui lòng thử lại.' : error.message,
    });
  });
  return app;
}
