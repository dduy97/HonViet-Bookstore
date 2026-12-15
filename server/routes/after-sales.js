import { z } from 'zod';
import { audit, movement, transaction, toOrder } from '../db.js';
import { requirePermission } from '../auth.js';
import { acceptsOrderToken } from '../services/order-access.js';
import { changeOrderStatus } from '../services/orders.js';
import { notifyAccount } from '../services/notifications.js';
import { validate, cancellationReason } from '../validation.js';

const fail = (message, status = 409) => {
  throw Object.assign(new Error(message), { status });
};
export function expireQr(db, now = new Date().toISOString()) {
  const rows = db
    .prepare(
      "SELECT o.id FROM order_ops d JOIN orders o ON o.id=d.order_id JOIN order_payments p ON p.order_id=o.id WHERE d.expires_at<=? AND o.status IN ('pending','confirmed') AND p.method='qr' AND p.status='pending'",
    )
    .all(now);
  for (const row of rows)
    changeOrderStatus(db, row.id, 'cancelled', 'system', {
      by: 'system',
      reason: 'Đã hết thời gian giữ hàng và chưa ghi nhận thanh toán VietQR.',
    });
}

export function registerAfterSales(app, db) {
  const lookup = (id) => db.prepare('SELECT * FROM orders WHERE id=?').get(id);
  const save = (row, actor, action, body) => {
    audit(db, actor, action, row.id, { reason: body });
    notifyAccount(db, row.user_id, {
      kind: action,
      title: 'Cập nhật đơn hàng',
      body,
      href: '/don-hang/' + encodeURIComponent(row.id),
    });
    return toOrder(row, db);
  };
  app.post('/api/orders/:id/return', (req, res) => {
    const { kind, reason } = validate(
      z.object({ kind: z.enum(['return', 'exchange']), reason: cancellationReason }),
      req.body,
    );
    res.json(
      transaction(db, () => {
        const row = lookup(req.params.id);
        if (
          !row ||
          !(
            (req.user && row.user_id === req.user.id) ||
            acceptsOrderToken(row, req.headers['x-order-token'])
          )
        )
          fail('Không tìm thấy đơn hàng.', 404);
        if (row.status !== 'completed' || row.id.startsWith('DEMO-'))
          fail('Chỉ hỗ trợ đổi trả đơn đã hoàn thành.');
        if (
          !db
            .prepare(
              "INSERT OR IGNORE INTO order_returns(order_id,kind,reason,state,updated_at) VALUES (?,?,?,'requested',?)",
            )
            .run(row.id, kind, reason, new Date().toISOString()).changes
        )
          fail('Đơn đã có yêu cầu đổi trả.');
        return save(
          row,
          req.user?.id || 'guest',
          'return.requested',
          kind === 'return' ? 'Đã tiếp nhận yêu cầu trả hàng.' : 'Đã tiếp nhận yêu cầu đổi sách.',
        );
      }),
    );
  });
  app.patch('/api/admin/orders/:id/return', requirePermission('orders'), (req, res) => {
    const { state, note } = validate(
      z.object({ state: z.enum(['approved', 'rejected', 'received']), note: cancellationReason }),
      req.body,
    );
    res.json(
      transaction(db, () => {
        const row = lookup(req.params.id);
        const r = db.prepare('SELECT * FROM order_returns WHERE order_id=?').get(req.params.id);
        if (
          !r ||
          row?.status !== 'completed' ||
          (state === 'received' ? r.state !== 'approved' : r.state !== 'requested')
        )
          fail('Yêu cầu đã thay đổi. Vui lòng tải lại.');
        let next = state;
        if (state === 'received') {
          next = r.kind === 'return' ? 'returned' : 'exchanged';
          for (const item of JSON.parse(row.items)) {
            if (next === 'exchanged') {
              if (
                !db
                  .prepare(
                    'UPDATE books SET stock=stock-?,updated_at=? WHERE id=? AND active=1 AND stock>=?',
                  )
                  .run(item.quantity, new Date().toISOString(), item.bookId, item.quantity).changes
              )
                fail('Kho không đủ sách thay thế cho ' + item.title);
              const replacement = db
                .prepare('SELECT cost FROM book_settings WHERE book_id=?')
                .get(item.bookId)?.cost;
              db.prepare('UPDATE order_ops SET cost=cost+? WHERE order_id=?').run(
                replacement == null ? null : replacement * item.quantity,
                row.id,
              );
              movement(db, item.bookId, -item.quantity, 'Xuất đổi sách lỗi ' + row.id, req.user.id);
            } else {
              db.prepare('UPDATE books SET stock=stock+?,updated_at=? WHERE id=?').run(
                item.quantity,
                new Date().toISOString(),
                item.bookId,
              );
              movement(db, item.bookId, item.quantity, 'Nhận lại đơn ' + row.id, req.user.id);
            }
          }
          if (next === 'returned' && row.total > 0) {
            db.prepare(
              "INSERT INTO order_payments(order_id,method,status,reference) VALUES (?,'cod','refund_required',?) ON CONFLICT(order_id) DO UPDATE SET status='refund_required'",
            ).run(row.id, row.id);
          }
        }
        db.prepare('UPDATE order_returns SET state=?,note=?,updated_at=? WHERE order_id=?').run(
          next,
          note,
          new Date().toISOString(),
          row.id,
        );
        return save(
          row,
          req.user.id,
          'return.' + next,
          {
            approved: 'Đã duyệt đổi trả',
            rejected: 'Từ chối đổi trả',
            exchanged: 'Đã đổi sách',
            returned: 'Đã nhận lại sách',
          }[next] +
            '. ' +
            note,
        );
      }),
    );
  });
  app.patch('/api/admin/orders/:id/refund', requirePermission('orders', 'payments'), (req, res) => {
    const { reference } = validate(
      z.object({ reference: z.string().trim().min(3).max(100) }),
      req.body,
    );
    res.json(
      transaction(db, () => {
        const row = lookup(req.params.id);
        if (
          !row ||
          !db
            .prepare(
              "UPDATE order_payments SET status='refunded' WHERE order_id=? AND status='refund_required'",
            )
            .run(row.id).changes
        )
          fail('Đơn không chờ hoàn tiền.');
        if (db.prepare('SELECT 1 FROM order_ops WHERE refund_ref=?').get(reference))
          fail('Mã đối soát đã được dùng.');
        db.prepare(
          'INSERT INTO order_ops(order_id,refunded_at,refund_ref) VALUES (?,?,?) ON CONFLICT(order_id) DO UPDATE SET refunded_at=excluded.refunded_at,refund_ref=excluded.refund_ref',
        ).run(row.id, new Date().toISOString(), reference);
        return save(
          row,
          req.user.id,
          'payment.refunded',
          'Cửa hàng đã xác nhận hoàn ' + row.total.toLocaleString('vi-VN') + ' ₫.',
        );
      }),
    );
  });
}
