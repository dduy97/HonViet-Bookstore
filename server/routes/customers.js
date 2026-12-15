import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { requireOwner } from '../auth.js';
import { audit, transaction } from '../db.js';
import { registerSchema, validate } from '../validation.js';

const fields = z.object({
  name: registerSchema.shape.name,
  phone: z
    .string()
    .trim()
    .regex(/^(?:|(?:\+84|0)[0-9]{9,10})$/, 'Số điện thoại không hợp lệ.')
    .default(''),
});

export function registerCustomerAdmin(router, db) {
  const getCustomer = db.prepare("SELECT id,name,email FROM users WHERE id=? AND role='customer'");
  const savePhone = db.prepare(`INSERT INTO customer_profiles (user_id,phone) VALUES (?,?)
    ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone`);

  router.get('/customers', (req, res) => {
    res.json(
      db
        .prepare(
          `
      SELECT u.id,u.name,u.email,u.created_at,COALESCE(p.phone,'') AS phone,
        COUNT(o.id) AS orderCount,
        COALESCE(SUM(CASE
          WHEN o.status='completed' AND o.id NOT LIKE 'DEMO-%'
            AND NOT EXISTS (
              SELECT 1 FROM order_returns r WHERE r.order_id=o.id AND r.state='returned'
            )
          THEN o.total ELSE 0 END),0) AS spent
      FROM users u LEFT JOIN customer_profiles p ON p.user_id=u.id
      LEFT JOIN orders o ON o.user_id=u.id WHERE u.role='customer'
      GROUP BY u.id ORDER BY u.created_at DESC
    `,
        )
        .all(),
    );
  });

  router.post('/customers', async (req, res) => {
    const customer = validate(
      fields.extend({ email: registerSchema.shape.email, password: registerSchema.shape.password }),
      req.body,
    );
    const passwordHash = await bcrypt.hash(customer.password, 12);
    const id = randomUUID();
    const created = transaction(db, () => {
      if (db.prepare('SELECT 1 FROM users WHERE email=?').get(customer.email)) return false;
      db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
        id,
        customer.name,
        customer.email,
        passwordHash,
        'customer',
        new Date().toISOString(),
      );
      savePhone.run(id, customer.phone);
      audit(db, req.user.id, 'customer.created', id, { name: customer.name });
      return true;
    });
    if (!created) return res.status(409).json({ message: 'Email đã được sử dụng.' });
    res.status(201).json({ id });
  });

  router.patch('/customers/:id', (req, res) => {
    const { name, phone } = validate(fields, req.body);
    const saved = transaction(db, () => {
      const customer = getCustomer.get(req.params.id);
      if (!customer) return false;
      db.prepare('UPDATE users SET name=? WHERE id=?').run(name, customer.id);
      savePhone.run(customer.id, phone);
      audit(db, req.user.id, 'customer.updated', customer.id, { name });
      return true;
    });
    if (!saved) return res.status(404).json({ message: 'Không tìm thấy khách hàng.' });
    res.json({ success: true });
  });

  router.delete('/customers/:id', requireOwner, (req, res) => {
    const removed = transaction(db, () => {
      const customer = getCustomer.get(req.params.id);
      if (!customer) return false;
      // Keep historical order snapshots and clear non-cascading account references.
      db.prepare('UPDATE orders SET user_id=NULL WHERE user_id=?').run(customer.id);
      for (const table of ['sessions', 'book_reviews', 'customer_profiles', 'customer_addresses']) {
        db.prepare(`DELETE FROM ${table} WHERE user_id=?`).run(customer.id);
      }
      db.prepare('DELETE FROM users WHERE id=?').run(customer.id);
      audit(db, req.user.id, 'customer.deleted', customer.id, {
        name: customer.name,
        email: customer.email,
      });
      return true;
    });
    if (!removed) return res.status(404).json({ message: 'Không tìm thấy khách hàng.' });
    res.json({ success: true });
  });
}
