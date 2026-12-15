import { audit, transaction, toOrder } from '../db.js';
import banks from '../../data/banks.json' with { type: 'json' };
export const bankList = banks;
const normalizedBank = (value) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');
const bankBin = (value) =>
  banks.find((bank) =>
    [bank.bin, bank.code, bank.shortName, bank.name].some(
      (label) => normalizedBank(label) === normalizedBank(value),
    ),
  )?.bin;
export function paymentConfig(db) {
  const saved = db?.prepare("SELECT value FROM shop_settings WHERE key='payment'").get();
  const settings = saved ? JSON.parse(saved.value) : {};
  const bank = settings.bank ?? process.env.VIETQR_BANK ?? '';
  const account = settings.account ?? process.env.VIETQR_ACCOUNT ?? '';
  const holder = settings.holder ?? process.env.VIETQR_HOLDER ?? '';
  return {
    enabled:
      banks.some((item) => [item.bin, item.code, item.shortName].includes(bank)) &&
      /^[0-9]{6,30}$/.test(account) &&
      !!holder.trim(),
    bank,
    account,
    holder,
    automaticConfirmation: Boolean(process.env.SEPAY_WEBHOOK_API_KEY?.trim().length >= 24),
  };
}

export function recordBankTransfer(db, transfer) {
  return transaction(db, () => {
    const id = String(transfer.id);
    if (db.prepare('SELECT 1 FROM bank_transactions WHERE id=?').get(id)) return;
    const now = new Date().toISOString();
    const tokens = [
      ...new Set(
        (transfer.content.toUpperCase().match(/[A-Z0-9]+/g) || []).filter((token) =>
          /^HV[A-Z0-9]{8,30}$/.test(token),
        ),
      ),
    ];
    const receivedBank = bankBin(transfer.gateway);
    const orders =
      tokens.length && receivedBank
        ? db
            .prepare(
              `
      SELECT o.id,o.status AS order_status,p.status AS payment_status,p.bank,p.reference
      FROM order_payments p JOIN orders o ON o.id=p.order_id
      WHERE p.method='qr' AND p.account=? AND o.total=?
        AND p.reference IN (${tokens.map(() => '?').join(',')})
    `,
            )
            .all(transfer.accountNumber, transfer.transferAmount, ...tokens)
            .filter((order) => bankBin(order.bank) === receivedBank)
        : [];
    const order = orders.length === 1 ? orders[0] : null;
    const previousTransfer =
      order &&
      db
        .prepare(
          `SELECT 1 FROM bank_transactions
      WHERE order_id=? AND outcome IN ('matched','refund_required')`,
        )
        .get(order.id);
    const outcome = !order
      ? 'unmatched'
      : previousTransfer
        ? 'extra_transfer'
        : order.order_status === 'cancelled'
          ? 'refund_required'
          : 'matched';
    db.prepare('INSERT INTO bank_transactions VALUES (?,?,?,?,?)').run(
      id,
      order?.id ?? null,
      transfer.transferAmount,
      now,
      outcome,
    );
    if (
      !order ||
      previousTransfer ||
      ['paid', 'refund_required', 'refunded'].includes(order.payment_status)
    )
      return;
    const status = outcome === 'matched' ? 'paid' : 'refund_required';
    db.prepare('UPDATE order_payments SET status=?,paid_at=?,confirmed_by=? WHERE order_id=?').run(
      status,
      now,
      'sepay',
      order.id,
    );
    audit(
      db,
      'sepay',
      status === 'paid' ? 'payment.confirmed' : 'payment.refund_required',
      order.id,
      {
        amount: transfer.transferAmount,
        reference: order.reference,
        bankTransaction: id,
      },
    );
  });
}
export function confirmPayment(db, id, actor) {
  return transaction(db, () => {
    const order = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
    const payment = db.prepare('SELECT * FROM order_payments WHERE order_id=?').get(id);
    if (!order || !payment || payment.method !== 'qr')
      throw Object.assign(new Error('Không có giao dịch QR này.'), { status: 404 });
    if (order.status === 'cancelled')
      throw Object.assign(new Error('Không thể xác nhận tiền cho đơn đã hủy.'), { status: 409 });
    if (['refund_required', 'refunded'].includes(payment.status))
      throw Object.assign(new Error('Đơn đang xử lý hoặc đã hoàn tiền.'), { status: 409 });
    if (payment.status !== 'paid') {
      db.prepare(
        "UPDATE order_payments SET status='paid',paid_at=?,confirmed_by=? WHERE order_id=?",
      ).run(new Date().toISOString(), actor, id);
      audit(db, actor, 'payment.confirmed', id, {
        amount: order.total,
        reference: payment.reference,
      });
    }
    return toOrder(order, db);
  });
}
