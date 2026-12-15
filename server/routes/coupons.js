import { z } from 'zod';
import { couponCodeSchema, validate } from '../validation.js';
import { audit, transaction } from '../db.js';
import { listCoupons } from '../services/checkout.js';

const couponSchema = z
  .object({
    code: couponCodeSchema.refine((value) => value.length >= 3, 'Mã cần tối thiểu 3 ký tự.'),
    kind: z.enum(['percent', 'fixed', 'shipping']),
    value: z.number().int().min(0).max(100000000),
    minimum: z.number().int().min(0).max(100000000),
    limit: z.number().int().min(1).max(1000000),
    scope: z.enum(['public', 'private', 'personal']).default('public'),
    email: z.email().optional(),
    perUser: z.number().int().min(1).max(1000000).nullable().optional(),
    endsAt: z.iso.datetime().nullable(),
  })
  .refine(
    (entry) =>
      entry.kind === 'shipping' ||
      (entry.value > 0 && (entry.kind !== 'percent' || entry.value <= 100)),
    'Giá trị mã giảm không hợp lệ.',
  );

export function registerCoupons(router, db) {
  router.get('/coupons', (req, res) => res.json(listCoupons(db)));
  router.post('/coupons', (req, res) => {
    const entry = validate(couponSchema, req.body);
    const now = new Date().toISOString();
    if (entry.endsAt && entry.endsAt <= now)
      return res.status(400).json({ message: 'Ngày hết hạn phải trong tương lai.' });
    const recipient =
      entry.scope === 'personal'
        ? db
            .prepare("SELECT id FROM users WHERE email=? AND role='customer'")
            .get(entry.email?.toLowerCase() || '')?.id
        : null;
    if (entry.scope === 'personal' && !recipient)
      return res.status(400).json({ message: 'Không tìm thấy tài khoản khách hàng.' });
    const saved = transaction(db, () => {
      const result = db
        .prepare('INSERT INTO coupons VALUES (?,?,?,?,?,?,?,1) ON CONFLICT(code) DO NOTHING')
        .run(entry.code, entry.kind, entry.value, entry.minimum, entry.limit, now, entry.endsAt);
      if (result.changes) {
        db.prepare('INSERT INTO coupon_rules VALUES (?,?,?,?)').run(
          entry.code,
          entry.scope,
          recipient,
          entry.perUser ?? null,
        );
        audit(db, req.user.email, 'coupon.created', entry.code, { ...entry, email: undefined });
      }
      return result.changes;
    });
    if (!saved) return res.status(409).json({ message: 'Mã này đã tồn tại.' });
    res.status(201).json({ code: entry.code });
  });
  router.patch('/coupons/:code', (req, res) => {
    const { active } = validate(z.object({ active: z.boolean() }), req.body);
    const result = transaction(db, () => {
      const result = db
        .prepare('UPDATE coupons SET active=? WHERE code=?')
        .run(Number(active), req.params.code);
      if (result.changes) audit(db, req.user.email, 'coupon.updated', req.params.code, { active });
      return result;
    });
    if (!result.changes) return res.status(404).json({ message: 'Không tìm thấy mã giảm giá.' });
    res.json({ code: req.params.code, active });
  });
}
