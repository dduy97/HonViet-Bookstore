import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { adminPermissions, requireOwner } from '../auth.js';
import { audit, transaction } from '../db.js';
import { validate } from '../validation.js';

const permissions = z
  .array(z.enum(adminPermissions))
  .min(1)
  .max(adminPermissions.length)
  .transform((values) => [...new Set(values)])
  .refine(
    (values) => !values.includes('payments') || values.includes('orders'),
    'Đối soát QR cần quyền quản lý đơn hàng.',
  );
const select = `SELECT u.id,u.name,u.email,u.created_at,p.permissions,p.active
  FROM staff_access p JOIN users u ON u.id=p.user_id`;
const format = (row) => ({
  ...row,
  permissions: JSON.parse(row.permissions),
  active: !!row.active,
});

export function registerStaff(router, db) {
  router.use('/staff', requireOwner);
  router.get('/staff', (req, res) =>
    res.json(db.prepare(`${select} ORDER BY u.created_at DESC`).all().map(format)),
  );
  router.post('/staff', async (req, res) => {
    const data = validate(
      z.object({
        name: z.string().trim().min(2).max(100),
        email: z
          .string()
          .trim()
          .email()
          .max(160)
          .transform((value) => value.toLowerCase()),
        password: z
          .string()
          .min(12)
          .max(72)
          .refine((value) => Buffer.byteLength(value) <= 72),
        permissions,
      }),
      req.body,
    );
    const password = await bcrypt.hash(data.password, 12);
    const result = transaction(db, () => {
      if (db.prepare('SELECT id FROM users WHERE email=?').get(data.email)) return null;
      const id = randomUUID();
      db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
        id,
        data.name,
        data.email,
        password,
        'admin',
        new Date().toISOString(),
      );
      db.prepare('INSERT INTO staff_access (user_id,permissions) VALUES (?,?)').run(
        id,
        JSON.stringify(data.permissions),
      );
      audit(db, req.user.id, 'staff.created', id, { permissions: data.permissions });
      return format(db.prepare(`${select} WHERE u.id=?`).get(id));
    });
    if (!result) return res.status(409).json({ message: 'Email này đã được sử dụng.' });
    res.status(201).json(result);
  });
  router.patch('/staff/:id', (req, res) => {
    const data = validate(z.object({ permissions, active: z.boolean() }), req.body);
    const result = transaction(db, () => {
      const updated = db
        .prepare('UPDATE staff_access SET permissions=?,active=? WHERE user_id=?')
        .run(JSON.stringify(data.permissions), Number(data.active), req.params.id);
      if (!updated.changes) return null;
      if (!data.active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(req.params.id);
      audit(db, req.user.id, 'staff.updated', req.params.id, data);
      return format(db.prepare(`${select} WHERE u.id=?`).get(req.params.id));
    });
    if (!result) return res.status(404).json({ message: 'Không tìm thấy tài khoản nhân viên.' });
    res.json(result);
  });
}
